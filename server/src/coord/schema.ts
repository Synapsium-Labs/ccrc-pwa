/**
 * The v1 DDL, and the ONLY place a migration is written.
 *
 * COLUMNS ARE ADDITIVE-ONLY (spec:77). A column is never repurposed and never
 * dropped; nullable means "an older build lacked it".
 *
 * ALL FIVE of this file's enum columns have a designated we-do-not-know
 * member on the READ side (`shared/api.ts`'s `RunState`/`WorkItemState`/
 * `MailKind`/`ProgramState`/`MailDeliveryState`), so a token written by a
 * newer build lands somewhere honest instead of being switched on and
 * rendered as nothing — `PrPhase`'s `'unchecked'` is the precedent
 * (`server/src/registry.ts:135-142`). Deviation D-8 found that this plan's
 * @anchor mailDeliveriesStateVocabulary
 * own draft left two of the five — `programs.state` and
 * `mail_deliveries.state` — uncovered on the wire (`programs()` returning a
 * raw `string`; `MailSummary.state` a closed union with no `unknown` arm).
 * Task 3 closed both: `CoordStore.programs()` reads through `isProgramState`,
 * never a cast, and `MailSummary.state: MailDeliveryState` carries
 * `'unknown'` alongside `isMailDeliveryState`. This paragraph is the record
 * that the gap is SHUT, not an open item — do not re-file D-8 against either
 * column, and do not read the inline DDL comments below as still pending.
 *
 * `run_events` and `mail_rejections` are NOT in spec:106-117's six-table list.
 * They are forced by two of the spec's own sentences: "Every transition records
 * who caused it" (spec:126) is a history, not a column; and "Every rejection is
 * itself recorded" (spec:147) has nowhere to go — a rejected ingress has no
 * `mail` row by construction, since it may carry an unknown recipient or a
 * stale uuid, and writing it into `mail` would put unattributable rows in the
 * table the delivery lane walks. See the plan's deviation D-3.
 *
 * `feed_events` is a THIRD table beyond the six, added later still (Task 10's
 * own orchestrator-added scope, PR J interface 5 reconciled): the durable
 * archive behind `NotifyLog`'s in-memory ring (`server/src/notifylog.ts`),
 * which keeps its exact current role — this table is what `GET /api/feed`
 * answers once the ring has evicted a row or the process has restarted and
 * re-minted a fresh epoch. `feed_events.kind` IS a sixth we-do-not-know
 * column (correction, review finding 2 — an earlier draft of this paragraph
 * exempted it on the grounds that it is "written only from a value this
 * server itself already typed", and likened that to `mail_rejections.code`
 * below; both halves were wrong, the second more so, since that column's own
 * docstring in `store.ts` states the OPPOSITE stance in so many words). The
 * @anchor deployRollbackOlderServer
 * exemption's premise fails on a rollback: `deploy.sh` keeps per-timestamp
 * backups, and `shared/api.ts`'s own rollback paragraph (`:567-571`) is
 * exactly the "older, same, or newer" span that makes "this server itself
 * already typed it" false the moment the running server is OLDER than the
 * build that last wrote this column. `CoordStore.feedEvents` reads `kind`
 * back through `isNotifyKind` (`shared/api.ts`, exported beside
 * `NOTIFY_KINDS` for exactly this caller), degrading an unrecognised token
 * to `'unknown'` — the same guard `isRunState`/`isProgramState`/
 * `isMailDeliveryState` already give the other five, never a cast.
 *
 * That column's own comment inside migration 1 spells the vocabulary out
 * (`ask|done|merged|mail|run`). Read it as a SNAPSHOT of what the union held
 * when v1 was written, not as the authority: migration 1 is frozen, so its
 * bytes are history and are not edited when the union grows — `shared/api.ts`'s
 * `NotifyEvent['kind']` and `NOTIFY_KINDS` are the live list, and they have
 * since gained `coord` (D-1163). What the comment says that REMAINS true of
 * every generation is the part that matters: the server never writes
 * `'unknown'`.
 *
 * `runs.claimedBy` implements spec:291-292's multi-coordinator non-goal: one
 * coordinator per program, and a second one refuses rather than arbitrating.
 */
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import { LINEAR_SYNC_PROGRAMME } from '../../../shared/plan.js';

// The close-columns fill (entry 44) reads RunState's terminal set from its one home, never spelled as a literal tuple.
const TERMINAL_STATES_SQL = `('${TERMINAL_RUN_STATES.join("','")}')`;

/** The produced clock's migration SQL (its entry's banner names the slot), one constant so a renumbering at land-sync moves
 *  one entry and no text. */
const RUN_TIP_SEEN_SQL = `
  CREATE TABLE run_tip_seen (runId INTEGER PRIMARY KEY, tip TEXT NOT NULL, seenAt INTEGER NOT NULL);
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('stall-produced', 'shadow', 0);
  `;

export const MIGRATIONS: readonly string[] = [
  // ── 1: user_version 0 -> 1 ────────────────────────────────────────────────
  `
  CREATE TABLE programs (
    slug       TEXT PRIMARY KEY,
    title      TEXT NOT NULL,
    createdAt  INTEGER NOT NULL,
    state      TEXT NOT NULL              -- active|paused|done|abandoned|unknown; D-8 closed by
                                           -- Task 3's ProgramState/isProgramState
  );

  CREATE TABLE runs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    program       TEXT NOT NULL REFERENCES programs(slug),
    wave          INTEGER NOT NULL,
    waveOf        INTEGER,
    project       TEXT NOT NULL,
    sessionId     TEXT,                   -- null until dispatch mints the workspace
    workspace     TEXT,
    branch        TEXT,
    state         TEXT NOT NULL,          -- see RUN_TRANSITIONS
    claimedBy     TEXT,                   -- the one coordinator; a second refuses
    resumed       INTEGER NOT NULL DEFAULT 0,   -- deviation D-1: wave N>=2 resumes
    clearedAt     INTEGER,               -- deviation D-1: when the post-resume /clear committed;
                                          -- null until the dispatch route (Task 9) performs it —
                                          -- RunSummary.clearedAt's wire promise needs a column to
                                          -- read, not a hardcoded null (see CoordStore.hydrateRun)
    openedAt      INTEGER NOT NULL,
    dispatchedAt  INTEGER,
    closedAt      INTEGER,
    handoffCommit TEXT,
    prLineage     TEXT                    -- JSON, folded from .prhistory at close
  );
  CREATE INDEX runs_by_state   ON runs(state);
  CREATE INDEX runs_by_program ON runs(program, wave);

  CREATE TABLE run_events (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    runId     INTEGER NOT NULL REFERENCES runs(id),
    at        INTEGER NOT NULL,
    fromState TEXT NOT NULL,
    toState   TEXT NOT NULL,
    causedBy  TEXT NOT NULL,              -- 'coordinator' | 'operator' | <session id>
    detail    TEXT
  );
  CREATE INDEX run_events_by_run ON run_events(runId, at);

  CREATE TABLE work_items (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    runId           INTEGER NOT NULL REFERENCES runs(id),
    title           TEXT NOT NULL,
    state           TEXT NOT NULL,        -- pending|claimed|done|failed|abandoned
    claimedBy       TEXT,                 -- a session id
    blockedBy       TEXT NOT NULL DEFAULT '[]',  -- JSON array of work_item ids
    doneFingerprint TEXT                  -- JSON, as reported then re-measured
  );
  CREATE INDEX work_items_by_run ON work_items(runId);

  CREATE TABLE mail (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    at        INTEGER NOT NULL,
    fromId    TEXT NOT NULL,
    fromUuid  TEXT NOT NULL,
    toId      TEXT NOT NULL,              -- 'coordinator' | a session id
    runId     INTEGER REFERENCES runs(id),
    kind      TEXT NOT NULL,              -- finding|question|answer|status|artifact
    subject   TEXT NOT NULL,
    body      TEXT NOT NULL,              -- <= MAIL_BODY_MAX_BYTES
    artifacts TEXT NOT NULL DEFAULT '[]'  -- JSON array of PATHS, never payloads
  );

  CREATE TABLE mail_deliveries (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    mailId        INTEGER NOT NULL REFERENCES mail(id),
    toId          TEXT NOT NULL,          -- the resolved SESSION id
    state         TEXT NOT NULL,          -- queued|delivered|acked|rejected|unknown; D-8 closed
                                           -- by Task 3's MailDeliveryState/isMailDeliveryState
    attempts      INTEGER NOT NULL DEFAULT 0,
    nextAttemptAt INTEGER NOT NULL DEFAULT 0,
    -- The rendered envelope, stored at QUEUE time. spec:174-177 requires a
    -- replay to be verbatim and never re-rendered; a render deferred to each
    -- sweep would silently change with any later edit to envelope.ts.
    envelope      TEXT NOT NULL,
    lastError     TEXT,
    deliveredAt   INTEGER,
    ingestedAt    INTEGER,                -- the UserPromptSubmit edge (spec:178-180)
    ackedAt       INTEGER,
    rejectCode    TEXT,
    replayCount   INTEGER NOT NULL DEFAULT 0   -- review finding 20: successful REPLAYS (a send
                                                -- onto an already-delivered row), counted
                                                -- separately from attempts (SEND FAILURES
                                                -- only) -- the ceiling sweepMail uses to park a
                                                -- delivery that keeps succeeding but is never
                                                -- acked, since MAIL_MAX_ATTEMPTS structurally
                                                -- cannot apply to a send that never fails.
                                                -- Landed in v1 rather than a migration 2 because,
                                                -- at the time, coord.db existed on no box. THAT
                                                -- PREMISE HAS EXPIRED: the server's copy is live
                                                -- and already at user_version 1, so v1 is now
                                                -- FROZEN — a change to MIGRATIONS[0] would never
                                                -- run against it. Every later column or index is
                                                -- its own migration (runs_by_session is the first).
  );
  -- dueDeliveries (deviation D-10, found in Task 3 review) reads BOTH arms
  -- through this one index, not two. D-10 as first landed added a SECOND
  -- index here, mail_deliveries_replay(state, deliveredAt), reasoned to be
  -- what the replay arm needs the way this one already covers the queued
  -- arm -- true of D-10's query at the time, false of the query actually
  -- shipped: a later fix, ALSO found in Task 3 review ("mail replay honors
  -- backoff" -- see store.ts's dueDeliveries docstring), added
  -- "AND nextAttemptAt <= ?" to the replay arm too, so both arms now filter on
  -- (state, nextAttemptAt) and this index alone serves both --
  -- EXPLAIN QUERY PLAN on the shipped query picks mail_deliveries_due for
  -- both OR branches (measured); mail_deliveries_replay was never read by
  -- any query in this build and is dropped. The replay arm's OTHER
  -- predicate -- MAX(COALESCE(ingestedAt,0), COALESCE(deliveredAt,0)) +
  -- replayMs <= now (review findings 2/6 changed this from a plain COALESCE,
  -- which pinned the clock at the FIRST ingestedAt forever and starved every
  -- later replay's own deliveredAt) -- is an expression on two nullable
  -- columns no index on bare deliveredAt could have served anyway; it stays
  -- an unindexed filter within the (state, nextAttemptAt) row set, which the
  -- sweep's own scale (one poll per MAIL_SWEEP_MS, not a hot path) does not
  -- need an index for.
  CREATE INDEX mail_deliveries_due ON mail_deliveries(state, nextAttemptAt);

  CREATE TABLE mail_rejections (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    at       INTEGER NOT NULL,
    code     TEXT NOT NULL,
    fromId   TEXT, fromUuid TEXT, toId TEXT, runId INTEGER, kind TEXT, subject TEXT,
    detail   TEXT
  );

  CREATE TABLE coordinator_state (
    id                   INTEGER PRIMARY KEY CHECK (id = 1),
    maxConcurrentWorkers INTEGER NOT NULL,
    maxSessionsPerDay    INTEGER NOT NULL,
    updatedAt            INTEGER NOT NULL
  );
  INSERT INTO coordinator_state (id, maxConcurrentWorkers, maxSessionsPerDay, updatedAt)
    VALUES (1, 3, 12, 0);

  -- Task 10 (orchestrator-added scope): the durable archive behind NotifyLog's
  -- in-memory ring. epoch/seq mirror NotifyLog's own pair AT RECORD TIME --
  -- not a second counter -- so a row can be correlated back to the catch-up
  -- watermark that was live when it was written; ordering for GET /api/feed is
  -- this table's own id (monotonic across an epoch rotation, unlike seq,
  -- which resets to 0 on one).
  -- Landed in v1 while coord.db still existed on no box. That premise has
  -- expired — the live database is already at user_version 1, so v1 is
  -- frozen and every later change is its own migration.
  CREATE TABLE feed_events (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    epoch     TEXT NOT NULL,
    seq       INTEGER NOT NULL,
    at        INTEGER NOT NULL,
    kind      TEXT NOT NULL,        -- ask|done|merged|mail|run — never 'unknown', see this file's header
    sessionId TEXT NOT NULL,
    title     TEXT NOT NULL,
    body      TEXT NOT NULL
  );
  `,

  // ── 2: user_version 1 -> 2 ────────────────────────────────────────────────
  // `CoordStore.openRunsForSession` — "which OPEN runs name this session?" —
  // is asked at three decision points (close's fleet act, the by-hand archive
  // route — both of which destroy — and `sweepMerged`, which only picks which
  // sentence its merged push carries). `runs` had no index on
  // `sessionId`, and `state NOT IN (…)` is negated set membership, not
  // seekable, so the query planned as `SCAN runs`. Measured against the v1
  // DDL in an in-memory `node:sqlite`: `SCAN runs` before,
  // `SEARCH runs USING INDEX runs_by_session (sessionId=?)` after.
  //
  // A SEPARATE MIGRATION, not an amendment to migration 1, and that is
  // load-bearing: `db.ts` runs `for (let v = current; v < COORD_SCHEMA_VERSION; v++)`,
  // so an edit to `MIGRATIONS[0]` never executes against a database already
  // at `user_version 1` — and the server's copy IS one, having driven five
  // runs through build4.
  `
  CREATE INDEX runs_by_session ON runs(sessionId);
  `,

  // ── 3: user_version 2 -> 3 ────────────────────────────────────────────────
  // The lifecycle journal mirror (build 9 §1 D1/D6/D8). `$REG/.lifecycle/
  // journal-<19-digit-epochNs>.ndjson` is APPEND-ONLY on the fleet host and is
  // the one record `_reg_purge` (ccd:484-582) cannot reach; these three tables
  // are the server's copy of it.
  //
  // RE-MEASUREMENT, PROVABLY — the D8 ruling, written here rather than in a
  // plan so nobody later files it as a doctrine violation. `parseJournalLine`
  // is pure and total: no clock, no lookup, no registry, no other row. The
  // ONLY server-owned value in `lifecycle_events` is `ingestedAt`, and it is
  // never read as an event time. `raw` holds the line VERBATIM, so the
  // reconstruction drill (`server/test/lifecycle-replay.test.ts`) is BYTE
  // EQUALITY rather than resemblance, and a field a NEWER ccd writes that this
  // build cannot model is not lost — a later build re-projects it out of `raw`
  // without re-reading the fleet box.
  //
  // NEVER PRUNED, unlike `feed_events`. `feed_events` prunes to 2000 because it
  // backs a UI ring; this table IS the record — bound the producer (`_lc_rotate`
  // caps the journal at LC_GEN_KEEP x LC_GEN_MAX_BYTES), never the record.
  // ~90 MB/year on the SERVER box, inside the `VACUUM INTO` snapshot
  // `deploy.sh` already takes. Row count and byte size are reported through
  // `/api/fleet/health` so the operator sees it coming.
  //
  // A SEPARATE MIGRATION for the reason migration 1 states in full: `db.ts` runs
  // `for (let v = current; v < COORD_SCHEMA_VERSION; v++)`, and the server's copy
  // is already at `user_version 2`.
  //
  // FIX ROUND 1 (Task 29 review, F1) AMENDS THIS MIGRATION IN PLACE, adding
  // `badoutcome` below — which looks like exactly the mistake the paragraph
  // above forbids, so the ruling and its premise are recorded here rather
  // than only in a review thread. The "separate migration, never an
  // amendment" rule protects a migration that has already RUN somewhere,
  // because `db.ts`'s `for (let v = current; ...)` loop only ever executes
  // `MIGRATIONS[v]` for `v >= current` — an edit to an already-applied
  // migration index never re-runs against a database already past it, so an
  // amendment there would silently diverge from what is actually on disk.
  // THIS migration has not shipped: wave 4's server deploy is Task 43 and
  // has not happened, `origin/main` (measured via `git merge-base --is-
  // ancestor` against this branch's Task 27/28 commits, both NOT ancestors
  // of `origin/main`) does not contain `MIGRATIONS[2]` at all — `schema.ts`
  // on `origin/main` has exactly TWO migration entries, not three — so no
  // server that has ever run has executed this file's `user_version 2 -> 3`
  // step, and the live `~/.ccrc/coord.db` cannot be past `user_version 2`.
  // Every database that HAS reached `user_version 3` is a test temp file
  // created by this branch's own suites, which are rebuilt from `MIGRATIONS`
  // fresh on every run and carry no state across them. Amending in place
  // rather than adding `MIGRATIONS[3]` avoids a fourth table shape
  // (`lifecycle_events` missing `badoutcome`, briefly, between versions 3
  // and 4) that nothing would ever have actually run against.
  //
  // FIX ROUND 2 (Tasks 33/34 review, F2) AMENDS THIS MIGRATION AGAIN, adding
  // the CHECK constraint on `lifecycle_gaps` below. The premise above was
  // RE-VERIFIED for this round, not assumed: `origin/main`'s `schema.ts`
  // still has exactly TWO migration entries (no `lifecycle_events`,
  // `lifecycle_gaps` or `badoutcome` anywhere in it), and `git merge-base
  // --is-ancestor` against `origin/main` says NO for both Task 27's commit
  // and Fix Round 1's `badoutcome` commit — so this migration still has not
  // shipped and the same reasoning applies again.
  //
  // FIX ROUND 3 (Tasks 40/41 review, F1) AMENDS THIS MIGRATION A THIRD TIME,
  // adding `lifecycle_by_at` below. `CoordStore.recentProvenance` (Task 34)
  // reads this table on the shared `FleetWatcher` tick every 60s (Task 41);
  // measured on an in-memory `node:sqlite` with 500,000 rows over 30 days —
  // ~1.5-2yr of growth at this migration's own stated ~90 MB/year, since the
  // table is NEVER PRUNED — the query planned as `SCAN lifecycle_events`
  // (same defect `runs_by_session` above already fixed once for `runs`):
  // ~50ms/call regardless of window density, because nothing bounds the scan
  // to the `at >= ?` predicate. `recentProvenance`'s own query now reads
  // `FROM lifecycle_events INDEXED BY lifecycle_by_at` — see that method's
  // comment for why a bare `CREATE INDEX` was not enough on its own (the
  // planner prefers a free-ordering scan over an index seek plus an explicit
  // sort, confirmed with and without `ANALYZE`) and for the array-order-
  // identical proof that forcing the index changes nothing about what the
  // query returns. The premise above was RE-VERIFIED for this round too:
  // `origin/main`'s `schema.ts` still has exactly TWO migration entries, and
  // `git merge-base --is-ancestor` against `origin/main` says NO for Task
  // 27's commit, Fix Round 1's `badoutcome` commit, and Fix Round 2's CHECK
  // constraint commit — so this migration still has not shipped.
  `
  CREATE TABLE lifecycle_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    -- <epochNs>.<BASHPID>.<seq> (D6). INTRINSIC identity, not positional:
    -- (gen, startOffset) was rejected because an offset is not a function of
    -- the bytes when the consumer does not own the tail, and a shifted offset
    -- silently collides under OR IGNORE. NULL only when the line carried none.
    uid        TEXT,
    gen        TEXT NOT NULL,     -- the 19 digits from the FILENAME, never a header line
    at         INTEGER,           -- CCD's clock, epoch ms, off the line. NULL = the line carried
                                   -- no readable \`at\`. NEVER 0 -- 0 is a date, not an absence
    ingestedAt INTEGER NOT NULL,  -- THE SERVER'S clock. Never read as an event time (D8)
    act        TEXT NOT NULL,     -- LifecycleAct; 'unknown' is its we-do-not-know member, read
                                   -- back through isLifecycleAct and never cast
    badact     TEXT,              -- the token that degraded to 'unknown'; NULL when none did
    outcome    TEXT NOT NULL,     -- LifecycleOutcome; same we-do-not-know rule
    badoutcome TEXT,              -- badact's twin on the outcome side (FIX ROUND 1, F1): NULL
                                   -- whenever outcome is not 'unknown'. Added by amending THIS
                                   -- migration rather than a new one -- see the justification
                                   -- above the CREATE TABLE, which records why that is safe here.
    verb       TEXT,
    sessionId  TEXT,              -- the SUBJECT of the act (ccd's wire field \`id\`), not the actor
    tx         TEXT,              -- pairs an \`intent\` with its outcome (D4). An intent with no
                                   -- sibling is a process that died mid-destroy -- DERIVED by the
                                   -- reader, never stored as a flag
    refusal    TEXT,              -- D15: spelled \`refusal\`, NEVER \`refused\`. \`wsaudit.test.ts\`
                                   -- greps ccd for /"refused":"([a-z0-9-]+)"/ and holds the result
                                   -- set-equal to wsaudit.ts's SENTENCES; that test must stay green
                                   -- with NO edit, and this spelling is half of why it does
    detail     TEXT,              -- ccd's one line for a person. DISPLAY-ONLY -- nothing parses it
    truncated  INTEGER NOT NULL DEFAULT 0,
                                  -- the line said \`"truncated":true\`: \`_lc_json\` shed fields to fit
                                  -- LC_LINE_MAX. Its own column because otherwise "the family was
                                  -- not on the line" and "the family was dropped to fit" collapse
                                  -- to one NULL, and a reader cannot tell absence from loss
    obsJson    TEXT,              -- the three families that NEVER merge (D2), as validated JSON.
    decJson    TEXT,              -- NULL = the family was not on the line; '{}' would mean it was
    measJson   TEXT,              -- there and empty, which is a different fact. These hold what
                                  -- THIS build could model; anything a newer ccd wrote that it
                                  -- could not is still in \`raw\`, verbatim, and re-projectable
    raw        TEXT NOT NULL      -- the line VERBATIM. D8's drill is byte equality
  );
  -- TWO PARTIAL UNIQUE INDEXES, and the split is the design. A parsed line
  -- dedupes on its own \`uid\`. A line with NO usable uid dedupes on its BYTES
  -- within its generation, because generations are immutably named and a
  -- byte offset is exactly the positional identity D6 rejects.
  -- DISCLOSED RESIDUAL: two BYTE-IDENTICAL unparseable lines in one generation
  -- collapse to one row. The alternatives are a positional key (rejected above)
  -- or a content hash, which would put \`node:crypto\` inside a pure L1 parser.
  CREATE UNIQUE INDEX lifecycle_uid     ON lifecycle_events(uid)      WHERE uid IS NOT NULL;
  CREATE UNIQUE INDEX lifecycle_raw_uid ON lifecycle_events(gen, raw) WHERE uid IS NULL;
  -- \`GET /api/lifecycle?session=\` is the whole read surface. Ordered by this
  -- table's own id, never by \`at\`: \`at\` is CCD's clock and is nullable, and id
  -- is monotonic across a generation rotation the way \`feed_events\` already
  -- relies on for the same reason.
  CREATE INDEX lifecycle_by_session ON lifecycle_events(sessionId, id);
  CREATE INDEX lifecycle_by_tx      ON lifecycle_events(tx);
  -- FIX ROUND 3 (Tasks 40/41 review, F1). \`recentProvenance\`'s window read
  -- (\`at >= ?\`) has no help from either index above -- \`sessionId\` and \`tx\`
  -- are both the wrong leading column -- so it planned as \`SCAN
  -- lifecycle_events\`, an O(table size) cost on a table this migration's own
  -- header says is NEVER PRUNED. \`recentProvenance\` reads this table with
  -- \`INDEXED BY lifecycle_by_at\`, forcing the seek this index makes
  -- possible -- see that method's own comment in coord/store.ts for why the
  -- FORCE was necessary (a bare index here was not enough on its own) and
  -- for the array-order-identical proof.
  CREATE INDEX lifecycle_by_at      ON lifecycle_events(at);

  -- The cursor, and it is an OPTIMISATION, NEVER A CORRECTNESS INPUT (D6):
  -- advanced only inside the same tx() as the rows it covers, so it can never
  -- move past uncommitted data, and re-reading a generation from offset 0 is
  -- always no-op-or-catch-up.
  CREATE TABLE lifecycle_generations (
    gen         TEXT PRIMARY KEY,
    firstSeenAt INTEGER NOT NULL,
    lastSweepAt INTEGER NOT NULL,
    cursor      INTEGER NOT NULL,  -- BYTE offset just past the last COMPLETE line ingested
    size        INTEGER NOT NULL,  -- the size the last successful read reported. READ BACK, not
                                   -- decoration: a file truncated to a length still AHEAD of the
                                   -- cursor is invisible to a cursor test and visible to this one
    retired     INTEGER NOT NULL DEFAULT 0
  );

  -- Gaps are RECORDED, never silently skipped (D6). A byte we saw and could
  -- not model is a different fact from a byte that was never there.
  CREATE TABLE lifecycle_gaps (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    at       INTEGER NOT NULL,   -- the server's clock
    gen      TEXT NOT NULL,
    reason   TEXT NOT NULL,      -- rotated-away|shrank|unknown; read back through isLifecycleGapReason
    detail   TEXT NOT NULL,      -- DISPLAY-ONLY -- nothing parses it back
    lostFrom INTEGER,            -- the byte range known lost. NULL where it could not be bounded
    lostTo   INTEGER,
    -- COUPLED, AS A STORAGE CONSTRAINT rather than caller discipline (Fix
    -- Round 2, F2): \`lostFrom\`/\`lostTo\` are either both NULL or both set,
    -- and a \`reason\` of 'unknown' always carries a null pair -- there is no
    -- bounded range for a hole the mirror could not place at all. This is
    -- the same invariant \`mirrorplan.ts\`'s private \`coupledLoss\` enforces
    -- at its one call site (still the ONLY producer of a LifecycleGap pair
    -- anywhere in server/src or shared/), restated here so it is a MECHANISM
    -- rather than a fact resting on every future writer remembering to route
    -- through an unexported helper in another file. Only a one-directional
    -- implication on 'unknown' -- a NON-'unknown' reason MAY still carry a
    -- null pair (\`coupledLoss\`'s own \`bounded === null\` branch), so this
    -- does not assert the converse.
    CHECK ((lostFrom IS NULL) = (lostTo IS NULL) AND (reason <> 'unknown' OR lostFrom IS NULL))
  );
  CREATE INDEX lifecycle_gaps_by_at ON lifecycle_gaps(at);
  `,

  // ── 4: user_version 3 -> 4 ────────────────────────────────────────────────
  // Build 9 wave 7 (§1 D8/D11/D12/D13): hot-file claims and the deviation
  // ledger — the two coordination primitives that are "a query against the
  // mirror plus one compare-and-swap that only the box with a database can
  // perform" (the spec's spine, sentence for sentence).
  //
  // A SEPARATE MIGRATION, for the reason migrations 2 and 3 each restate:
  // db.ts runs `for (let v = current; v < COORD_SCHEMA_VERSION; v++)`, and
  // MIGRATIONS[2] is on origin/main — a live server may already sit at
  // user_version 3, so an amendment to any earlier index would silently
  // diverge from what is actually on disk.
  //
  // D8'S RULING ON `claims`, WRITTEN WHERE THE TABLE IS BORN so nobody later
  // files it as a doctrine violation: claims are AUTHORITATIVE in coord.db,
  // AND THEIR LOSS IS FREE BY CONSTRUCTION. There is no flat file to
  // re-measure, and manufacturing one would require widening the agent's
  // write whitelist beyond `.cc-clips` — the one structural guarantee keeping
  // the agent from corrupting the files it reads — and would re-open the
  // naming-sweep trap (D12) the moment anyone reached for ws-hold. Losing
  // coord.db expires every claim at once, which is exactly the pre-feature
  // state: sessions lose PROTECTION, never WORK, and re-claim on their next
  // attempt. The lease (CLAIM_LEASE_MS 45 min, CLAIM_HARD_CAP_MS 8 h) is what
  // earns that reading — it is why claims got a lease before they got a table.
  //
  // D8'S RULING ON `ledger_alloc`: authoritative, WITH a flat-file ground
  // truth so the re-measurement doctrine holds without a special case. Every
  // allocation is appended to ~/.ccrc/ledger-alloc.log FIRST and committed
  // here SECOND (ledgerlog.ts, wave 7 part B); recovery takes MAX(file, db),
  // so a number is SKIPPED, NEVER REISSUED. A gap costs nothing — the ledger
  // is prose, parsed by nothing; a reissue cost 394 rewritten D-ref lines
  // across 30 files under merge pressure (bb47c9e).
  //
  // TASK 13 (part B, the allocator's store half) AMENDS THIS MIGRATION IN
  // PLACE: `ledger_alloc` gains `runId`/`landedAt`/`landedIn` and takes the
  // L0 row's own field names (`allocatedTo`/`allocatedAt` —
  // `DeviationAllocation`, shared/api.ts), `ledger_floor`'s stamp becomes
  // `updatedAt`. That looks like exactly the mistake the paragraph above
  // forbids, so migration 2's ruling is RE-VERIFIED rather than assumed:
  // `git merge-base --is-ancestor` says this migration's Task-6 commit is
  // NOT an ancestor of `origin/main`, whose `schema.ts` still tops out at
  // `MIGRATIONS[2]` — no server that has ever run has executed this file's
  // `user_version 3 -> 4` step, and every database past it is a test temp
  // file rebuilt fresh from `MIGRATIONS` on every run. The columns were born
  // under one drafting section's spelling while the defining task's landed
  // shape already carried nine fields; per the plan's cross-task signature
  // governance the consumer adapts to the landed definition — and here the
  // TABLE is the consumer.
  //
  // D11, AND THE ORDER IS THE RULING — stated here so a reviewer does not
  // assume one mechanism makes the other redundant:
  //   1. The in-transaction read IS the compare-and-swap. POST /api/claims
  //      (part B) expires lapsed rows, reads ALL live conflicting paths —
  //      exact match AND directory-prefix containment, which no index can
  //      express — then inserts, inside one tx(). Sound because there is one
  //      server process and DatabaseSync has no async surface: the whole
  //      transaction runs without yielding the event loop.
  //   2. `claim_one_owner` below and ledger_alloc's PRIMARY KEY (project, n)
  //      are the BACKSTOP: if a future refactor ever loses the transaction,
  //      the failure is a loud constraint violation, never a duplicate.
  `
  CREATE TABLE claims (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    project       TEXT NOT NULL,
    heldBy        TEXT NOT NULL,        -- the claiming SESSION id. Attribution, not authentication
    heldByUuid    TEXT NOT NULL,        -- the same uuid check POST /api/mail ingress already makes
    intent        TEXT NOT NULL,        -- what the holder says it is doing. <= 512 BYTES, refused
                                        -- over-cap at the route (part B) — the LC_REASON_MAX_BYTES
                                        -- policy: refuse, never shorten. Free text, parsed nowhere;
                                        -- re-POSTing the same paths rewrites it, which is D12
                                        -- ruling 3: the signal sweepNames freezes is REPLACED here
    runId         INTEGER REFERENCES runs(id),  -- null for a claim outside any run; run close
                                        -- releases this run's claims in the close transaction
    state         TEXT NOT NULL,        -- live|released|lapsed|broken (CLAIM_STATES); read back
                                        -- through isClaimState, never a cast — the same
                                        -- we-do-not-know rule as every enum column in this file
    createdAt     INTEGER NOT NULL,
    renewedAt     INTEGER NOT NULL,
    expiresAt     INTEGER NOT NULL,     -- the lease. Renewed by measurement (claimExpiry, D12),
                                        -- never by a session-side heartbeat
    hardExpiresAt INTEGER NOT NULL,     -- createdAt + CLAIM_HARD_CAP_MS. NEVER extended: doubt can
                                        -- hold a claim, but not forever
    endedAt       INTEGER,              -- LAPSE, DO NOT DELETE (D12): an ended claim keeps its row,
    endedBy       TEXT                  -- so "held by X until it died" stays answerable
  );
  CREATE INDEX claims_by_state   ON claims(state);          -- the renew/lapse sweep reads live rows
  CREATE INDEX claims_by_project ON claims(project, state); -- GET /api/claims?project= — the
                                                            -- coordinator asks before splitting work
  CREATE INDEX claims_by_run     ON claims(runId);          -- run close releases by runId — the
                                                            -- runs_by_session precedent, one wave on

  -- PATHS ARE A CHILD TABLE, NOT A JSON COLUMN ON claims, and the choice is
  -- single-definition: the path set must be queryable per (project, path) for
  -- the CAS read and constrainable for the backstop index, and a JSON copy
  -- beside this table would be two homes for one fact. A claim's paths are a
  -- SET, acquired all-or-nothing (D12) — the route inserts every row or none,
  -- inside the same tx() as the conflict read.
  --
  -- \`live\` mirrors exactly ONE BIT of the parent's state — the partial-index
  -- predicate's input, which SQLite cannot evaluate across a join. Written in
  -- the SAME tx() as every claims.state transition (store.ts, part B, whose
  -- suite carries the desync mutant). Not a second authority: the four-word
  -- vocabulary keeps its single home on claims.state. Ending a claim flips
  -- live to 0 and deletes nothing — path history outlives the claim exactly
  -- as the claim row outlives its lease.
  CREATE TABLE claim_paths (
    claimId INTEGER NOT NULL REFERENCES claims(id),
    project TEXT NOT NULL,
    path    TEXT NOT NULL,              -- normalized by claims.ts (normalizeClaimPath): relative,
                                        -- no trailing slash, no dot segments. '.' and '' are
                                        -- refused upstream — claiming the whole repo IS the wedge
    live    INTEGER NOT NULL DEFAULT 1
  );
  -- THE D11 BACKSTOP. Deliberately UNABLE to express the directory-prefix
  -- containment rule (shared/ vs shared/api.ts) — that is the in-transaction
  -- read's job, and this index exists so losing that read is loud, not silent.
  CREATE UNIQUE INDEX claim_one_owner    ON claim_paths(project, path) WHERE live = 1;
  CREATE INDEX        claim_paths_by_claim ON claim_paths(claimId);

  -- D13: the allocator's record. One row per issued number, forever. state
  -- stores exactly TWO values, allocated|landed (DEVIATION_ALLOC_STATES,
  -- shared/api.ts) — 'landed' means the number was seen DEFINED in a plan file
  -- in the working tree of the MAIN checkout at sweep time, on whatever branch
  -- that checkout was on, uncommitted edits included (sweepLedgerReconcile,
  -- part B). NOT proof of a merge: no git is consulted on that path, so it is a
  -- weaker signal than the one the bb47c9e incident lacked, not the same one.
  -- 'stale' is NEVER WRITTEN here: a fact about a row and a clock is
  -- derived by the reader (allocatedAt + LEDGER_STALE_MS, 7 days
  -- never-landed), reported and NEVER reclaimed. Read back through the L0
  -- guard, never a cast.
  CREATE TABLE ledger_alloc (
    project     TEXT NOT NULL,
    n           INTEGER NOT NULL,
    title       TEXT NOT NULL,
    allocatedTo TEXT NOT NULL,          -- the requesting SESSION id. Attribution, not
                                        -- authentication — the claims-table stance, one table up
    runId       INTEGER,                -- null for an allocation outside any run
    allocatedAt INTEGER NOT NULL,
    state       TEXT NOT NULL,
    landedAt    INTEGER,                -- markLanded's stamp — landed is terminal, never re-stamped
    landedIn    TEXT,                   -- the plan file reconcile found the number in, repo-relative
    PRIMARY KEY (project, n)
  );

  -- D13: the self-seeded floor. THE FLOOR ONLY EVER RISES (store method, part
  -- B, enforced there and mutant-tested there); until a row exists here,
  -- allocation answers 409 not-seeded — openCoordDb's own "refuse to start
  -- rather than open empty" rule, one level up. floor = max(D-n seen in
  -- docs/superpowers/{plans,specs}) + LEDGER_SEED_GAP, because numbers
  -- allocated but not yet written into any plan are invisible to the scan,
  -- and re-issuing one IS the bb47c9e failure. evidence names the file and
  -- the number the seed was measured from.
  CREATE TABLE ledger_floor (
    project   TEXT PRIMARY KEY,
    floor     INTEGER NOT NULL,
    evidence  TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  `,

  // ── 5: user_version 4 -> 5 ────────────────────────────────────────────────
  // `runs.dispatchStartedAt` — WHEN THIS RUN'S DISPATCH BEGAN. One column, and
  // the smallest honest thing that closes the dispatch window.
  //
  // WHAT IT MEANS. Stamped immediately BEFORE the `ws-add` that mints a fresh
  // workspace (`coord/dispatch.ts`), which is the one moment the run knows a
  // dispatch is in flight AND the session id does not exist yet — the server
  // learns that id by REGISTRY DIFF, after the call returns, so until then
  // nothing CAN name the row. For the whole of that stretch the console
  // previously showed, in order, nothing at all, then a `dead` row qualified
  // "never started", then "unclaimed — a live pane with no claim": three
  // fault-shaped words for an entirely normal event, beside a run board sitting
  // on `planned`.
  //
  // THE FRESH-SPAWN ARM ONLY, DELIBERATELY. `dispatch.ts`'s other arm — the
  // wave N>=2 resume (D-1: `ensure` into the workspace the run already owns) —
  // stamps nothing, because it has neither half of the window this column
  // describes: no workspace is being minted and `sessionId` is known before the
  // call, so the console has a row to point at from the first frame. The cost
  // is that NULL carries two conditions, and both are named wherever it is read
  // (`RunSummary.dispatchStartedAt`, `hydrateRun`) rather than left to be
  // discovered: nobody dispatched this run, or every dispatch was a resume.
  // `state` is what answers "was this dispatched" on both arms.
  //
  // A MEASUREMENT, NEVER A MODE FLAG, AND SO NOTHING EVER CLEARS IT. `state`
  // moving to `dispatched` is what ends the "dispatching" rendering; this
  // timestamp then STAYS, as forensic material — `dispatchedAt -
  // dispatchStartedAt` is how long the spawn actually took, which a flag
  // cleared on success would have destroyed. A retry overwrites it with the new
  // attempt's start, which is the honest answer to "when did the dispatch that
  // is running now begin". One writer (`CoordStore.markDispatchStarted`), one
  // reader per consumer; there is no second writer to drift.
  //
  // AND IT NAMES THE WEDGE. `dispatch.ts`'s own comment on the refusal path
  // says it: "a run stuck in `planned` beside an unexplained new workspace is a
  // state no verb names, which is the class this build is judged on." With this
  // column, `planned` + a `dispatchStartedAt` older than `SPAWN_STALL_MS`
  // (shared/api.ts — a RENDERING threshold, deliberately not a copy of the
  // `ws-add` verb TIMEOUT) IS that state, rendered, for the first time.
  //
  // NOT A NEW RunState, deliberately: `RUN_STATES` and `RUN_TRANSITIONS` are
  // untouched and the coordinator skill's clauses say nothing new. `planned`
  // was overloaded — "opened, nobody has dispatched" and "dispatch in flight"
  // — and one nullable integer separates them without touching the machine.
  //
  // ADDITIVE, AND A SEPARATE MIGRATION, for the reason migrations 2, 3 and 4
  // each restate in turn: `db.ts` runs `for (let v = current; v <
  // COORD_SCHEMA_VERSION; v++)`, so an edit to an already-applied entry never
  // runs again against a file already past it. MIGRATIONS[0..3] are FROZEN.
  // NULLABLE WITH NO DEFAULT is the whole contract on the read side: NULL means
  // "no fresh-spawn dispatch has started for this run" (both of the conditions
  // named above), and a default would collapse that into "one started at the
  // epoch" — the overloaded-null defect at the one seam this column exists to
  // keep honest. `ALTER TABLE ... ADD COLUMN` is the only statement here;
  // nothing is rebuilt, renamed or repurposed.
  `
  ALTER TABLE runs ADD COLUMN dispatchStartedAt INTEGER;
  `,

  // ── 6: user_version 5 -> 6 ────────────────────────────────────────────────
  // D-792: WHAT REFUSED THIS DELIVERY, and for how long.
  //
  // `sweepMail`'s ladder has ten refusal paths; two of them write `lastError`
  // via `backOff` and the rest `continue` in silence. That silence is right as
  // a SCHEDULING decision — those gates hold indefinitely for a session that is
  // merely busy, and charging them toward `MAIL_MAX_ATTEMPTS` would park every
  // busy worker's mail. But "must not park" got implemented as "must not be
  // written down", and a delivery then sat `delivered`/`attempts: 0` for ELEVEN
  // HOURS, refused ~4,000 times, while every surface reported health.
  //
  // FOUR COLUMNS, NOT ONE, because they answer four different questions and
  // collapsing any pair re-creates the defect:
  //   lastGate   — WHICH gate (a closed `MailGate`, shared/api.ts)
  //   gateCount  — how many CONSECUTIVE refusals at that same gate
  //   gateSince  — when THIS gate first refused this row, unbroken
  //   gateAt     — when the most recent refusal was OBSERVED
  // `gateSince` and `gateAt` are not redundant: a sweep that has STOPPED
  // running leaves `gateSince` looking exactly like one still refusing, and
  // `now - gateAt` is the only thing that separates them.
  //
  // NOT A SCHEDULING INPUT, and that is the load-bearing constraint rather than
  // a nicety. Nothing reads these to decide whether, when or how often to
  // deliver — hence NO INDEX, deliberately: an index exists to serve a query,
  // a query here would be a scheduling read, and the absence is the evidence
  // there is none. `attempts` remains SEND-FAILURE budget alone and is
  // untouched by every gate below.
  //
  // ADDITIVE AND ITS OWN MIGRATION, for the reason 2..5 each restate: `db.ts`
  // runs `for (v = current; v < COORD_SCHEMA_VERSION; v++)`, so editing an
  // applied entry never runs again. MIGRATIONS[0..4] are FROZEN.
  //
  // NULLABLE, EXCEPT THE COUNT. NULL `lastGate` means "no ordinary gate has
  // refused this row" — a fresh delivery, or one that moved — and a default
  // would collapse that into "refused by something at the epoch", which is the
  // overloaded null this column exists to remove. `gateCount` defaults 0
  // because a count of refusals genuinely starts at none.
  `
  ALTER TABLE mail_deliveries ADD COLUMN lastGate TEXT;
  ALTER TABLE mail_deliveries ADD COLUMN gateCount INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE mail_deliveries ADD COLUMN gateSince INTEGER;
  ALTER TABLE mail_deliveries ADD COLUMN gateAt INTEGER;
  `,

  // ── 7: user_version 6 -> 7 ────────────────────────────────────────────────
  // Two columns recording what a dispatch DECIDED, as opposed to what it did
  // (D-1298). MIGRATIONS[0..5] ARE FROZEN, for the reason every entry above
  // states: db.ts's loop runs `for (v = current; v < COORD_SCHEMA_VERSION; v++)`,
  // so an amendment to an applied entry never runs again.
  //
  // `briefQueued` is `!resumed || clearedAt !== null` (coord/dispatch.ts) — the
  // answer to "did this dispatch actually queue a wave-brief". Its TRUE branch
  // already leaves a durable artefact, the brief mail row itself. Its FALSE branch
  // — a resume whose `/clear` was refused — left NOTHING, and absence there is
  // indistinguishable from "no dispatch ever happened", which is the one state an
  // operator most needs told apart from it. A reader could re-derive the formula
  // from `resumed`/`clearedAt`, but that is a re-derivation of a RULE, not a
  // record of a DECISION, and it silently changes meaning the day anything else
  // writes `clearedAt`.
  //
  // `clearError` is the `sendPrompt` refusal code that made it false. Today it
  // survives only as `run_events.detail`'s `clear-refused:<code>` — a table no
  // HTTP route serves — written through a MUTUALLY EXCLUSIVE ternary
  // (coord/dispatch.ts) that already drops it whenever `adopted` wins.
  //
  // NULLABLE, NO DEFAULT, both. NULL means "an older build wrote this row, or no
  // dispatch has committed for it". `briefQueued = 0` means "this dispatch queued
  // no brief". A `DEFAULT 0` would make those one value — the overloaded null this
  // file's own additive-only rule forbids at a new seam, and the exact defect the
  // dispatchStartedAt and gate-column entries above each argued through.
  `
  ALTER TABLE runs ADD COLUMN briefQueued INTEGER;
  ALTER TABLE runs ADD COLUMN clearError  TEXT;
  `,

  // ── 8: user_version 7 -> 8 ────────────────────────────────────────────────
  // A ONE-TIME DATA REPAIR (D-1424) — the only entry in this array that is not
  // DDL, and the reason it is one is that hand-editing a live coord.db is
  // available to nobody. MIGRATIONS[0..6] ARE FROZEN, for the reason every entry
  // above states: db.ts's loop runs `for (v = current; v < COORD_SCHEMA_VERSION;
  // v++)`, so an amendment to an applied entry never runs again.
  //
  // WHAT WENT WRONG. Until this build the reconcile sweep's landing half matched
  // a bare `\bD-<n>\b` anywhere in a plan's text while its orphan half, eleven
  // lines away, used the DEFINITION shape (D-1420, watch.ts). On 2026-09-02 a
  // BLOCKQUOTE citing an allocation RANGE — a line reading, in full, "> " then
  // bold "D-1294..D-1332" then "from POST /api/ledger/deviations" — stamped those
  // two numbers `landed` against a plan that CITES them and DEFINES neither.
  // `markLanded`'s `WHERE ... state = 'allocated'` (store.ts) makes a landing
  // terminal, so the corrected sweep can never re-decide them: the rows have to
  // be put back before it can.
  //
  // WHY TWO NUMBERS **AND** A PATH, AND NOT THE PATH ALONE. The path alone was
  // this repair's first design, on the measurement that the citing file defined
  // nothing the allocator had ever issued. THAT MEASUREMENT EXPIRED THE DAY AFTER
  // IT WAS TAKEN. The file merged to main on 2026-09-03 carrying a ledger of its
  // own; replaying `definitionsIn` over that copy yields a ledger of its own — a
  // D-1245..D-1252 band and an unbroken band from D-1333 UP, which that plan keeps
  // extending (#46 carried it past D-1366 the morning after this paragraph was
  // first written, which is why the cardinal that stood here is gone: it went
  // stale in one day, D-1444) — and the upper band is
  // allocator-issued by the file's own record. A path-keyed statement would
  // therefore have un-landed every one of those CORRECT rows, and would have found some
  // already there: the old bare-`\b` matcher landed D-1333 against this same file
  // too, and THERE IT WAS RIGHT. The repair would have created the corruption it
  // exists to fix.
  //
  // WHAT HOLDS THE NARROW FORM is a property of the two numbers, not of that
  // file's size — which is why it does not expire the way the first one did. The
  // citing file defines neither 1294 nor 1332, and cannot come to: both are
  // already DEFINED, on origin/main, in
  // 2026-09-02-program-leverage-wave7-f7.md, and an allocator-era number defined
  // in a second file is what `unallocatedDefinitions` and
  // `deviation-refs.test.ts` exist to catch. So no correctly-landed row can name
  // THIS pair against THIS path, however that plan grows. It does NOT generalise
  // to another citing file or another pair; the matcher fix is what stops there
  // being one.
  //
  // AFTER THIS both numbers are `allocated` again and the corrected sweep
  // re-decides them from the plans it can actually read — landing them against
  // the wave-7 plan that defines them, once the main checkout carries it, and
  // until then leaving an OPEN row, which is a true statement where the stamp was
  // a false one. `landedAt` is cleared with `landedIn` for the same reason: a row
  // that is `allocated` while still carrying a landing stamp is the overloaded
  // value this whole repair is about.
  //
  // `state = 'landed'` is BELT-AND-BRACES and no test can red it, which is said
  // here rather than hidden: `markLanded` is the only writer of `landedIn` in
  // `server/src` and it always sets `state`, `landedAt` and `landedIn` together,
  // so an `allocated` row carrying a non-null `landedIn` is a state this tree
  // cannot reach. A fixture that could red the predicate would have to invent
  // one. The two NUMBERS and the PATH are what actually hold this statement.
  `
  UPDATE ledger_alloc
     SET state = 'allocated', landedAt = NULL, landedIn = NULL
   WHERE state = 'landed'
     AND n IN (1294, 1332)
     AND landedIn = 'docs/superpowers/plans/2026-09-02-graphify-read-side-ccrc-level.md';
  `,

  // ── 9: user_version 8 -> 9 ───────────────────────────────────────────────
  //
  // The ask pre-emption lane. A child's live AskUserQuestion, held from the
  // operator's notification for a grace window so the child's parent can
  // answer it from the artifacts first.
  //
  // D-2169'S RULING ON `asks`: this table is a RECORD and an answer mutex. It
  // is authoritative for NEITHER of the two facts the lane turns on — the
  // question is authoritative on the child's live PANE, and the deferred push
  // is authoritative in the watcher's own memory. Its loss is therefore FREE:
  // with no rows, no parent is told and no parent can answer, so every ask
  // pushes immediately, which is the behaviour that shipped before this lane.
  // Putting the deferred push HERE instead would have inverted that — a lost
  // db would delete the notification outright, because `dialogIds` is stamped
  // on first sighting whether or not the push was raised, so no later tick
  // re-raises it.
  //
  // `state` is read back through `isAskState`, never a cast — the same
  // we-do-not-know rule as every enum column in this file. `askAt` is the
  // instance guard (D-2170): a snapshot of the hookstate's `updatedAt` at mint
  // time, because `askKey` hashes CONTENT and a child asking the same question
  // twice regenerates it byte-for-byte.
  `
    CREATE TABLE asks (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      at         INTEGER NOT NULL,
      childId    TEXT    NOT NULL,
      parentId   TEXT    NOT NULL,
      runId      INTEGER,              -- provenance only; an ask outlives its wave
      askKey     TEXT    NOT NULL,     -- askKey(hs.ask) at mint time
      askAt      INTEGER NOT NULL,     -- hookstate updatedAt at mint time (D-2170)
      dialogId   TEXT    NOT NULL,     -- the pane-scrape identity, for staleness
      question   TEXT    NOT NULL,
      options    TEXT    NOT NULL,     -- JSON array of option labels, in order
      state      TEXT    NOT NULL,     -- AskState; isAskState on read, never a cast
      answeredBy TEXT,                 -- a session id, or 'operator'
      answer     TEXT,                 -- the option label that was pressed
      answeredAt INTEGER,
      releasedAt INTEGER
    );
    CREATE INDEX asks_by_state ON asks(state);
    CREATE INDEX asks_by_child ON asks(childId);
    CREATE INDEX asks_by_parent ON asks(parentId, state);
  `,

  // ── 10: user_version 9 -> 10 ──────────────────────────────────────────────
  // D-2410: main took migration 9 for the ask lane while this wave was in
  // flight, so the cross-repo columns move intact to the next additive entry.
  // Cross-repo programmes: the ONE migration that build has (design 2026-09-08
  // §8). MIGRATIONS[0..8] ARE FROZEN, for the reason every entry above states:
  // db.ts's loop runs `for (v = current; v < COORD_SCHEMA_VERSION; v++)`, so an
  // amendment to an applied entry never runs again.
  //
  // `programs.homeProject` (§3 F2) — the project whose repository holds this
  // programme's ledger, spec and plan. A programme is initiated in ONE project
  // and its waves may dispatch runs into any; before this column "the
  // programme's own repo" was true by accident, whenever every wave happened to
  // share one project.
  //
  // `feed_events.runId` (§4) — which run a feed row is about, so
  // `GET /api/feed?program=` can join through `runs` to a programme. The
  // recorders that KNOW a run (the mail lane and the run-transition lane)
  // populate it; every other kind is programless.
  //
  // NULLABLE, NO DEFAULT, BOTH, and each null means one thing:
  //   `homeProject` NULL = no home was ever stored (an older row, or a
  //     coordinator that omitted it during the legacy generation). NOT "the
  //     home is the run's own project" — nothing is guessed into this column,
  //     precisely so a later explicit home can BACKFILL it rather than collide
  //     with a default nobody chose.
  //   `runId` NULL = this event is about no run. An `ask`/`done`/`merged` is
  //     about a SESSION; it is programless and appears unfiltered only. NOT
  //     "the run could not be read" — nothing here reads a run.
  // A `DEFAULT` on either would be the overloaded null the entries above each
  // argued through.
  `
  ALTER TABLE programs ADD COLUMN homeProject TEXT;
  ALTER TABLE feed_events ADD COLUMN runId INTEGER;
  `,

  // ── 11: user_version 10 -> 11 ─────────────────────────────────────────────
  // Review runs (design 2026-09-14 §5.1): a reviewer is a RUN of a new KIND,
  // reusing dispatch, mail, hold, slot and close rather than inventing a
  // lighter carrier. MIGRATIONS[0..9] ARE FROZEN, for the reason every entry
  // above states: db.ts's loop runs `for (v = current; v < COORD_SCHEMA_VERSION;
  // v++)`, so an amendment to an applied entry never runs again.
  //
  // `runs.kind` — 'work' | 'review'. NOT NULL DEFAULT 'work' on purpose, and
  // this is the ONE column in this file whose default is an assertion rather
  // than an overloaded null: every row that exists today IS a work run, with
  // no change of meaning, and a NULL here would say "kind unknown" about rows
  // whose kind is perfectly known. The revive path (`hydrateRun`) reads an
  // out-of-vocabulary token as `'unknown'`, the `RunState` idiom (D-2795).
  //
  // `runs.reviews` — the work run this review run reads; NULL on a work run.
  // Set at open, never updated. NULLABLE, NO DEFAULT: NULL means "this run
  // reviews nothing" — true of every work run — never "the reviewed run could
  // not be read". `REFERENCES runs(id)` with a NULL default is the one shape
  // SQLite's ALTER TABLE ADD COLUMN accepts for a foreign key.
  //
  // The index serves `reviewInFlightFor` — "is a non-terminal review run
  // already naming this work run" — which `POST /api/runs` asks on every
  // review open and `POST /api/runs/:id/advance` on every send-back.
  `
  ALTER TABLE runs ADD COLUMN kind TEXT NOT NULL DEFAULT 'work';
  ALTER TABLE runs ADD COLUMN reviews INTEGER REFERENCES runs(id);
  CREATE INDEX runs_by_reviews ON runs(reviews);
  `,

  // ── 12: user_version 11 -> 12 ───────────────────────────────────────────
  // The coordinator's project, stamped on the run AT OPEN TIME.
  //
  // Why stamped and not derived: the board places a coordinated workspace on
  // its coordinator's card, and deriving that placement from a LIVE read of
  // the coordinator's registry record means the workers scatter the moment
  // that record is archived, removed or unreadable. Stamping makes the
  // placement a fact the run carries for its whole life.
  //
  // NULLABLE, and null is a real answer with two producers: a run opened
  // before this column existed, and an open where the coordinator's registry
  // record could not be read. Both mean "not stamped", and the placement
  // policy treats both the same way — the session's own project.
  //
  // MIGRATIONS[0..10] are frozen: `db.ts:182` iterates `for (let v = current;
  // v < COORD_SCHEMA_VERSION; v++)`, so an edit to an applied entry never
  // runs against the live `~/.ccrc/coord.db`.
  //
  // THIS ENTRY WAS SLOT 11 WHEN IT WAS WRITTEN. #108 (review runs) merged
  // first and took `user_version 10 -> 11`, so this one moved down a slot at
  // merge time rather than sharing an index: two entries at one `user_version`
  // is a migration that never runs on a db that has already passed that
  // version. Nothing else about it changed. Re-verified against origin/main at
  // 2f9deae2 that `runs` carries no `coordProject` today.
  `
  ALTER TABLE runs ADD COLUMN coordProject TEXT;
  `,

  // ── 13: user_version 12 -> 13 ───────────────────────────────────────────
  // Account-pool membership: the authoritative store (design 2026-09-18 §5.2).
  //
  // ROW PER EDGE, not a column on an account (operator ruling 2). `subjectKind`
  // exists from day one though wave 1 writes only 'account' rows: the project
  // half may migrate in later, and a later product decision's `user -> pinned account` is
  // a DIFFERENT EDGE, not a wider column. Wave 1's "one pool per account" is a
  // PARTIAL UNIQUE INDEX, so relaxing it to multi-pool later drops an index and
  // rewrites no rows and changes no wire shape — where widening a column would
  // change the rule in three languages at once.
  //
  // `addedBy` is NULLABLE and null is a real answer: a row written by a path
  // that had no session identity. It is attribution, never authentication.
  //
  // `pool_epoch` takes the single-row idiom from `coordinator_state` above
  // (`id INTEGER PRIMARY KEY CHECK (id = 1)`) and is SEEDED here, so every
  // reader after this migration finds a row and none has to handle its absence.
  // Epoch 0 means "nothing has ever been tagged", which is a measurement.
  //
  // MIGRATIONS[0..11] are frozen: `db.ts:182` iterates from the live
  // `user_version`, so an edit to an applied entry never runs.
  //
  // THIS ENTRY IS SLOT 13 AS WRITTEN. PR #40 (automation-runner) carries a
  // migration spelled slot 11 — already taken on main — so it must move up when
  // rebased and may take 13 first. Migration 12's own comment records the last
  // branch that lost this race. RE-MEASURE against origin/main before merge.
  `
  CREATE TABLE pool_edges (
    id          INTEGER PRIMARY KEY,
    subjectKind TEXT    NOT NULL,
    subjectId   TEXT    NOT NULL,
    pool        TEXT    NOT NULL,
    addedAt     INTEGER NOT NULL,
    addedBy     TEXT
  );
  CREATE UNIQUE INDEX pool_edges_one_per_account
    ON pool_edges(subjectId) WHERE subjectKind = 'account';

  CREATE TABLE pool_epoch (
    id       INTEGER PRIMARY KEY CHECK (id = 1),
    epoch    INTEGER NOT NULL,
    issuedAt INTEGER NOT NULL,
    digest   TEXT    NOT NULL
  );
  INSERT INTO pool_epoch (id, epoch, issuedAt, digest) VALUES (1, 0, 0, '');
  `,

  // ── 14: user_version 13 -> 14 ───────────────────────────────────────────
  // The update control plane (design 2026-09-20 §6): the release CATALOGUE,
  // each node's verdict on a release, the node INVENTORY, the DESIRED STATE
  // per scope, and the projection's epoch. Every column the whole design
  // needs — `notify`, which W3 reads; the lease and request columns, which
  // W4's dispatcher writes — ships in THIS ONE slot, so no later wave of that
  // design claims a second.
  //
  // ONE WRITER PER COLUMN GROUP. Each group's comment below names the METHOD
  // that writes it, because `update-writer-groups.test.ts` scans `store.ts`'s
  // SQL and binds method names to these column lists; a comment naming
  // something other than the method would be a second, unpinned claim. The
  // spec's per-row `upsertRelease` does not appear: the yank mark is a
  // statement about a whole listing, so the ONE catalogue writer is
  // `applyReleaseListing` (D-3180). `nodes.role` and
  // `nodes.label` sit on the key line but belong to the measurement group;
  // `nodes.nodeId` is the row KEY — the measurement writers' INSERT creates a
  // row under it and only `rekeyNode` changes it. `update_intent` and
  // `update_epoch` are one group each, and their one writer is `setIntent`.
  //
  // Enumerated columns are TEXT with no SQL CHECK — this file's header idiom:
  // each vocabulary lives ONCE in `shared/api.ts` (union + runtime array +
  // guard) and its store reader maps an out-of-vocabulary token to a stated
  // fallback, never a cast. The ones whose fallback is NOT a we-do-not-know
  // member (D-3181): `releases.channel` and `nodes.role`
  // read NULL, as `nodes.channel` and `nodes.requestedKind` do;
  // `nodes.stampRead` reads `unreadable`; `update_intent.auto`
  // reads `off` (nothing unattended); `update_intent.notify` reads `channel`
  // (the operator hears of more, never of nothing). An out-of-vocabulary
  // `update_intent.channel` resolves the node's `nodes.channel` to NULL with
  // the reason in `resolveDetail` — never the fleet default, which would be
  // fail-open.
  //
  // Every version-bearing column holds the TAG form (`vX.Y.Z`, decision 2).
  // Every time column is epoch MS — `reportedStartedAt`/`reportedUpdatedAt`
  // included: the report file carries unix SECONDS and the inventory sweep
  // converts them at its one validator, so no reader here ever sees seconds.
  //
  // `releases` is NEVER DELETED FROM. A draft, or a release absent from a
  // later listing, is `yanked = 1` (§7); the row stays, so a node running a
  // yanked tag still has a catalogue row that says so.
  //
  // `nodes.updateState` is `NOT NULL DEFAULT 'idle'`
  // (D-3186): a never-dispatched node IS idle, and the
  // measurement writer's first INSERT must be able to name only identity,
  // measurement and report columns — without a default it would have to name
  // the lease column the writer-group scan forbids it. Like `runs.kind`'s
  // default (entry 11), this asserts something true of every row; it is not
  // an overloaded null.
  //
  // The NULLs are real answers, one meaning each (§6 "Null discipline"):
  // `commitSha NULL` = `target_commitish` was a branch name; `notifiedAt NULL`
  // = no release push sent; `currentVersion NULL` with `stampRead = 'ok'` = an
  // unversioned build; `measuredAt NULL` = never measured; `highestVersion
  // NULL` = UNCONSTRAINED only when `floorRead = 'absent'` (measured, this
  // sweep OR CARRIED FORWARD from an earlier one, that there is no floor
  // file, or a garbled one) — a NULL beside `floorRead = 'unmeasured'` means
  // NOTHING WAS EVER MEASURED for this row, and the resolver refuses to
  // treat that as unconstrained (D-3213, corrected by fix round 1's own
  // review, I-1: the STATE carries forward with the value, so a
  // previously-absent floor never relabels itself `unmeasured` just because
  // one later sweep's own read failed); `previousVersion NULL` = nothing to
  // roll back to, by the same `previousRead` distinction; `agentOps NULL` = no agent by construction (a server-role
  // row) while `''` = an agent too old to say; `unreachableSince NULL` iff
  // reachable; `reportedPhase NULL` = no report file, distinct from
  // `'unknown'`, a phase outside the vocabulary; `desiredTag NULL` carries
  // its reason in `resolveDetail`; `requestedTag NULL` = no operator request
  // outstanding; `supersededBy NULL` = live.
  //
  // `update_intent` is SEEDED with the fleet default (`scope = '*'`) and
  // `update_epoch` with epoch 0, so no reader handles either's absence.
  // `update_epoch` takes `pool_epoch`'s single-row idiom (entry 13) but NOT
  // its `digest` column: `pool_epoch.digest` is provenance that nothing
  // reads (`poolEdgeDigest`'s docstring in `store.ts`), and the projection's
  // torn-write detectors are its `end` terminator and its 65536-byte cap
  // (§9) — a digest here would be a column with no reader.
  //
  // MIGRATIONS[0..12] are frozen: `db.ts:182` iterates from the live
  // `user_version`, so an edit to an applied entry never runs.
  //
  // THIS ENTRY IS SLOT 14 AS WRITTEN. PR #40 (automation-runner) is open and
  // stale: its tree predates entries 12 and 13 and still spells its own
  // migration slot 11, so its next rebase renumbers it into THIS slot. Two
  // entries at one `user_version` is a migration that never runs on a db
  // already past it (entry 12's paragraph records the last branch that lost
  // this race); whichever merges second moves up. RE-MEASURE against
  // origin/main immediately before the PR and again before merge — the
  // banner count on main must still be 13:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  // `coord-db.test.ts`'s banner-sequence case reds a textual double slot left
  // in THIS tree; a slot another branch holds is visible only to that
  // measurement.
  `
  CREATE TABLE releases (
    -- catalogue columns: writer = the poller (§7), method applyReleaseListing
    -- tag: NOT NULL PRIMARY KEY (D-3212) — SQLite's rowid-table rule admits a
    -- NULL TEXT primary key otherwise; the writer's own guard (isReleaseTag)
    -- was the only thing standing between a NULL key and more than one row.
    tag TEXT NOT NULL PRIMARY KEY, version TEXT NOT NULL, channel TEXT NOT NULL, publishedAt INTEGER NOT NULL,
    commitSha TEXT, tarballUrl TEXT NOT NULL, bundleListed INTEGER NOT NULL, notes TEXT,
    yanked INTEGER NOT NULL DEFAULT 0, observedAt INTEGER NOT NULL,
    -- notification columns: writer = the notifier (W3), method markReleaseNotified
    notifiedAt INTEGER
  );
  CREATE TABLE node_release_refusals (
    -- writer = the inventory sweep, method refuseRelease; cleared by clearRefusals / ackNode; re-keyed by rekeyNode
    nodeId TEXT NOT NULL, tag TEXT NOT NULL, at INTEGER NOT NULL, detail TEXT NOT NULL,
    PRIMARY KEY (nodeId, tag)
  );
  CREATE TABLE nodes (
    -- nodeId: NOT NULL PRIMARY KEY (D-3212) — same rowid-table gap as
    -- releases.tag; the guard was NODE_ID_RE, not the column.
    nodeId TEXT NOT NULL PRIMARY KEY, role TEXT NOT NULL, label TEXT NOT NULL,
    -- measurement columns: upsertNodeMeasurement, markUnreachable
    currentVersion TEXT, currentSha TEXT, currentRef TEXT, currentBuiltAt TEXT, currentDirty INTEGER,
    stampRead TEXT NOT NULL, installState TEXT NOT NULL, provenance TEXT NOT NULL, caps TEXT NOT NULL,
    agentOps TEXT, highestVersion TEXT, previousVersion TEXT,
    -- floorRead / previousRead: fix round 1, D-3213 (re-review N-1) -- the
    -- STORED read-STATE beside each tag column ('measured' | 'absent' |
    -- 'unmeasured'), a fact about the ROW: 'unmeasured' means NEVER
    -- measured (no sweep, this one or an earlier one, has read this file).
    -- applyMeasurement carries the PAIR (value AND state) forward from the
    -- row when a sweep's own raw read is 'unmeasured' and the row already
    -- held something better, rather than overwrite it with NULL, so
    -- highestVersion alone can no longer tell "no floor file" (unconstrained,
    -- section 9) apart from "never measured" (never unconstrained -- resolve.ts
    -- checks the state, not just the value, and refuses to resolve instead).
    -- This slot is still UNMERGED (entry 14 as written), so the two columns
    -- join the measurement group's DDL directly rather than a later
    -- migration.
    floorRead TEXT NOT NULL, previousRead TEXT NOT NULL,
    os TEXT NOT NULL, measuredAt INTEGER,
    reachable INTEGER NOT NULL, unreachableSince INTEGER,
    -- report columns: upsertNodeMeasurement
    reportedPhase TEXT, reportedTarget TEXT, reportedStartedAt INTEGER, reportedUpdatedAt INTEGER, reportedDetail TEXT,
    -- lease columns: dispatchNode (W4), releaseLease, settleNode, ackNode
    updateState TEXT NOT NULL DEFAULT 'idle', updateTarget TEXT, updateStartedAt INTEGER, updateDetail TEXT,
    -- resolved columns: resolveNode
    channel TEXT, desiredTag TEXT, resolveDetail TEXT,
    -- request columns: requestNode (W4) sets; settleNode and ackNode clear
    requestedTag TEXT, requestedKind TEXT, requestedAt INTEGER,
    -- identity column: rekeyNode
    supersededBy TEXT
  );
  CREATE TABLE update_intent (
    -- writer = the intent route (§12), method setIntent
    -- scope: NOT NULL PRIMARY KEY (D-3212) — same rowid-table gap; the guard
    -- was FLEET_SCOPE / a live nodeId, not the column.
    scope TEXT NOT NULL PRIMARY KEY, channel TEXT NOT NULL, pinnedTag TEXT, auto TEXT NOT NULL, notify TEXT NOT NULL,
    setAt INTEGER NOT NULL, setBy TEXT NOT NULL
  );
  INSERT INTO update_intent VALUES ('*', 'stable', NULL, 'off', 'channel', 0, 'migration');
  -- writer = setIntent, in the same transaction as the intent row and the journal append
  CREATE TABLE update_epoch (id INTEGER PRIMARY KEY CHECK (id = 1), epoch INTEGER NOT NULL, issuedAt INTEGER NOT NULL);
  INSERT INTO update_epoch (id, epoch, issuedAt) VALUES (1, 0, 0);
  `,
  // ── 15: user_version 14 -> 15 ───────────────────────────────────────────
  // Indexes for the stall watch's per-candidate mail read, `CoordStore.stallMailFor` (worker stall watch wave 5).
  // That read runs once per stall candidate per sweep on the server's one synchronous handle, and before this entry
  // both of its statements planned `SCAN mail` and `SCAN mail_deliveries` (EXPLAIN QUERY PLAN, measured), so every
  // sweep's cost grew with the whole mail history, which is never pruned.
  //
  // THREE INDEXES, AND `mail_deliveries(toId)` IS NOT ONE OF THEM. The review that found the scan proposed
  // `mail_deliveries(mailId)` and `mail_deliveries(toId)`. Measured: an index led by `toId` takes over every
  // delivery read that filters `toId = ? AND state IN ('queued','delivered')`, because this server never runs
  // ANALYZE and the planner rates one equality above a two-value IN. On a 20 000-mail fixture whose busiest
  // recipient held half the deliveries, the peer-duplicate and peer-quota probes went from about 0.01 ms to about
  // 14 ms and `outstandingMailFor` from about 0.7 ms to about 33 ms. The read's delivered-to arm is bounded through
  // `mail_by_at` instead (`store.ts`, `stallMailFor`), so it needs no `toId` index. `stall-store.test.ts`'s plan rows
  // pin that those reads still use `mail_deliveries_due`.
  //
  // `mail_by_run` serves the read's run clause (and `hasMailWithSubject`, every per-run mail statement, and the
  // health read's join); `mail_by_at` its horizon; `mail_deliveries_by_mail` its delivery statement. `mail` is
  // append-only and `mail_deliveries.mailId` is never rewritten, so the write cost is one b-tree insert per row.
  // `IF NOT EXISTS`, so a database where an operator made one of these by hand still starts.
  //
  // MIGRATIONS[0..13] are frozen: `db.ts` iterates from the live `user_version`, so an edit to an applied entry
  // never runs. THIS ENTRY IS SLOT 15 AS WRITTEN, measured against origin/main at the wave's first step; an open
  // branch held `user_version 14 -> 15` too, and whichever merges second moves up (entry 12 records the last branch
  // that lost this race). RE-MEASURE immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE INDEX IF NOT EXISTS mail_by_run ON mail(runId);
  CREATE INDEX IF NOT EXISTS mail_by_at ON mail(at);
  CREATE INDEX IF NOT EXISTS mail_deliveries_by_mail ON mail_deliveries(mailId);
  `,
  // ── 16: user_version 15 -> 16 ─────────────────────────────────────────────
  // Child reclamation (design 2026-09-22 §5.1, §5.3): `runs.sessionBornAt`, the
  // child's BIRTH — write-once per BOUND session, never a first stamp per run.
  // `dispatchStartedAt` (migration 5) keeps its every-attempt meaning: it
  // moves on every fresh-spawn dispatch attempt, retries included, and the
  // spawn-in-flight render still reads it unchanged. `sessionBornAt` answers a
  // narrower question — "when was THIS occupant's tenancy of this workspace
  // minted" — and `childBirthOf` (`coord/childSpent.ts`) moves onto this
  // column in the same task that adds it, so every PR row a child's branch has
  // ever carried is placed against the SESSION's own birth, not against
  // whichever attempt most recently touched `dispatchStartedAt`.
  //
  // `runs.sessionBornFor` — a cross-build rollback can leave a stale birth on
  // a row, which is why this column rides beside `sessionBornAt` — names the
  // session the birth was recorded FOR. This build's `CoordStore.bindSession`
  // is the only writer that keeps both columns honest across a rebind; an
  // OLDER build's `clearSession`/two-argument `setSession` unbind or rebind
  // `sessionId` without touching either, so a roll-forward after a
  // roll-back-then-forward across this migration can leave a row whose
  // `sessionId` has moved on while its birth still names the PREVIOUS
  // occupant. `childBirthOf` refuses to place a birth unless `sessionBornFor`
  // still equals the row's own `sessionId`, so that stale pairing reads as
  // unplaceable rather than as a too-early date on the new occupant.
  // `childBirthOf` ALSO requires `sessionBornAt` to equal `dispatchStartedAt`
  // (migration 5) — the `sessionBornFor` check alone cannot see a rollback
  // followed by a SAME-id redraw (a recycled slug, spec §5.5, extended across
  // a rollback: the id never changes, so `sessionBornFor` still matches), but
  // every genuine re-mint re-stamps `dispatchStartedAt` first, so a birth
  // still dated to an earlier occupant no longer agrees with it either. Both
  // columns have no migration of their own — this slot has never shipped, so
  // they are edited in place rather than adding a slot 17 for a fix to a slot
  // nothing has run yet.
  //
  // The backfill dates every row that already carries a bound session to the
  // ONLY birth this build has ever recorded for it — `dispatchStartedAt` —
  // with `sessionBornFor` set to that same row's own `sessionId` (never a
  // second read: the row already carries both). Setting `sessionBornAt` FROM
  // `dispatchStartedAt` also means the equality check above is trivially
  // satisfied for every backfilled row — no separate write is needed. ONE
  // exception: a row whose `run_events` trail carries a `spawn-adopted:` event bound to an
  // EARLIER attempt's workspace, never this session's own mint (`dispatch.ts`'s
  // fresh arm: an adopted winner binds with a NULL birth, because the
  // workspace it adopted may be an earlier attempt's, and a backfilled guess
  // would date it to the wrong attempt). An unbound row (`sessionId IS NULL`)
  // is left NULL by the `WHERE` clause alone, matching a run nothing has ever
  // dispatched. The exclusion OVER-REACHES in one narrow, fail-closed way,
  // accepted rather than special-cased: a row whose CURRENT occupant is a
  // clean re-dispatch — `clearSession` unbound the adopted occupant, then a
  // fresh `ws-add` bound a new one — still carries the OLD `spawn-adopted:`
  // event on its trail from the earlier occupant, so the backfill leaves it
  // NULL too, even though the current occupant's own mint was clean. A row in
  // that shape reaches `sessionBornAt`/`childBirthOf`'s live write path on its
  // NEXT dispatch regardless, since `bindSession` — not the backfill — is
  // this build's own ongoing writer; the backfill only ever dates history the
  // live path has not yet had a chance to.
  //
  // MIGRATIONS[0..14] are frozen: `db.ts:182` iterates from the live
  // `user_version`, so an edit to an applied entry never runs.
  //
  // THIS ENTRY WAS SLOT 15 WHEN IT WAS WRITTEN. #237 (the stall watch's mail
  // indexes) merged first and took `user_version 14 -> 15`, so this one moved
  // up a slot at merge time rather than sharing an index: two entries at one
  // `user_version` is a migration that never runs on a db that has already
  // passed that version. Nothing else about it changed.
  `
  ALTER TABLE runs ADD COLUMN sessionBornAt INTEGER;
  ALTER TABLE runs ADD COLUMN sessionBornFor TEXT;
  UPDATE runs SET sessionBornAt = dispatchStartedAt, sessionBornFor = sessionId
    WHERE sessionId IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM run_events e WHERE e.runId = runs.id AND e.detail LIKE 'spawn-adopted:%');
  `,
  // ── 17: user_version 16 -> 17 ─────────────────────────────────────────────
  // Stall watch settings (design 2026-10-05 §8): the operator's stall-watch level and quiet time, chosen in Settings.
  // ONE ROW, `CHECK (id = 1)`, the `coordinator_state` idiom. Its writer is `CoordStore.setStallSettings`, called only
  // by the settings POST; its reader is `CoordStore.stallSettings`, whose values `parseStallSettings` (`stallsettings.ts`)
  // decides: `level` through `isStallLevelChoice` and `quietMs` through `isStallQuietMs`, never cast. `quietMs` NULL is
  // the built-in quiet time, and has no other meaning.
  //
  // THE SEED IS TODAY'S BEHAVIOUR: `follow` (the fleet box's files decide) and NULL (the built-in quiet time), so this
  // entry changes nothing on deploy. `STALL_SETTINGS_SEED` (`stallsettings.ts`) carries the same two values for the
  // store's insert arm, which a lost row takes.
  //
  // `run_events_by_at` serves the notice-count read, `CoordStore.stallObservationsSince` (§11): `run_events` had only
  // `run_events_by_run(runId, at)`, whose leading column is `runId`, so a window on `at` alone scanned the table. This
  // server never runs ANALYZE, so the planner's choice for a one-sided range is fixed, and
  // `stall-settings-store.test.ts` pins the plan (departure `run-events-at-index` (D-4028)). `IF NOT EXISTS`, so a
  // database where an operator made it by hand still starts.
  //
  // MIGRATIONS[0..15] are frozen. THIS ENTRY IS SLOT 17 AS WRITTEN, measured against origin/main at the wave's first
  // step; whichever branch holding the same slot merges second moves up. RE-MEASURE immediately before the PR and
  // before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE stall_settings (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    level     TEXT NOT NULL,
    quietMs   INTEGER,
    updatedAt INTEGER NOT NULL
  );
  INSERT INTO stall_settings (id, level, quietMs, updatedAt) VALUES (1, 'follow', NULL, 0);
  CREATE INDEX IF NOT EXISTS run_events_by_at ON run_events(at);
  `,
  // ── 18: user_version 17 -> 18 ─────────────────────────────────────────────
  // The dead-coordinator lane's DURABLE first-dead anchor (workspace lifecycle spec 2026-09-24 §5.4, "The hour is the
  // lane's own observation, made durable"): one row per claimant the lane last measured CRASHED — `firstDeadAt`, the
  // first pass of the episode, and `lastDeadAt`, the latest — written on a crashed pass and deleted on any alive,
  // unmeasurable or non-crash answer (`CoordStore.setDeadAnchor`/`deleteDeadAnchor`, the table's one writer pair).
  // Epoch ms, the server's clock. The table survives restarts; `.supervised`'s stamp may only RAISE the anchor
  // (`deadCoordinatorSince`).
  //
  // A NEW TABLE AND NOTHING ELSE, and that is the choice that keeps a ROLLBACK bootable — `ccrc-update-watchdog` can
  // roll a server box back with no human in the loop. MEASURED against `origin/main`'s own `db.ts` (wave 4's plan,
  // Pre-flight): an older build opening a file at `user_version 18` takes rule 3 — it warns, reads as-is, migrates
  // nothing, and its runs, mail, claims and ledger reads and writes work unchanged, because it never names this table
  // and every read names its columns. An `ALTER TABLE runs ADD COLUMN … NOT NULL` would have been the dangerous shape:
  // an older build's `INSERT INTO runs` names no such column. What the older build cannot do is keep the anchors, so
  // rows it leaves behind are an episode nobody measured — which is why `lastDeadAt` rides beside `firstDeadAt`, and
  // the lane restarts an episode whose last crashed pass is older than `DEAD_COORDINATOR_GAP_MS` (the departure
  // `dead-anchor-restarts-after-an-unobserved-gap`).
  //
  // MIGRATIONS[0..16] are frozen: `db.ts` iterates from the live `user_version`, so an edit to an applied entry never
  // runs. THIS ENTRY WAS SLOT 17 WHEN ITS PLAN WAS WRITTEN. Stall-watch-settings W1 (#320) merged first and took
  // `user_version 16 -> 17`, so this one moved up a slot rather than sharing an index, as entry 12 did before it.
  // RE-MEASURE immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE dead_claimants (claimantId TEXT NOT NULL PRIMARY KEY, firstDeadAt INTEGER NOT NULL, lastDeadAt INTEGER NOT NULL);
  `,
  // ── 19: user_version 18 -> 19 ─────────────────────────────────────────────
  // The dead-coordinator breaker's TYPED STATE (workspace lifecycle spec 2026-09-24 §5.4 and §12; the operator's ruling
  // 4286, which chose a dedicated typed table over a sentinel claimant row or an untyped `run_events` marker). ONE ROW,
  // `CHECK (id = 1)`, the `coordinator_state` and `stall_settings` idiom: it is control state, never a claimant, so no
  // `claimedBy` can collide with it.
  //   - `state` is `dirty`, `clean` or `sealed`. The lane writes `dirty` ALONE, in its own statement, before it changes any
  //     anchor (`CoordStore.markDeadCoordinatorBreakerDirty`), and `clean` only in the ONE transaction that also writes the
  //     breaker's exact held snapshot and every anchor change of the pass (`CoordStore.commitDeadCoordinatorBreakerState`).
  //     `sealed` (fix round 5, D-4916, the operator's choice of 2026-10-13, "Seal on clean shutdown") is `clean` with a
  //     witness: the server's shutdown handler writes it, in one generation-checked statement over the same snapshot, only
  //     when nothing is pending and the state is durably clean (`CoordStore.sealDeadCoordinatorBreakerState`). A start
  //     trusts a snapshot ONLY when it reads `sealed`, and the lane's first pass writes `clean` back at once
  //     (`unsealDeadCoordinatorBreakerState`); `clean` and `dirty` both seed the conservative hold.
  //   - `generation` moves on at every write, so a commit lands only over the dirty mark it was handed.
  //   - `held` is that snapshot, in `deadCoordinatorBreakerHeldDetail`'s encoding (the `run_events` record's): NULL only
  //     on a row marked dirty before any snapshot landed.
  //   - `writtenAt` is the write-time clock of the last write (epoch ms, the server's clock).
  // NO SEED ROW. An absent row reads as dirty (`CoordStore.deadCoordinatorBreakerState`'s `absent`), so the first pass
  // after the deploy that creates this table flags every claimant it does not release (it holds them only when two or more
  // stand unreleased) and writes the first exact snapshot: a database whose lane ran on an older build carries no record
  // of that lane's hold, and an empty seed would read as "nothing held". Clean (unsealed), dirty, absent and unreadable
  // all fail shut; nothing clears dirty by comparing timestamps.
  //
  // A NEW TABLE AND NOTHING ELSE, entry 18's argument: an older build opening a file at `user_version 19` takes rule 3
  // (it warns, reads as-is, migrates nothing) and never names this table, so its runs, mail, claims and ledger work
  // unchanged. What it cannot do is keep the breaker's hold — which is why the spec's §12 says to disarm the lane before
  // rolling back below this release.
  //
  // MIGRATIONS[0..17] are frozen. THIS ENTRY IS SLOT 19 AS WRITTEN, measured against origin/main (28e8dc1b2, 18 entries)
  // at this fix round's first step; whichever branch holding the same slot merges second moves up. RE-MEASURE
  // immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE dead_coordinator_breaker_state (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    generation INTEGER NOT NULL,
    state      TEXT NOT NULL CHECK (state IN ('clean', 'dirty', 'sealed')),
    held       TEXT,
    writtenAt  INTEGER NOT NULL
  );
  `,
  // ── 20: user_version 19 -> 20 ─────────────────────────────────────────────
  // The temp-root collector's Settings switch (path-identity spec 2026-10-12 §5.2; child reclamation wave 10). ONE
  // ROW, `CHECK (id = 1)`, the `stall_settings` idiom. Its one writer is `CoordStore.setCollectLane`, called only by
  // `POST /api/coord/collect-lane` and the collector's one latch helper; its reader is `CoordStore.collectLaneRow`,
  // whose raw values `measureCollectLaneRow` (`collectLane.ts`, L1) decides, never cast. camelCase columns, the house
  // style: `choice` is the raw stored token (only exact `live` arms); `fleetNodeId` the directly measured fleet node
  // the operator confirmed (null for `off`); `markerRetiredAt` the legacy marker's journaled latch (null until a
  // listing proves the marker absent, and never cleared once set); `generation` the database half of the generation
  // proof; `updatedAt` a diagnostic wall time, never an arming input.
  //
  // THE SEED IS TODAY'S BEHAVIOUR, and it is EXACT: `off`, no node, no latch, generation 0, updatedAt 0. Beside a
  // missing journal it is the one bootstrap, under which the legacy marker alone still arms the lane, so this entry
  // changes nothing on deploy. An absent row, or a row that differs from the seed in any field, is not the seed, and
  // nothing inserts one. `choice` deliberately carries NO CHECK: a token a newer build writes must not stop an older
  // build opening the file; this build reads it as readable but ineffective.
  //
  // The proof's other half is `~/.ccrc/collect-lane-generation.log`, the server-owned generation journal: appended
  // BEFORE this row is updated, never replayed into it, never rebuilt from it, and never restored with a snapshot of
  // this file. The row is coherent only when the journal's maximum equals `generation`.
  //
  // A NEW TABLE AND NOTHING ELSE, the `dead_claimants` entry's shape and for its reason: an older build opening a file
  // at `user_version 20` takes rule 3 (it warns, reads as-is and migrates nothing), never names this table, and boots;
  // the legacy marker alone then arms its lane.
  //
  // Every earlier entry is frozen: `db.ts` iterates from the live `user_version`, so an edit to an applied entry never
  // runs. THIS ENTRY WAS SLOT 19 WHEN ITS PLAN WAS WRITTEN. Workspace lifecycle W6 (#351) merged first and took
  // `user_version 18 -> 19`, so this one moved up a slot rather than sharing an index, as entry 18 did before it. The
  // delegation-broker wave 3 plan names a slot too, and whichever branch holding one merges second moves up.
  // RE-MEASURE immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE collect_lane_settings (
    id              INTEGER PRIMARY KEY CHECK (id = 1),
    choice          TEXT NOT NULL,
    fleetNodeId     TEXT,
    markerRetiredAt INTEGER,
    generation      INTEGER NOT NULL,
    updatedAt       INTEGER NOT NULL
  );
  INSERT INTO collect_lane_settings (id, choice, fleetNodeId, markerRetiredAt, generation, updatedAt)
    VALUES (1, 'off', NULL, NULL, 0, 0);
  `,
  // ── 21: user_version 20 -> 21 ─────────────────────────────────────────────
  // D-5290 (coordinator-first routing spec 2026-10-17 §5.2): an ask row may be MINTED `released`, never held, when
  // its child's parent is not live (`parent-not-live`) or is a session of another project (`parent-project-mismatch`):
  // the operator is pushed on the same tick, and the row is the journal of why the parent was skipped. `releaseReason`
  // is that why, NULL for every row the hold minted (a lapse or a decline leaves it NULL too). Read back through
  // `isAskReleaseReason`, never a cast; NO CHECK, for the reason `collect_lane_settings.choice` gives: a token a newer
  // build writes must not stop an older build opening the file.
  //
  // ONE ADDITIVE COLUMN, nullable, no default, and nothing else: an older build opening a file at `user_version 21`
  // takes rule 3 (it warns, reads as-is and migrates nothing); its `ASK_COLS` never names the column, so it reads these
  // rows as the lapsed `released` rows they look like. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE asks ADD COLUMN releaseReason TEXT;
  `,
  // ── 22: user_version 21 -> 22 ─────────────────────────────────────────────
  // The delegation broker's REPORT-ONLY coordination projection (delegation broker wave 3, spec §5.2): the six
  // `delegation_*` tables, of the complete future-facing shape, in ONE step — waves 4-7 add code and no schema.
  //   - `delegation_sessions`, `_attempts`, `_activities`, `_leases`, `_lineage`, `_events`. Columns are camelCase, tables and
  //     indexes snake_case, every instant is epoch ms (the server's clock); the checkpoint and the journal spell the same
  //     instants as canonical UTC strings, and `delegation-model.ts` is the one codec between the two.
  //   - THEY ARE REPAIRABLE OUTPUT, NEVER AUTHORITY. The journal (`delegation-events.log`) and the checkpoint
  //     (`delegation-checkpoint.json`) are the record. The checkpoint carries sessions, attempts, activities, leases and
  //     lineage, and `CoordStore.projectDelegationCheckpoint` rebuilds exactly those five in one transaction: it deletes the
  //     lineage, leases, attempts and activities, deletes the sessions (and, first, the events) that LEFT the checkpoint,
  //     upserts the staying sessions in place, and inserts the activities, attempts, leases and lineage. An ordinary
  //     application that only adds rows and updates some does less: `CoordStore.projectDelegationCheckpointChanges` writes
  //     just the changed rows (a compare-and-swap UPDATE each, a plain INSERT for each new row) and holds the five tables to
  //     the new checkpoint's row counts, falling back to the full projection for anything else; a lease row only ever UPDATEs there (a new lease takes the full projection). The checkpoint
  //     carries NO events, so `delegation_events` is journal-derived: only `CoordStore.insertDelegationEvent` and its batch
  //     `insertDelegationEvents` write it, a
  //     projection deletes the events of a session that leaves and touches no other, and a lost or damaged events table is
  //     repaired by replaying the retained journal through those two (Task 8), NOT by projecting. Nothing else
  //     writes any of the six. So SQLite never becomes a second identity source, and it holds no health and no
  //     coordinator intent as an authority (the checkpoint's `observationIntervals` and `coordinatorIntentByParent` do).
  //     Bucket cursors and pruning holds have NO table: they live in the checkpoint alone.
  //   - WAVE 3 WRITES A LEASE ROW ONLY BY REPLAYING A DURABLE `lease-created` ENTRY, and fixes generation 0, equal creating
  //     and current journal sequences, `ephemeral` disposition, `not-due` cleanup and every transition clock, evidence and
  //     carrier field to NULL. The DDL deliberately allows more (adoption, retention, promotion, cleanup, a carrier
  //     generation, a release) because later waves fill those in; the guard is `assertLease` in code (wave 3's, loosened by
  //     wave 5's transitions), so the schema never has to change to loosen it.
  //   - THE TWO PARTIAL IDENTITY INDEXES on `delegation_leases` are one idea in two halves. SQLite treats NULLs in a UNIQUE
  //     index as distinct, so a single UNIQUE (project, adminRecord, creationBase, canonicalPath) would admit unlimited
  //     duplicates whose `creationBase` is NULL; one index per nullness avoids that, and both cover UNRELEASED rows only
  //     (`releasedAt IS NULL`) so the exact tuple is reusable once its lease is released. `delegation_leases_one_active_path`
  //     is independent: no two unreleased leases own one `canonicalPath`.
  //   - An unresolved, conflicting or unmeasured ATTEMPT may keep `canonicalPath` NULL; a linked one may not.
  //   - `delegation_lineage.runId` is a foreign key to `runs(id)`; every other key is internal to the six.
  //
  // A NEW SET OF TABLES AND NOTHING ELSE, entries 18, 19 and 20's argument, and the choice that keeps a ROLLBACK bootable: an
  // older build opening a file at `user_version 22` takes `db.ts` rule 3 (it warns, reads as-is, migrates nothing) and
  // never names these tables, so its runs, mail, claims and ledger work unchanged, and no table it owns was altered.
  //
  // MIGRATIONS[0..20] are frozen: `db.ts` iterates from the live `user_version`, so an edit to an applied entry never
  // runs. THIS ENTRY WAS SLOT 20 WHEN IT WAS WRITTEN, measured against origin/main (19 entries) at the wave-3 task that
  // wrote it. The child reclamation wave 10 collector switch (#384) merged first and took `user_version 19 -> 20`, so this
  // one moved up a slot rather than sharing an index, as entries 18 and 19 did before it. It moved up once more on its
  // landing merge, because the asks release reason (#511) had taken `user_version 20 -> 21`. A move is safe only because
  // this entry has never shipped: no release and no box carries it at an earlier index, so no database applied it there,
  // and a move changes its index and this comment, never its SQL. Whichever branch holding the same slot merges second
  // moves up the same way, and the tests find this entry by its DDL, so a renumber edits only the version pins that name
  // the slot. RE-MEASURE immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE delegation_sessions (
    sessionId            TEXT NOT NULL,
    parentIncarnation    TEXT NOT NULL,
    explicitIntentAt     INTEGER,
    effective            INTEGER NOT NULL CHECK (effective IN (0, 1)),
    effectiveBasisJson   TEXT NOT NULL,
    claudeSessionIdsJson TEXT NOT NULL,
    firstObservedAt      INTEGER NOT NULL,
    lastObservedAt       INTEGER NOT NULL,
    PRIMARY KEY (sessionId, parentIncarnation),
    CHECK (lastObservedAt >= firstObservedAt)
  );
  CREATE INDEX delegation_sessions_by_effective
    ON delegation_sessions(effective, lastObservedAt);

  CREATE TABLE delegation_attempts (
    attemptId         TEXT NOT NULL PRIMARY KEY,
    parentId          TEXT NOT NULL,
    parentIncarnation TEXT NOT NULL,
    project           TEXT NOT NULL,
    adminRecord       TEXT NOT NULL,
    canonicalPath     TEXT,
    attemptedAt       INTEGER NOT NULL,
    rung              INTEGER CHECK (rung IS NULL OR rung BETWEEN 1 AND 4),
    verdict           TEXT NOT NULL CHECK (verdict IN ('linked', 'unresolved', 'conflicting', 'unmeasured')),
    evidenceJournalIdsJson TEXT NOT NULL,
    detail            TEXT,
    CHECK (verdict != 'linked' OR canonicalPath IS NOT NULL),
    FOREIGN KEY (parentId, parentIncarnation)
      REFERENCES delegation_sessions(sessionId, parentIncarnation)
  );
  CREATE INDEX delegation_attempts_by_parent
    ON delegation_attempts(parentId, parentIncarnation, attemptedAt);
  CREATE INDEX delegation_attempts_by_path
    ON delegation_attempts(project, adminRecord, attemptedAt);

  CREATE TABLE delegation_activities (
    activityId         TEXT NOT NULL PRIMARY KEY,
    parentId           TEXT NOT NULL,
    parentIncarnation  TEXT NOT NULL,
    sourceKind         TEXT NOT NULL CHECK (sourceKind IN ('agent', 'workflow', 'bash-worktree')),
    upstreamId         TEXT NOT NULL,
    identityJournalId  TEXT NOT NULL CHECK (length(identityJournalId) = 64),
    displayName        TEXT,
    executionState     TEXT NOT NULL CHECK (executionState IN ('active', 'ended', 'unknown')),
    openedAt           INTEGER NOT NULL,
    endedAt            INTEGER,
    lastEventAt        INTEGER NOT NULL,
    UNIQUE (parentId, parentIncarnation, sourceKind, upstreamId),
    FOREIGN KEY (parentId, parentIncarnation)
      REFERENCES delegation_sessions(sessionId, parentIncarnation),
    CHECK (endedAt IS NULL OR endedAt >= openedAt),
    CHECK (lastEventAt >= openedAt)
  );
  CREATE INDEX delegation_activities_by_parent
    ON delegation_activities(parentId, parentIncarnation, executionState);

  CREATE TABLE delegation_leases (
    leaseId                 TEXT NOT NULL PRIMARY KEY,
    generation              INTEGER NOT NULL CHECK (generation >= 0),
    creatingJournalSequence INTEGER NOT NULL UNIQUE CHECK (creatingJournalSequence > 0),
    currentJournalSequence  INTEGER NOT NULL CHECK (currentJournalSequence >= creatingJournalSequence),
    activityId              TEXT NOT NULL REFERENCES delegation_activities(activityId),
    parentId                TEXT NOT NULL,
    parentIncarnation       TEXT NOT NULL,
    project                 TEXT NOT NULL,
    adminRecord             TEXT NOT NULL,
    canonicalPath           TEXT NOT NULL,
    creationBase            TEXT,
    sourceKind              TEXT NOT NULL CHECK (sourceKind IN ('agent', 'workflow', 'raw', 'attached')),
    parentageState          TEXT NOT NULL CHECK (parentageState IN ('linked', 'unresolved', 'conflicting', 'unmeasured')),
    workspaceState          TEXT NOT NULL CHECK (workspaceState IN ('none', 'provisioning', 'present', 'absent', 'unmeasured')),
    disposition             TEXT NOT NULL CHECK (disposition IN ('ephemeral', 'adopted', 'retained', 'promoted')),
    cleanupState            TEXT NOT NULL CHECK (cleanupState IN ('not-due', 'pending', 'running', 'refused', 'reclaimed', 'unmeasured')),
    cleanupPopulation       TEXT NOT NULL CHECK (cleanupPopulation = 'ephemeral-lease'),
    firstObservedAt         INTEGER NOT NULL,
    lastObservedAt          INTEGER NOT NULL,
    terminalEvidenceAt      INTEGER,
    adoptedAt               INTEGER,
    retainedAt              INTEGER,
    promotedAt              INTEGER,
    cleanupDueAt            INTEGER,
    cleanupStartedAt        INTEGER,
    cleanupFinishedAt       INTEGER,
    cleanupEvidenceJson     TEXT,
    carrierGenerationSeen   INTEGER CHECK (carrierGenerationSeen IS NULL OR carrierGenerationSeen >= 1),
    releasedAt              INTEGER,
    FOREIGN KEY (parentId, parentIncarnation)
      REFERENCES delegation_sessions(sessionId, parentIncarnation),
    CHECK (lastObservedAt >= firstObservedAt),
    CHECK (terminalEvidenceAt IS NULL OR terminalEvidenceAt >= firstObservedAt),
    CHECK (adoptedAt IS NULL OR adoptedAt >= firstObservedAt),
    CHECK (retainedAt IS NULL OR retainedAt >= firstObservedAt),
    CHECK (promotedAt IS NULL OR promotedAt >= firstObservedAt),
    CHECK (cleanupDueAt IS NULL OR cleanupDueAt >= firstObservedAt),
    CHECK (cleanupStartedAt IS NULL OR cleanupStartedAt >= firstObservedAt),
    CHECK (cleanupFinishedAt IS NULL OR cleanupFinishedAt >= firstObservedAt),
    CHECK (cleanupFinishedAt IS NULL OR cleanupStartedAt IS NOT NULL),
    CHECK (releasedAt IS NULL OR releasedAt >= firstObservedAt)
  );
  CREATE UNIQUE INDEX delegation_leases_identity_null_base
    ON delegation_leases(project, adminRecord, canonicalPath)
    WHERE creationBase IS NULL AND releasedAt IS NULL;
  CREATE UNIQUE INDEX delegation_leases_identity_with_base
    ON delegation_leases(project, adminRecord, creationBase, canonicalPath)
    WHERE creationBase IS NOT NULL AND releasedAt IS NULL;
  CREATE UNIQUE INDEX delegation_leases_one_active_path
    ON delegation_leases(canonicalPath)
    WHERE releasedAt IS NULL;
  CREATE INDEX delegation_leases_by_parent
    ON delegation_leases(parentId, parentIncarnation, releasedAt);
  CREATE INDEX delegation_leases_by_activity
    ON delegation_leases(activityId);
  CREATE INDEX delegation_leases_by_cleanup
    ON delegation_leases(cleanupPopulation, cleanupState, cleanupDueAt);

  CREATE TABLE delegation_lineage (
    lineageId          TEXT NOT NULL PRIMARY KEY,
    parentId           TEXT NOT NULL,
    parentIncarnation  TEXT NOT NULL,
    activityId         TEXT REFERENCES delegation_activities(activityId),
    leaseId            TEXT REFERENCES delegation_leases(leaseId),
    runId              INTEGER REFERENCES runs(id),
    openedAt           INTEGER NOT NULL,
    closedAt           INTEGER,
    closeReason        TEXT,
    FOREIGN KEY (parentId, parentIncarnation)
      REFERENCES delegation_sessions(sessionId, parentIncarnation),
    CHECK (((activityId IS NOT NULL) + (leaseId IS NOT NULL) + (runId IS NOT NULL)) = 1),
    CHECK ((closedAt IS NULL) = (closeReason IS NULL)),
    CHECK (closedAt IS NULL OR closedAt >= openedAt)
  );
  CREATE INDEX delegation_lineage_by_parent
    ON delegation_lineage(parentId, parentIncarnation, closedAt);
  CREATE INDEX delegation_lineage_by_activity
    ON delegation_lineage(activityId, closedAt);
  CREATE INDEX delegation_lineage_by_lease
    ON delegation_lineage(leaseId, closedAt);
  CREATE INDEX delegation_lineage_by_run
    ON delegation_lineage(runId, closedAt);

  CREATE TABLE delegation_events (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    eventId            TEXT NOT NULL UNIQUE,
    journalSequence    INTEGER NOT NULL UNIQUE CHECK (journalSequence > 0),
    journalDigest      TEXT NOT NULL CHECK (length(journalDigest) = 64),
    acceptedAt         INTEGER NOT NULL,
    sessionId          TEXT NOT NULL,
    parentIncarnation  TEXT NOT NULL,
    claudeSessionId    TEXT NOT NULL,
    eventKind          TEXT NOT NULL CHECK (eventKind IN ('SessionStart', 'PreToolUse', 'PostToolUse', 'SubagentStart', 'SubagentStop', 'UserPromptSubmit', 'SessionEnd')),
    observedAt         INTEGER NOT NULL,
    payloadJson        TEXT NOT NULL,
    FOREIGN KEY (sessionId, parentIncarnation)
      REFERENCES delegation_sessions(sessionId, parentIncarnation)
  );
  CREATE INDEX delegation_events_by_parent
    ON delegation_events(sessionId, parentIncarnation, journalSequence);
  CREATE INDEX delegation_events_by_observed
    ON delegation_events(observedAt);
  `,
  // ── 23: user_version 22 -> 23 ─────────────────────────────────────────────
  // D-5298 (coordinator-first routing spec 2026-10-17 §6.4, plan Task 11b): a run OPENED by a claimant that sent no
  // `claimedByUuid` while the fleet did not yet carry Task 11a's `ccrc-api` (`fleetCarriesRunsAttribution` false) is
  // accepted, and this column is its journal: 1 for such an open, 0 for every other row, including every row that
  // existed before this entry (they predate the question, and 0 is "not recorded unattributed", never "proven
  // attributed"). Task M reports the count, which should fall to zero after the fleet's rollout; once the fleet
  // carries the client the same open is `409 attribution-required` and writes no row at all.
  //
  // ONE ADDITIVE COLUMN with a constant default, and nothing else: an older build opening a file at `user_version 23`
  // takes rule 3 (it warns, reads as-is and migrates nothing) and its inserts, which never name the column, store 0.
  // Every earlier entry is frozen. RE-MEASURE the slot immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN unattributed INTEGER NOT NULL DEFAULT 0;
  `,
  // ── 24: user_version 23 -> 24 ─────────────────────────────────────────────
  // D-5298 (coordinator-first routing spec 2026-10-17 §6.3 server half, plan Task 16): the `approvals` table, one row
  // per permission-prompt request a dispatched child's hook sent, and the journal of every ruling made in the
  // operator's name. `digest` is sha256 over the request's canonical array (the UNREDACTED input, held only for the
  // request); `inputRedacted` is the only stored text, `redactCommand`ed and capped, and is cleared after
  // `APPROVAL_INPUT_RETENTION_DAYS` while the row is kept. `askAt` is the mint time and `notifyAt` the window's end
  // (`approvalWindowMs`, D-5441). `state` is an `ApprovalState`, read through `isApprovalState`, never a cast;
  // `releaseReason` an `ApprovalReleaseReason`, set only on a row minted `released`. `ruling` is the signed record as
  // the hook fetches it (`{record, sig}` JSON). `toolUseId` and `corrected` are the journal's later joins (the
  // PostToolUse that followed, not built yet, D-5491; Task 17's correction mail), NULL and 0 until then.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 24` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE approvals (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    childId       TEXT    NOT NULL,
    parentId      TEXT    NOT NULL,     -- the held-for claimant, or 'operator' for a row held for nobody
    runId         INTEGER,              -- the run the child's mark names
    digest        TEXT    NOT NULL CHECK (length(digest) = 64),
    nonce         TEXT    NOT NULL CHECK (length(nonce) = 32),
    agentId       TEXT    NOT NULL,     -- '' on the main thread
    tool          TEXT    NOT NULL,
    inputRedacted TEXT,                 -- NULL once pruned
    truncated     INTEGER NOT NULL DEFAULT 0,
    class         TEXT    NOT NULL,
    state         TEXT    NOT NULL,
    releaseReason TEXT,
    askAt         INTEGER NOT NULL,
    notifyAt      INTEGER NOT NULL,
    ruledAt       INTEGER,
    verdict       TEXT,
    reason        TEXT,
    ruling        TEXT,
    answeredBy    TEXT,
    toolUseId     TEXT,
    corrected     INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX approvals_by_child ON approvals(childId, state);
  CREATE INDEX approvals_by_parent ON approvals(parentId, state);
  CREATE INDEX approvals_by_state ON approvals(state, notifyAt);
  `,
  // ── 25: user_version 24 -> 25 ─────────────────────────────────────────────
  // D-5300 (coordinator-first routing spec 2026-10-17 §10, plan Task 17): the daily digest's idempotence and its
  // correction mark. `digests` holds one row per UTC day the digest beat ran for (`day` is `YYYY-MM-DD`), inserted
  // BEFORE the push, so a restart at the digest hour finds the row and sends no second push; `count` is the decisions
  // it listed (0: the day had none and no push went). `asks.corrected` is the asks' half of the mark the approvals
  // table already carries (`approvals.corrected`, migration 24): 1 once the operator sent a correction on the row,
  // which spec §11 counts as a wrong ruling.
  //
  // A NEW TABLE AND ONE ADDITIVE COLUMN with a constant default, and nothing else: an older build opening a file at
  // `user_version 25` takes rule 3 (it warns, reads as-is and migrates nothing), never names the table, and its asks
  // inserts, which never name the column, store 0. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE digests (
    day    TEXT    PRIMARY KEY CHECK (length(day) = 10),
    sentAt INTEGER NOT NULL,
    count  INTEGER NOT NULL
  );
  ALTER TABLE asks ADD COLUMN corrected INTEGER NOT NULL DEFAULT 0;
  `,
  // ── 26: user_version 25 -> 26 ─────────────────────────────────────────────
  // D-5516 (accounts-connect spec 2026-10-18 §3.6, plan Task A7): `account_events`, the session-only audit of every
  // account act. Its ONE writer is `AccountAudit.write` (`server/src/accounts/audit.ts`), which refuses any value
  // outside the closed vocabularies and grammars before the INSERT, so no column can carry a secret, a code, a URL, a
  // key hint, a key hash or an email. `at` is epoch ms; `actor` is `<device label> <8 hex of idHash>`, never an IP.
  // `laneId` is NULL only for the laneless acts (`step-up-locked`, `management-remove`, `ceiling-lower`); `provider`
  // is NULL when the act names none (D-5620); `method`, `code` and `keyName` (a minted key's fixed NAME, D-5555) are NULL when the act has
  // none; `fleetIdentity` is the node-id the act ran against, NULL when it was not known. Rows older than 365 days are
  // swept (`AccountAudit.sweep`), which the index on `at` serves. v1 ships no reader (spec §3.6).
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 26` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE account_events (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    at            INTEGER NOT NULL,
    actor         TEXT    NOT NULL,
    act           TEXT    NOT NULL,
    laneId        TEXT,
    provider      TEXT,
    method        TEXT,
    outcome       TEXT    NOT NULL CHECK (outcome IN ('ok', 'refused', 'failed', 'unknown')),
    code          TEXT,
    keyName       TEXT,
    fleetIdentity TEXT
  );
  CREATE INDEX account_events_by_at ON account_events(at);
  `,
  // ── 27: user_version 26 -> 27 ─────────────────────────────────────────────
  // D-5838 (durability #752, #754): the PARKED delivery state. A never-delivered row whose recipient
  // is alive but whose input box will not take the nudge (`enter-ignored` at once, any other send refusal at
  // `MAIL_MAX_ATTEMPTS`) is no longer rejected: it stays `queued` — so every outstanding-state reader keeps
  // counting it — and these columns say it is parked. `parkedAt` is when the park began (NULL: not parked);
  // `parkReason` the `sendPrompt` refusal that parked it; `parkBox` the input box's text when it last parked,
  // which the sweep's probe compares against to wake the row on a change; `parkEscalatedAt` when the one
  // operator push went (NULL: not yet). `markDelivered` clears all four.
  //
  // FOUR NULLABLE COLUMNS AND NOTHING ELSE: an older build opening a file at `user_version 27` takes rule 3 (it
  // warns, reads as-is and migrates nothing), never names them, and retries a parked row as the ordinary
  // `queued` row it still is. Every earlier entry is frozen. RE-MEASURE the slot immediately before the PR and
  // before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE mail_deliveries ADD COLUMN parkedAt INTEGER;
  ALTER TABLE mail_deliveries ADD COLUMN parkReason TEXT;
  ALTER TABLE mail_deliveries ADD COLUMN parkBox TEXT;
  ALTER TABLE mail_deliveries ADD COLUMN parkEscalatedAt INTEGER;
  `,
  // ── 28: user_version 27 -> 28 ─────────────────────────────────────────────
  // D-5513 (accounts-connect spec 2026-10-18 §3.3, plan Task A10): `secret_fingerprints`, the exact-bytes half of the
  // egress mask. One row per lane secret: `fp` is `HMAC-SHA256(box token, "ccrc-secret-fp-v1\0" ‖ secret)` in
  // lowercase hex over the secret with its trailing `=` stripped, and `len` that stripped secret's byte length (D-5996:
  // only a run of a held length is hashed), computed ON THE BOX by the account verbs (which hold both); `gen` names the box-token
  // generation it was keyed with (D-5975), so a rotation can keep matching the previous generation's rows until the
  // re-keyed ones land. `at` is epoch ms. The server never holds a lane secret, and this table is never served: its
  // ONE reader and writer is `SecretMasker` (`server/src/accounts/mask.ts`); A12's `reloadRoster` fills it through it.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 28` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE secret_fingerprints (
    laneId TEXT    NOT NULL,
    fp     TEXT    NOT NULL CHECK (length(fp) = 64),
    gen    TEXT    NOT NULL,
    len    INTEGER NOT NULL CHECK (len BETWEEN 20 AND 8192),
    at     INTEGER NOT NULL,
    PRIMARY KEY (laneId, gen, fp)
  );
  `,
  // ── 29: user_version 28 -> 29 ─────────────────────────────────────────────
  // D-5860 (consolidation W1a plan, Task C1f; ARCH-55 #790): `feed_events.dedupe_key`, the label a notice that must
  // happen once carries (which compaction a nudge is about; which PR removal a dequeue is about). Its ONE writer is
  // `CoordStore.recordFeedEvent` and its one reader `CoordStore.hasNotice`; the key is stored as its SHA-256 hex,
  // never through the body's redactor (departure `dedupe-key-unmasked`: a masked key collides exactly as a masked body
  // does). NULL is a row written before this migration, or a notice with no once-only rule; `hasNotice` matches such a
  // row by its body (departure `dedupe-key-legacy-text`). The index serves `hasNotice`'s three-column read.
  //
  // ONE NULLABLE COLUMN (no NOT NULL, no CHECK, no default) AND ONE INDEX, nothing else: an older build opening a file at
  // `user_version 29` takes rule 3 (it warns, reads as-is and migrates nothing), never names the column, and its
  // inserts store NULL. Every earlier entry is frozen. RE-MEASURE the slot immediately before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE feed_events ADD COLUMN dedupe_key TEXT;
  CREATE INDEX feed_events_by_dedupe ON feed_events(kind, sessionId, dedupe_key);
  `,
  // ── 30: user_version 29 -> 30 ─────────────────────────────────────────────
  // D-6795 (build-spend controls plan 2026-10-24): `review_cap`, one row per WORK run whose review rounds reached
  // the cap. `askedAt` is when the operator's ask was raised (null while the row records only a lift made ahead of
  // the cap), `liftedAt` when the operator lifted the cap for that run (null while it stands). Its ONE writer is
  // `CoordStore` (`raiseReviewCapAsk`, `liftReviewCap`), and the row is what makes the ask once-only: the insert that
  // creates it is the raise.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 30` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE review_cap (
    workRunId INTEGER NOT NULL PRIMARY KEY REFERENCES runs(id),
    askedAt   INTEGER,
    liftedAt  INTEGER
  );
  `,
  // ── 31: user_version 30 -> 31 ─────────────────────────────────────────────
  // D-5922 (coordinator-durability tail spec 2026-10-20 §4.3, plan Task DT2; #760): `drift_findings`, the reconciler's
  // standing state: one row per thing found out of step, keyed by the subject so the same drift is the same row on
  // every pass. `kind` is a DriftKind (read back through `isDriftKind`, never cast), `subject` the JSON of the ids it
  // names, `detail` one redacted line. `factAt` is the fact's own time where it has one; `firstSeenAt`/`lastSeenAt`
  // bracket the passes that found it; `clearedAt` is set ONLY by a later pass that measured the fact gone. `pushedAt`
  // and `pushedVia` are the once-only authority for the operator push (`item`: its own push, `summary`: folded into the
  // first-pass summary); `shadowAt` is the same once-only for the unarmed lane's record of what it would have pushed.
  // Its writers are `CoordStore.recordDriftPass`, `markDriftPushed` and `markDriftShadowed`, nothing else.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 31` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot immediately
  // before the PR and before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE drift_findings (
    key         TEXT    PRIMARY KEY,
    kind        TEXT    NOT NULL,
    subject     TEXT    NOT NULL,
    detail      TEXT    NOT NULL,
    factAt      INTEGER,
    runId       INTEGER,
    sessionId   TEXT,
    firstSeenAt INTEGER NOT NULL,
    lastSeenAt  INTEGER NOT NULL,
    clearedAt   INTEGER,
    pushedAt    INTEGER,
    pushedVia   TEXT CHECK (pushedVia IN ('item', 'summary')),
    shadowAt    INTEGER
  );
  CREATE INDEX drift_findings_pushed ON drift_findings(pushedAt);
  CREATE INDEX drift_findings_open ON drift_findings(clearedAt, kind);
  `,
  // ── 32: user_version 31 -> 32 ─────────────────────────────────────────────
  // D-6861 (disk retention): `shadow_journal`, the durable record of what an UNARMED disk
  // lane (`expire-child`, `stale-archive`, `nested-rescue`) would have done, so a lane can be reviewed before it is armed
  // after the 2000-row feed archive has rolled over. `key` is the once-only key (lane, subject, path, epoch), so a verdict
  // asked again after a restart is the same row; `at` is the first write; `bytes`/`inodes` are NULL where the lane does
  // not measure them. Its one writer is `CoordStore.recordShadowVerdict`, which also prunes by age and by row count.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 32` takes rule 3 (it warns, reads as-is
  // and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR and
  // before merge (the count above).
  `
  CREATE TABLE shadow_journal (
    key     TEXT    PRIMARY KEY,
    lane    TEXT    NOT NULL,
    subject TEXT    NOT NULL,
    path    TEXT,
    rung    TEXT    NOT NULL,
    bytes   INTEGER,
    inodes  INTEGER,
    detail  TEXT    NOT NULL,
    at      INTEGER NOT NULL
  );
  CREATE INDEX shadow_journal_at ON shadow_journal(at);
  `,
  // ── 33: user_version 32 -> 33 ─────────────────────────────────────────────
  // D-7319 (operator ruling 2026-10-29): the Settings switch of the act that abandons a dispatch that never came back
  // (`coord/abandonDeadDispatch.ts`). ONE ROW, `CHECK (id = 1)`, the `stall_settings` idiom. Its one writer is
  // `CoordStore.setDispatchAbandon`, called only by `POST /api/coord/dispatch-abandon`; its reader is
  // `CoordStore.dispatchAbandonSetting`, and only an exact `on` arms the act (`isDispatchAbandonChoice`, never a cast).
  // `choice` carries NO CHECK, `collect_lane_settings.choice`'s reason: a token a newer build writes must not stop an
  // older build opening the file; this build reads it as `unknown`, which arms nothing.
  //
  // THE SEED IS THE RULING: `on`, updatedAt 0. A lost row arms nothing (the store answers `absent`) and nothing inserts
  // one but the POST.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 33` takes rule 3 (it warns, reads as-is
  // and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR and
  // before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE dispatch_abandon_settings (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    choice    TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  INSERT INTO dispatch_abandon_settings (id, choice, updatedAt) VALUES (1, 'on', 0);
  `,
  // ── 34: user_version 33 -> 34 ─────────────────────────────────────────────
  // D-7453 (the automatic coordinator roll, the operator's rulings of 2026-10-29): `roll_settings`, the Settings ›
  // Automation row "Roll idle sessions". ONE ROW, `CHECK (id = 1)`, the `stall_settings` idiom. `targets` is a
  // `ClaudeRollTargets` (`coordinators` or `off`), read back through `isClaudeRollTargets`, never cast, so NO CHECK: a
  // word a newer build writes reads as unknown here, which rolls nothing (`rollTargetsOf`). Its one writer is
  // `CoordStore.setRollTargets`, called only by `POST /api/coord/roll-idle`; its one reader `CoordStore.rollSettings`.
  //
  // THE SEED IS THE OPERATOR'S RULE: `coordinators`, the row ON. A lost row reads as the same default.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 34` takes rule 3 (it warns, reads as-is
  // and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR and
  // before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE roll_settings (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    targets   TEXT    NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  INSERT INTO roll_settings (id, targets, updatedAt) VALUES (1, 'coordinators', 0);
  `,
  // ── 35: user_version 34 -> 35 ─────────────────────────────────────────────
  // Landing order wave 5e (D-7611, D-7613, D-7614): the landing line's two tables, each complete. `landing_entries`
  // holds one row per (project, pr): the PR a coordinator pinned at `merging`, at the head it verified. Its ONE writer
  // is `CoordStore.advanceLanding`, which writes `pinnedSha` and `ejections` in the same transaction as the run's
  // advance, from the same head as the run's `merging-at:` detail. `landing_projects` holds a project's two flags.
  // `state` and `ejectionKind` carry NO CHECK, `collect_lane_settings.choice`'s reason: a word a newer build writes
  // must not stop an older build opening the file; this build reads it as `unknown` (`landingEntryOfRow`), which is
  // never in the line. `afterIds` (entry ids, a JSON array), `fixesMain`, `setBy` on a run-less entry, `mainRedHold`
  // and `operatorPaused` hold their defaults until 5f, 5i and 5j. There is NO repo column (D-7612).
  //
  // NO SEED ROW: an absent `landing_projects` row reads both flags clear (`CoordStore.landingProject`).
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 35` takes rule 3 (it warns, reads as-is
  // and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR and
  // before merge (it must print 34 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE landing_entries (
    id            INTEGER PRIMARY KEY,
    project       TEXT    NOT NULL,
    pr            INTEGER NOT NULL,
    pinnedSha     TEXT    NOT NULL,
    handoffCommit TEXT    NOT NULL,
    runId         INTEGER REFERENCES runs(id),
    state         TEXT    NOT NULL,
    baseSha       TEXT,
    ejectionKind  TEXT,
    ejections     INTEGER NOT NULL DEFAULT 0,
    afterIds      TEXT    NOT NULL DEFAULT '[]',
    fixesMain     INTEGER NOT NULL DEFAULT 0,
    setBy         TEXT    NOT NULL,
    detail        TEXT,
    pinnedAt      INTEGER NOT NULL,
    UNIQUE (project, pr)
  );
  CREATE INDEX landing_entries_run ON landing_entries(runId);
  CREATE TABLE landing_projects (
    project        TEXT    NOT NULL PRIMARY KEY,
    operatorPaused INTEGER NOT NULL DEFAULT 0,
    mainRedHold    INTEGER NOT NULL DEFAULT 0
  );
  `,
  // ── 36: user_version 35 -> 36 ─────────────────────────────────────────────
  // D-7671 (Linear central key, #1444, spec §7): `linear_events`, the journal of every Linear write a session sends
  // through the server and of every Settings act on a workspace key. Its ONE writer is `LinearJournal`
  // (`server/src/linear/journal.ts`), which checks every value against its grammar before the INSERT: `op`,
  // `outcome` and `code` are closed words, the ids are SAFE_RE or UUIDs, `teamKey`, `target` and `result` are a
  // team key, an issue identifier or a UUID, and `fields` holds only names from the operation's closed list. So no
  // column can carry a title, a body, a name, the key, its tail or its digest. `at` is epoch ms, set when the row is
  // inserted `pending`; the outcome replaces `pending` when the route answers, and a row left `pending` reads as
  // "outcome unknown". `sessionId`/`sessionUuid` are NULL on a key act and `actor` is NULL on a session write.
  // `result` is indexed for the read side's `viaFleet` (spec §5.4). Rows older than 365 days are swept
  // (`LinearJournal.sweep`, on `index.ts`'s daily beat beside the account audit's). v1 ships no reader (spec §16 Q3).
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 36` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR
  // and before merge (it must print 35 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE linear_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    at          INTEGER NOT NULL,
    sessionId   TEXT,
    sessionUuid TEXT,
    actor       TEXT,
    workspaceId TEXT,
    teamKey     TEXT,
    op          TEXT    NOT NULL,
    target      TEXT,
    result      TEXT,
    fields      TEXT,
    outcome     TEXT    NOT NULL CHECK (outcome IN ('pending', 'ok', 'refused', 'denied', 'failed', 'unknown')),
    code        TEXT,
    masked      INTEGER,
    decisionId  TEXT
  );
  CREATE INDEX linear_events_by_result ON linear_events(result);
  `,
  // ── 37: user_version 36 -> 37 ─────────────────────────────────────────────
  // Programme ledgers (plan PL2, spec 2026-10-31 §3-§4): the operator's items, the history of each, the spec
  // modifications, and the spec pin on the programme row. Everything is keyed on the programme's SLUG (spec §3.4), not
  // on a run, so a programme with no open run still has its items (shown as ended, dismissable) and they are live again
  // exactly as they were if a run opens under the same slug.
  //
  // `operator_items`: one row per item. Its ONE writer is `CoordStore` (`raiseItem` inserts; `moveItem` is the only
  // writer of `state`, `tickedAt`, `closedAt`, `answer` and the return `note`, and it decides only through
  // `nextItemState` in `shared/ledgers.ts`; `setBlocking` is the only other writer, of `neededBy`). Its readers are
  // `itemById`, `itemsFor` and the routes and frames built on them. `how` and `options` are JSON `string[]` text
  // (`options` NULL = the kind takes none); `soonLabel` is NULL unless the item was raised `soon`; `secretSlot` is the
  // slot NAME for a `secret` item and never a value (spec §5); `answer` is the operator's answer and never a secret;
  // `note` is the coordinator's latest sent-back note; `tickedAt` and `closedAt` are NULL until those moves happen.
  // `state`, `kind`, `neededBy` carry no SQL CHECK: the vocabulary is `shared/ledgers.ts`'s, and a SQL list would be a
  // second copy of it.
  //
  // `operator_item_events`: append-only, one row per move, written in the SAME transaction as the move. `act` is an
  // `ItemAct` or `raise`, `block`, `unblock`; `actor` is `operator` or `coordinator`; `note` is the move's note (a
  // `block` row keeps the needed-by it replaced, which is what `unblock` restores). Its one writer is `CoordStore`;
  // its reader is `itemHistory`.
  //
  // `programme_modifications`: the dated "Changed since approval" list. Its one writer is `CoordStore`
  // (`addModification` inserts, `markModificationsMerged` sets `mergedAt` once); its reader is `goalsFor`. `mergedAt`
  // NULL = the spec PR has not merged ("spec update pending"); `itemId` and `pr` are NULL when the change came from no
  // item or has no PR yet.
  //
  // `programs.specPath`, `programs.inShort`, `programs.inShortAt`: the spec pin. NULL until the coordinator pins a spec
  // (`setSpecPin` is the one writer, `goalsFor` the reader); a programme that already existed reads NULL, which is
  // "no pin", and nothing is guessed into them.
  //
  // NEW TABLES, ONE INDEX AND THREE NULLABLE COLUMNS, NOTHING ELSE: an older build opening a file at `user_version 37`
  // takes rule 3 (it warns, reads as-is and migrates nothing) and never names them. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 36 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE operator_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    program    TEXT    NOT NULL,
    runId      INTEGER,
    raisedBy   TEXT    NOT NULL,
    kind       TEXT    NOT NULL,
    title      TEXT    NOT NULL,
    why        TEXT    NOT NULL,
    how        TEXT    NOT NULL,
    options    TEXT,
    neededBy   TEXT    NOT NULL,
    soonLabel  TEXT,
    secretSlot TEXT,
    state      TEXT    NOT NULL,
    answer     TEXT,
    note       TEXT,
    raisedAt   INTEGER NOT NULL,
    tickedAt   INTEGER,
    closedAt   INTEGER
  );
  CREATE INDEX operator_items_by_program ON operator_items(program, state);
  CREATE TABLE operator_item_events (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    itemId INTEGER NOT NULL,
    at     INTEGER NOT NULL,
    act    TEXT    NOT NULL,
    actor  TEXT    NOT NULL,
    note   TEXT
  );
  CREATE TABLE programme_modifications (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    program  TEXT    NOT NULL,
    at       INTEGER NOT NULL,
    text     TEXT    NOT NULL,
    ruling   TEXT,
    itemId   INTEGER,
    pr       INTEGER,
    mergedAt INTEGER
  );
  ALTER TABLE programs ADD COLUMN specPath TEXT;
  ALTER TABLE programs ADD COLUMN inShort TEXT;
  ALTER TABLE programs ADD COLUMN inShortAt INTEGER;
  `,
  // ── 38: user_version 37 -> 38 ─────────────────────────────────────────────
  // A decide item's recommendation (plan PL9, spec 2026-10-31 §3.2, D24): `operator_items.recommended` is the
  // 0-based index into `options` of the option the raiser recommends, and `operator_items.recommendedWhy` says why it beats
  // each alternative. Their ONE writer is `raiseItem` (`ledgersStore.ts`), from a body `parseRaise` has checked: both set on
  // a `decide` item, both NULL on every other kind. Their readers are `itemById` and `itemsFor`, and the console reads them
  // through `recommendationOf` (`shared/ledgers.ts`) alone. An item raised before this entry reads NULL for both, which is
  // "no recommendation", drawn as before; nothing is guessed into them.
  //
  // TWO NULLABLE COLUMNS, NOTHING ELSE: an older build opening a file at `user_version 38` takes rule 3 (it warns, reads
  // as-is and migrates nothing), and its `SELECT` names columns, never `*`, so it never reads them. Every earlier entry is
  // frozen. Shared with landing-order 5f by agreement: whichever lands second moves its own entry after the other's.
  `
  ALTER TABLE operator_items ADD COLUMN recommended INTEGER;
  ALTER TABLE operator_items ADD COLUMN recommendedWhy TEXT;
  `,
  // ── 39: user_version 38 -> 39 ─────────────────────────────────────────────
  // Landing order wave 5f: the landing line's authority overlay, its journal cursor, a DB-only association witness and
  // the quarantine marker. Nothing here is seeded from `landing_entries`: those ordering columns stay the fallback only.
  //
  // `landing_subjects`: one row per identity the landing journal (`landing.log`) ever named. Its ONE writer is the
  // private apply family of `CoordStore` (live write and replay alike); its readers are `readLanding` and the recovery
  // fold (`landingRecoveryOf`). `bindingKind`/`observedRunId` are the LATEST historical observation of the subject's
  // run association, with `observedSeq` the journal sequence that made it; `observedRunId` has no FK to `runs` and is
  // never joined to a current run. `creationSeq`/`creationClaim` are the original entry record, both NULL for a subject
  // only ever named as a target. ID and (project, pr) are each unique.
  //
  // `landing_authority`: the decided order of one subject (`afterIds` a JSON array of entry ids, `fixesMain` 0/1, the
  // setter and the record sequence). Same writer and readers. Individual edge identity and uniqueness are policy
  // (`parseLandingJournal`, `decideLandingMutation`), not a SQL graph walker.
  //
  // `landing_journal_cursor`: one row, `appliedSeq` the last journal sequence applied. Seeded `(1, 0)`, the only seed.
  //
  // `landing_projection_witness`: DB-only evidence of the last VERIFIED pin of a projection (`advanceLanding` is its
  // only writer, atomically with the pin). `observedSeq` 0 means no subject observation yet. It is not journal authority
  // and never current association authority; it is empty at migration and replay never mints it. It cascades with its
  // projection; no FK to `runs`.
  //
  // `landing_entries.quarantineKind`: NULL for an ordinary projection, `stale-episode-head` (with `state` `unknown`) for
  // a deliberately quarantined stale pin. Only `advanceLanding` writes or clears it. No existing row is quarantined.
  //
  // NEW TABLES AND ONE NULLABLE COLUMN, NOTHING ELSE: an older build opening a file at `user_version 39` takes rule 3
  // (it warns, reads as-is and migrates nothing) and never names them. Every earlier entry is frozen. RE-MEASURE the
  // slot before the PR and before merge (it must print 38 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE landing_subjects (
    id            INTEGER PRIMARY KEY CHECK (typeof(id) = 'integer' AND id BETWEEN 1 AND 9007199254740991),
    project       TEXT    NOT NULL CHECK (typeof(project) = 'text' AND project = trim(project, ' ' || char(9) || char(10) || char(13)) AND length(project) > 0),
    pr            INTEGER NOT NULL CHECK (typeof(pr) = 'integer' AND pr BETWEEN 1 AND 9007199254740991),
    bindingKind   TEXT    NOT NULL CHECK (bindingKind IN ('run', 'no-run')),
    observedRunId INTEGER CHECK (observedRunId IS NULL OR (typeof(observedRunId) = 'integer' AND observedRunId BETWEEN 1 AND 9007199254740991)),
    observedSeq   INTEGER NOT NULL CHECK (typeof(observedSeq) = 'integer' AND observedSeq BETWEEN 1 AND 9007199254740991),
    creationSeq   INTEGER CHECK (creationSeq IS NULL OR (typeof(creationSeq) = 'integer' AND creationSeq BETWEEN 1 AND 9007199254740991)),
    creationClaim TEXT,
    UNIQUE (project, pr),
    CHECK ((bindingKind = 'run') = (observedRunId IS NOT NULL)),
    CHECK ((creationSeq IS NULL) = (creationClaim IS NULL)),
    CHECK (creationSeq IS NULL OR creationSeq <= observedSeq),
    CHECK (creationClaim IS NULL OR (CASE WHEN json_valid(creationClaim) THEN (json_type(creationClaim) IS 'object'
      AND json_type(creationClaim, '$.at') IS 'integer'
      AND json_extract(creationClaim, '$.at') BETWEEN 0 AND 9007199254740991
      AND json_type(creationClaim, '$.setBy') IS 'text'
      AND json_extract(creationClaim, '$.setBy') = trim(json_extract(creationClaim, '$.setBy'), ' ' || char(9) || char(10) || char(13))
      AND length(json_extract(creationClaim, '$.setBy')) > 0
      AND json_type(creationClaim, '$.pinnedSha') IS 'text'
      AND length(json_extract(creationClaim, '$.pinnedSha')) = 40
      AND json_extract(creationClaim, '$.pinnedSha') NOT GLOB '*[^0-9a-f]*'
      AND json_type(creationClaim, '$.handoffCommit') IS 'text'
      AND length(json_extract(creationClaim, '$.handoffCommit')) = 40
      AND json_extract(creationClaim, '$.handoffCommit') NOT GLOB '*[^0-9a-f]*') ELSE 0 END))
  );
  CREATE TABLE landing_authority (
    subjectId INTEGER PRIMARY KEY REFERENCES landing_subjects(id) CHECK (typeof(subjectId) = 'integer' AND subjectId BETWEEN 1 AND 9007199254740991),
    afterIds  TEXT    NOT NULL CHECK (CASE WHEN json_valid(afterIds) THEN json_type(afterIds) = 'array' ELSE 0 END),
    fixesMain INTEGER NOT NULL CHECK (typeof(fixesMain) = 'integer' AND fixesMain IN (0, 1)),
    setBy     TEXT    NOT NULL CHECK (typeof(setBy) = 'text' AND setBy = trim(setBy, ' ' || char(9) || char(10) || char(13)) AND length(setBy) > 0),
    seq       INTEGER NOT NULL CHECK (typeof(seq) = 'integer' AND seq BETWEEN 1 AND 9007199254740991)
  );
  CREATE TABLE landing_journal_cursor (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    appliedSeq INTEGER NOT NULL CHECK (typeof(appliedSeq) = 'integer' AND appliedSeq BETWEEN 0 AND 9007199254740991)
  );
  CREATE TABLE landing_projection_witness (
    entryId       INTEGER PRIMARY KEY REFERENCES landing_entries(id) ON DELETE CASCADE CHECK (typeof(entryId) = 'integer' AND entryId BETWEEN 1 AND 9007199254740991),
    project       TEXT    NOT NULL CHECK (typeof(project) = 'text' AND project = trim(project, ' ' || char(9) || char(10) || char(13)) AND length(project) > 0),
    pr            INTEGER NOT NULL CHECK (typeof(pr) = 'integer' AND pr BETWEEN 1 AND 9007199254740991),
    observedSeq   INTEGER NOT NULL CHECK (typeof(observedSeq) = 'integer' AND observedSeq BETWEEN 0 AND 9007199254740991),
    runId         INTEGER NOT NULL CHECK (typeof(runId) = 'integer' AND runId BETWEEN 1 AND 9007199254740991),
    pinnedSha     TEXT    NOT NULL CHECK (typeof(pinnedSha) = 'text' AND length(pinnedSha) = 40 AND pinnedSha NOT GLOB '*[^0-9a-f]*'),
    handoffCommit TEXT    NOT NULL CHECK (typeof(handoffCommit) = 'text' AND length(handoffCommit) = 40 AND handoffCommit NOT GLOB '*[^0-9a-f]*')
  );
  ALTER TABLE landing_entries ADD COLUMN quarantineKind TEXT DEFAULT NULL
    CHECK (quarantineKind IS NULL OR (quarantineKind = 'stale-episode-head' AND state = 'unknown'));
  INSERT INTO landing_journal_cursor (id, appliedSeq) VALUES (1, 0);
  `,
  // ── 40: user_version 39 -> 40 ─────────────────────────────────────────────
  // A revived park's heir names its parent (D-5914, D-7901; spec 2026-10-20 §3.2, #125). `revivedFrom` is the id of
  // the `rejected` delivery a later delivery of the same mail was queued to replace, once that parked row's recipient
  // read live again. Its ONE writer is `CoordStore.queueDelivery`, called with a parent only by
  // `reviveParkedDeliveries`; it is written at INSERT and never updated. Its readers are `HAS_HEIR_SQL` in `store.ts`,
  // the one fragment both `ABANDONED_PARK_SQL` (a parent with an heir is not abandoned) and the revive's own select (no
  // heir yet) read. NULL is "this row revives nothing", which every row before this entry is. The partial index serves
  // that `EXISTS` lookup and holds only heirs.
  //
  // ONE NULLABLE COLUMN AND ONE PARTIAL INDEX, NOTHING ELSE: an older build opening a file at `user_version 40` takes
  // rule 3 (it warns, reads as-is and migrates nothing), never names the column, and inserts with it NULL. It then
  // counts a revived parent beside its heir again, which is #125's old reading and nothing worse. Every earlier entry
  // is frozen. RE-MEASURE the slot before the PR and before merge (it must print 39 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE mail_deliveries ADD COLUMN revivedFrom INTEGER;
  CREATE INDEX mail_deliveries_by_revived ON mail_deliveries(revivedFrom) WHERE revivedFrom IS NOT NULL;
  `,
  // ── 41: user_version 40 -> 41 ─────────────────────────────────────────────
  // A run had a child (D-8068, the ruling of 2026-11-06 on D-7214): the fact the runs board used to gather in a browser
  // set. 1 means this run held a child workspace. Its writers are `CoordStore.markHadChild`, which dispatch's fresh-spawn
  // arm calls before it asks ccd for `--child <run>`, and `bindSession`, which passes it to a later wave bound to that
  // session. `hydrateRun` reads it, with `sessionId`, into `RunSummary.hadChild`.
  //
  // ROWS STORED BEFORE THIS ENTRY ARE BACKFILLED, NOT READ AS "NO CHILD". A row that closed before the deploy can have its
  // child reclaimed after it, and that row needs the re-read as much as a new one does. The evidence is the one the
  // fresh-spawn arm leaves: a bound row with a `dispatchStartedAt` and no `child-omitted:` event (the journal of a spawn
  // sent without `--child`), then every row bound to a session such a row names. The wrong answers it can give are of
  // one kind: a row older than child marks reads 1, or a recycled name's later row does. Either costs one spare archive
  // read per reclaim end, and neither can drop a re-read. Only that arm sends `--child`, and a later wave binds the
  // session it names, so the one marked child it can miss is a run whose first attempt journalled the omission and whose
  // retry reached a box that had gained the flag: that row stays 0 and is re-read on the chip triggers alone. After this
  // entry the live writers add a second wrong 1 of the same price: `markHadChild` is sticky, so a failed attempt keeps its
  // mark with no session, a later bind to a session that is no child reads true, and later waves inherit it.
  //
  // ONE ADDITIVE COLUMN with a constant default, and one backfill: an older build opening a file at `user_version 41`
  // takes rule 3 (it warns, reads as-is and migrates nothing), never names the column, and inserts 0. A row a rolled-back
  // build dispatches therefore keeps 0 after the roll forward: the board re-reads it on the chip triggers alone, which
  // is the old board's reading after a reload, and nothing worse. Every earlier entry is frozen. RE-MEASURE the slot
  // before the PR and before merge (it must print 40 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN hadChild INTEGER NOT NULL DEFAULT 0;
  UPDATE runs SET hadChild = 1
    WHERE sessionId IS NOT NULL AND dispatchStartedAt IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM run_events e WHERE e.runId = runs.id AND e.detail LIKE 'child-omitted:%');
  UPDATE runs SET hadChild = 1
    WHERE hadChild = 0 AND sessionId IN (SELECT m.sessionId FROM runs m WHERE m.hadChild = 1);
  `,
  // ── 42: user_version 41 -> 42 ─────────────────────────────────────────────
  // A dispatch's landing intents (landing order wave 5g, D-8080 to D-8086; spec 2026-09-23 §5.5): the pull requests or
  // deviations a run said, at dispatch, it will land. One row per (run, key): `key` is `#<pr>` or `D-<n>` (the grammar
  // is `shared/landingIntents.ts`'s, not this table's), `project` the run's project, `takenAt` the run's `dispatchedAt`.
  // `setBy` is NULL with ONE meaning: the run had no claimant when it dispatched. Its ONE writer is
  // `CoordStore.dispatchRun`, inside the dispatch's own transaction and after the transition is allowed; its ONE reader
  // is `CoordStore.heldLandingIntents`. A hold ends when its run is terminal, and nothing writes that end: the read
  // excludes terminal runs, so no row is ever updated or deleted.
  //
  // ONE NEW TABLE AND ONE INDEX, NOTHING ELSE: an older build opening a file at `user_version 42` takes rule 3 (it
  // warns, reads as-is and migrates nothing) and never names the table, so it neither writes nor honours an intent.
  // Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge (it must print 41 before this
  // entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE landing_intents (
    runId   INTEGER NOT NULL REFERENCES runs(id),
    project TEXT    NOT NULL,
    key     TEXT    NOT NULL,
    setBy   TEXT,
    takenAt INTEGER NOT NULL,
    PRIMARY KEY (runId, key)
  );
  CREATE INDEX landing_intents_by_key ON landing_intents(project, key);
  `,
  // ── 43: user_version 42 -> 43 ─────────────────────────────────────────────
  // A run keeps the title it was opened with (D-8071; spec 2026-11-04 §11.1, F6, A8). `runs.title` is that title. Its ONE
  // writer is `CoordStore.openRun`, at INSERT. NULL is "this run has no title of its own", which every run before this
  // entry is, bar the one below. `programs.title` stops being the last open's title: both `ON CONFLICT(slug)` arms
  // leave it alone, so it is written once, when the programme row is created.
  //
  // THE COPY: each programme's current title goes to its NEWEST run (the highest id), then `programs.title` becomes the
  // slug as words, the spelling `programmeNameFromSlug` (`shared/api.ts`) gives. Earlier runs keep NULL and read the
  // programme's name. The restore statement `run-titles.test.ts` pins sets each `programs.title` from its newest titled
  // run, and Rollback names it.
  //
  // ONE NULLABLE COLUMN AND ONE REWRITE OF `programs.title`: an older build opening a file at `user_version 43` takes
  // rule 3 (it warns, reads as-is and migrates nothing), never names the column, and still writes `programs.title` on
  // each open, which is its old reading. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before
  // merge (it must print 42 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN title TEXT;
  UPDATE runs SET title = (SELECT p.title FROM programs p WHERE p.slug = runs.program)
    WHERE id IN (SELECT MAX(id) FROM runs GROUP BY program);
  UPDATE programs SET title = upper(substr(replace(slug, '-', ' '), 1, 1)) || substr(replace(slug, '-', ' '), 2)
    WHERE slug IN (SELECT program FROM runs);
  `,
  // ── 44: user_version 43 -> 44 ─────────────────────────────────────────────
  // Who closed a run, and why (D-8071; spec 2026-11-04 §9.3, §11.2, A17, A30). `runs.closedBy` is one of the three words
  // `run_events.causedBy` carries for a close ('coordinator', 'operator', 'sweep'), and `runs.closeDetail` is that row's
  // `detail`. Their ONE writer is `CoordStore.advanceInner`, in the statement that writes `closedAt`, so they cannot
  // differ from the terminal `run_events` row it writes beside them. A `causedBy` outside the three words (a session id)
  // stores no `closedBy`, and the run reads as it did before.
  //
  // THE FILL: each terminal run takes both columns from its newest terminal `run_events` row. A run with no such row, and
  // a row whose `causedBy` is not one of the three words, stays NULL.
  //
  // TWO NULLABLE COLUMNS, NOTHING ELSE: an older build opening a file at `user_version 44` takes rule 3 (it warns, reads
  // as-is and migrates nothing), never names the columns, and its closes store NULL, which reads "as today". Every earlier
  // entry is frozen. RE-MEASURE the slot before the PR and before merge (it must print 43 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN closedBy TEXT;
  ALTER TABLE runs ADD COLUMN closeDetail TEXT;
  UPDATE runs SET
    closedBy = (SELECT e.causedBy FROM run_events e WHERE e.runId = runs.id AND e.toState IN ${TERMINAL_STATES_SQL}
                  AND e.causedBy IN ('coordinator', 'operator', 'sweep') ORDER BY e.id DESC LIMIT 1),
    closeDetail = (SELECT e.detail FROM run_events e WHERE e.runId = runs.id AND e.toState IN ${TERMINAL_STATES_SQL}
                  AND e.causedBy IN ('coordinator', 'operator', 'sweep') ORDER BY e.id DESC LIMIT 1)
    WHERE state IN ${TERMINAL_STATES_SQL};
  `,
  // ── 45: user_version 44 -> 45 ─────────────────────────────────────────────
  // The stuck verdict's own clock for a person with no other stored time (D-8071; spec 2026-11-04 §7, A63, n3):
  // `gone_since (personId, firstGoneAt, lastGoneAt)`, one row per coordinator or worker the verdict's pass last read GONE.
  // Epoch ms, the server's clock. The pass is the table's one writer, through `CoordStore.setGoneSince` and
  // `deleteGoneSince`, and it follows `deadAnchorNext`'s rule: the first pass writes `firstGoneAt`, a later one moves
  // `lastGoneAt` alone, and a gap over `DEAD_COORDINATOR_GAP_MS` starts afresh. It exists so a restart that empties the
  // in-memory reader moves no age, and so a paused dead-coordinator lane (which writes no `dead_claimants` row) leaves
  // no run without its owner-gone verdict.
  //
  // A NEW TABLE AND NOTHING ELSE, migration 18's shape and for its reason: an older build opening a file at
  // `user_version 45` takes rule 3 (it warns, reads as-is and migrates nothing), never names this table, and boots.
  // Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge (it must print 44 before this
  // entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE gone_since (personId TEXT NOT NULL PRIMARY KEY, firstGoneAt INTEGER NOT NULL, lastGoneAt INTEGER NOT NULL);
  `,
  // ── 46: user_version 45 -> 46 ─────────────────────────────────────────────
  // The close-order list's index (D-8071; spec 2026-11-04 §11.4, A30): `GET /api/runs/find` pages terminal runs by
  // `closedAt` descending, then id, and a partial index on `closedAt` for runs that have one lets that order walk the
  // index instead of sorting the archive. The query repeats the index's predicate (`closedAt IS NOT NULL`) so the
  // planner may use it.
  //
  // AN INDEX AND NOTHING ELSE: an older build opening a file at `user_version 46` takes rule 3 (it warns, reads as-is and
  // migrates nothing), never names the index, and boots. Every earlier entry is frozen. RE-MEASURE the slot before the PR
  // and before merge (it must print 45 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE INDEX runs_by_closed_at ON runs(closedAt DESC, id DESC) WHERE closedAt IS NOT NULL;
  `,
  // ── 47: user_version 46 -> 47 ─────────────────────────────────────────────
  // Telling the coordinator (D-8073; spec 2026-11-04 §11.7, the ruled plan's W1): `run_close_untold` holds one row per run
  // an operator or the sweep closed, written by the close's own transaction (`CoordStore.closeRun`) and deleted in the
  // transaction that queues the one notice (`untoldPass`), so a crash between the two still yields exactly one notice. A
  // claimant that does not read alive keeps its rows until an heir takes the programme. `mail_deliveries.wake` is null or
  // `never`: the mail sweep's hibernated gate holds a `never` delivery without asking `ccd ensure`.
  //
  // A NEW TABLE AND A NULLABLE COLUMN, nothing on an existing table that an older build would trip on: it opens a file at
  // `user_version 47` by rule 3 (it warns, reads as-is and migrates nothing). Every earlier entry is frozen. RE-MEASURE the
  // slot before the PR and before merge (it must print 46 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE run_close_untold (
    runId    INTEGER NOT NULL PRIMARY KEY,
    program  TEXT NOT NULL,
    wave     INTEGER NOT NULL,
    waveOf   INTEGER,
    claimant TEXT NOT NULL,
    cause    TEXT NOT NULL,
    detail   TEXT,
    at       INTEGER NOT NULL
  );
  ALTER TABLE mail_deliveries ADD COLUMN wake TEXT;
  `,
  // ── 48: user_version 47 -> 48 ─────────────────────────────────────────────
  // The coordinator lifts the review-round cap (D-8125): `review_cap.granted` is the extra rounds the run's coordinator
  // has allowed (NULL reads as 0; each lift adds `REVIEW_ROUND_CAP`, so the cap in force is 3 + granted); `askHandledAt` is
  // when a coordinator lift last closed the open ask (a re-raise at the next cap clears it); `review_cap_lifts` is the
  // append-only journal, one row per coordinator lift (who, when, why, the rounds then and the cap before and after). The
  // writers are `reviewCapStore.ts`'s `liftReviewCapByCoordinator` and `raiseReviewCapAsk`, both through `CoordStore`; the
  // operator's lift (`liftReviewCap`) still writes `liftedAt` alone and still removes the cap.
  //
  // TWO NULLABLE COLUMNS AND A NEW TABLE, nothing an older build trips on: it opens a file at `user_version 48` by rule 3
  // (it warns, reads as-is and migrates nothing). A coordinator lift never writes `askedAt` to NULL and never writes
  // `liftedAt`, so that older build reads the run as waiting on a raised ask with no lift, refuses the open at 3, and the
  // operator can lift. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge (it must print 47
  // before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE review_cap ADD COLUMN granted INTEGER;
  ALTER TABLE review_cap ADD COLUMN askHandledAt INTEGER;
  CREATE TABLE review_cap_lifts (
    id          INTEGER PRIMARY KEY,
    workRunId   INTEGER NOT NULL REFERENCES runs(id),
    at          INTEGER NOT NULL,
    byId        TEXT    NOT NULL,
    reason      TEXT    NOT NULL,
    rounds      INTEGER NOT NULL,
    capBefore   INTEGER NOT NULL,
    capAfter    INTEGER NOT NULL,
    closedAskAt INTEGER
  );
  CREATE INDEX review_cap_lifts_by_run ON review_cap_lifts(workRunId, id);
  `,
  // ── 49: user_version 48 -> 49 ─────────────────────────────────────────────
  // An item that asks carries its own control (D-8076; spec 2026-11-04 §10, A18 to A21): `operator_items.action` is the
  // typed action the server wrote for it (JSON: an end-run verb with the run id and its stuck reason, today) and `operator_items.heldUntil`
  // is the time before which `itemsFor` leaves it out, the coordinator-first hold. Their ONE writer is `raiseItem`
  // (`ledgersStore.ts`), from a server caller; `parseRaise` never carries either, so a coordinator cannot attach an action
  // to an ordinary item. Both read NULL for every item raised before this entry.
  //
  // TWO NULLABLE COLUMNS, NOTHING ELSE: an older build opening a file at `user_version 49` takes rule 3 (it warns, reads
  // as-is and migrates nothing), and its `SELECT` names columns, never `*`, so it never reads them. Every earlier entry is
  // frozen. RE-MEASURE the slot before the PR and before merge (it must print 48 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE operator_items ADD COLUMN action TEXT;
  ALTER TABLE operator_items ADD COLUMN heldUntil INTEGER;
  `,
  // ── 50: user_version 49 -> 50 ─────────────────────────────────────────────
  // The run-close lane's three durable facts (D-8077; spec 2026-11-04 §7, §12; the ruled plan's W1, R4, R5):
  //  - `runs.lastDispatchAttemptAt`: the moment `dispatchRun` last answered for the run, whatever it answered, so a refused
  //    dispatch counts as the programme's activity (R4). Written by one store method, outside any `gh` or fleet call.
  //  - `run_close_anchors (laneRow, key, firstAt, lastAt)`: the first and the latest pass of an unbroken series on which a
  //    lane row's condition held for a key (a programme, or a run), `deadAnchorNext`'s rule (R5).
  //  - `run_close_warnings (programme, claimant, warnedAt, deliveryId)`: the one E1 warning a programme has been sent. Any
  //    activity after `warnedAt` deletes the row, so the next close needs a fresh warning delivered 24 h earlier.
  //
  // ONE NULLABLE COLUMN AND TWO NEW TABLES, nothing on an existing table that an older build would trip on: it opens a file
  // at `user_version 50` by rule 3 (it warns, reads as-is and migrates nothing). Every earlier entry is frozen. RE-MEASURE
  // the slot before the PR and before merge (it must print 49 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN lastDispatchAttemptAt INTEGER;
  CREATE TABLE run_close_anchors (
    laneRow TEXT NOT NULL,
    key     TEXT NOT NULL,
    firstAt INTEGER NOT NULL,
    lastAt  INTEGER NOT NULL,
    PRIMARY KEY (laneRow, key)
  );
  CREATE TABLE run_close_warnings (
    programme  TEXT NOT NULL PRIMARY KEY,
    claimant   TEXT NOT NULL,
    warnedAt   INTEGER NOT NULL,
    deliveryId INTEGER NOT NULL
  );
  `,
  // ── 51: user_version 50 -> 51 ─────────────────────────────────────────────
  // Arming the run-close lanes from the UI (D-8077; spec 2026-11-04 §12.3, A15; the runs rebuild, Task 26):
  //  - `run_close_settings`: ONE ROW, `CHECK (id = 1)`, the `dispatch_abandon_settings` idiom, one column per lane group. Only an
  //    exact `on` arms and only an exact `off` stops; any other token reads as shadow (`runCloseChoiceOf`). THE SEED IS THE RULING:
  //    shadow for both, updatedAt 0. Its one writer is `CoordStore.setRunCloseChoice`, called only by `POST /api/coord/run-close`.
  //  - `run_close_refusals (groupName, runId, why, at)`: a close a group's arm refused, one row per (group, run, reason) with the
  //    latest time, so the Advanced row can say how many it met in 7 days.
  //
  // TWO NEW TABLES AND NOTHING ELSE: an older build opening a file at `user_version 51` takes rule 3 (it warns, reads as-is and
  // migrates nothing) and never names them. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge
  // (it must print 50 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE run_close_settings (
    id              INTEGER PRIMARY KEY CHECK (id = 1),
    neverStarted    TEXT NOT NULL,
    claimantCrashed TEXT NOT NULL,
    updatedAt       INTEGER NOT NULL
  );
  INSERT INTO run_close_settings (id, neverStarted, claimantCrashed, updatedAt) VALUES (1, 'shadow', 'shadow', 0);
  CREATE TABLE run_close_refusals (
    groupName TEXT NOT NULL,
    runId     INTEGER NOT NULL,
    why       TEXT NOT NULL,
    at        INTEGER NOT NULL,
    PRIMARY KEY (groupName, runId, why)
  );
  `,
  // ── 52: user_version 51 -> 52 ─────────────────────────────────────────────
  // The linking standard (D-8147): `project_linking` holds, per project, the operator's Linear team key and visibility
  // override (`teamKey`, `override`, with who and when) and the last reading of the repository's GitHub visibility (`visibility`,
  // the repository `slug`, whether the pull request `template` file is present, a `failReason` when the reading failed and
  // when it was taken). The writers are `linkingStore.ts`'s `setLinking` (the operator) and `recordReading` (the PR sweep),
  // both through `CoordStore`; which rule applies is `linking/policy.ts`'s `linkingMode` and is never stored.
  //
  // A NEW TABLE, nothing an older build trips on: it opens a file at `user_version 52` by rule 3 (it warns, reads as-is
  // and migrates nothing) and never touches a table it does not know. Every earlier entry is frozen. RE-MEASURE the slot
  // before the PR and before merge (it must print 51 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE project_linking (
    project     TEXT NOT NULL PRIMARY KEY,
    teamKey     TEXT,
    override    TEXT CHECK (override IN ('private','public')),
    setBy       TEXT, setAt INTEGER,
    visibility  TEXT CHECK (visibility IN ('public','private','internal')),
    slug        TEXT, template TEXT CHECK (template IN ('present','absent')),
    failReason  TEXT, measuredAt INTEGER
  );
  `,
  // ── 53: user_version 52 -> 53 ─────────────────────────────────────────────
  // The stored definition of done (D-8126; spec 2026-11-09 §8.1, the autonomy default's wave A2): `programs.doneWhen`, a
  // JSON array of 1 to 12 strings (`doneWhenOf`, `shared/ledgers.ts`), or NULL for a programme that has none. Its writers
  // are `setSpecPin` (a pin that carries a list; one without keeps the stored list) and `setDoneWhen` (a modification
  // that carries one) in `ledgersStore.ts`, and nothing else; its reader is `goalsFor`, which reads a value that does not
  // parse as `doneWhenOf` accepts as NULL (absence permits; never a throw).
  //
  // ONE NULLABLE COLUMN, NOTHING ELSE: an older build opening a file at `user_version 53` takes rule 3 (it warns, reads
  // as-is and migrates nothing), never names the column, and boots. Every earlier entry is frozen. RE-MEASURE the slot
  // before the PR and before merge (it must print 52 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE programs ADD COLUMN doneWhen TEXT;   -- JSON array of strings, or NULL; written by setSpecPin and setDoneWhen only
  `,
  // ── 54: user_version 53 -> 54 ─────────────────────────────────────────────
  // The claimant-gone group of the run-close lane (D-8078; spec 2026-11-04 §12; the runs rebuild, Task 28): rows E3, E3s and E5
  // arm together under their own choice, so no row is armed by another group's choice or marker (R8). One nullable-by-default
  // column on `run_close_settings`, seeded `shadow` (the ruling: shadow arms nothing). An older build opening a file at
  // `user_version 54` takes rule 3 (it warns, reads as-is and migrates nothing); its `SELECT`s name their own columns and never
  // name this one. RE-MEASURE the slot before the PR and before merge (it must print 53 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE run_close_settings ADD COLUMN claimantGone TEXT NOT NULL DEFAULT 'shadow';
  `,
  // ── 55: user_version 54 -> 55 ─────────────────────────────────────────────
  // The coordinator call record (D-8126; spec 2026-11-09 §8.2, the autonomy default's wave A3): `coordinator_calls`, one row
  // per decision a coordinator took in the operator's name. `class` is `routine` (the run record), `big` (the operator's
  // Seen door) or `block` (a thread waiting on a condition, `wakeOn`, lapsing at `expiresAt`). Its writers are all in
  // `coordCallsStore.ts`: `insertCall` is the only INSERT, `markCallSeen` the only writer of `seenAt`, `overturnCallTx` the
  // only writer of `overturnedAt` and `overturnNote` (inside `correctWithMail`'s transaction), `markBlockWoken` the only
  // writer of `wokenAt`. `build` is the server's build stamp at the insert.
  //
  // A NEW TABLE AND ITS INDEXES, NOTHING ELSE: an older build opening a file at `user_version 55` takes rule 3 (it warns,
  // reads as-is and migrates nothing), never names the table, and boots. Every earlier entry is frozen. RE-MEASURE the slot
  // before the PR and before merge (it must print 54 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE coordinator_calls (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    program      TEXT    NOT NULL,
    runId        INTEGER REFERENCES runs(id),
    madeBy       TEXT    NOT NULL,
    class        TEXT    NOT NULL,
    question     TEXT,
    options      TEXT,
    chosen       TEXT    NOT NULL,
    why          TEXT    NOT NULL,
    reversible   INTEGER NOT NULL,
    wakeOn       TEXT,
    expiresAt    INTEGER,
    at           INTEGER NOT NULL,
    seenAt       INTEGER,
    overturnedAt INTEGER,
    overturnNote TEXT,
    wokenAt      INTEGER,
    build        TEXT
  );
  CREATE INDEX coordinator_calls_by_program ON coordinator_calls(program, class, at);
  CREATE INDEX coordinator_calls_by_run ON coordinator_calls(runId);
  CREATE INDEX coordinator_calls_live_blocks ON coordinator_calls(madeBy, class, wokenAt, expiresAt);
  `,
  // ── 56: user_version 55 -> 56 ─────────────────────────────────────────────
  // D-8274 (worktree economy spec 2026-10-28 R-6): `lane_arm_settings`, Settings › Automation › Shadow lanes. ONE ROW PER
  // LANE, keyed by its `LaneArmLane` name, seeded `shadow` at updatedAt 0 (the seed is what "never written" means to the
  // marker import). `choice` carries NO CHECK, `collect_lane_settings.choice`'s reason: a token a newer build writes reads
  // here as `unknown`, which arms nothing. Its writers are all in `CoordStore`: `setLaneArm`, called by
  // `POST /api/coord/lane-arm`, by the replay quiz's Live door and by the start lane's arm under the consent
  // (`CoordStore.armLaneUnderConsent`), writes `choice` and `updatedAt`; `importLaneArmMarker`, called only by the watcher's
  // one-time import, writes `importedAt` and `imported` (and `choice` once, for a never-written row whose marker stood).
  // Its readers go through `CoordStore.laneArmSetting`. A later lane joins with a migration that inserts its seed row.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 56` takes rule 3 (it warns, reads as-is
  // and migrates nothing), never names the table, and boots. Every earlier entry is frozen. RE-MEASURE the slot before the
  // PR and before merge (it must print 55 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE lane_arm_settings (
    lane       TEXT PRIMARY KEY,
    choice     TEXT NOT NULL,
    updatedAt  INTEGER NOT NULL,
    importedAt INTEGER,
    imported   TEXT
  );
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('roster-card', 'shadow', 0);
  `,
  // ── 57: user_version 56 -> 57 ─────────────────────────────────────────────
  // D-8166 (test box connect spec §2.10, plan TC12): `testbox_events`, the session-only ledger of every act the test box
  // card runs. Its ONE writer is `TestboxAudit.write` (`server/src/testboxAudit.ts`), which refuses any act, outcome or code
  // outside the closed vocabularies (`shared/testbox-admin.ts`, `shared/refusal.ts`), a fingerprint off the host key form
  // and a fleet identity off the node-id grammar before the INSERT, so no column can carry an address, a path, a secret or
  // free text. `at` is epoch ms; `actor` is `<device label> <8 hex of idHash>`, never an IP (`accounts/audit.ts#actorOf`);
  // `actId` is a long act's 32-hex id and UNIQUE, so the lane that writes the act's end row (plan TC13) cannot write it twice
  // across a restart; `code`, `fingerprint` and `fleetIdentity` are NULL when the row has none. Rows older than 365 days are
  // swept (`TestboxAudit.sweep`), which the index on `at` serves.
  //
  // A NEW TABLE AND NOTHING ELSE: an older build opening a file at `user_version 57` takes rule 3 (it warns, reads as-is
  // and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before
  // merge (it must print 56 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE testbox_events (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    at            INTEGER NOT NULL,
    actor         TEXT    NOT NULL,
    act           TEXT    NOT NULL,
    actId         TEXT    UNIQUE,
    outcome       TEXT    NOT NULL CHECK (outcome IN ('ok', 'refused', 'failed', 'unknown')),
    code          TEXT,
    fingerprint   TEXT,
    fleetIdentity TEXT
  );
  CREATE INDEX testbox_events_by_at ON testbox_events(at);
  `,
  // ── 58: user_version 57 -> 58 ─────────────────────────────────────────────
  // The case lane's table (Overlord spec §10.5, W1a): `practice_cases`, one row per case a trigger signature has earned
  // (`shared/practice-triggers.ts#signatureText`). `state` is `open` and nothing else in W1a (a later review moves it);
  // `mode` is the lane's mode word (`shadow`: recorded, no review offered); `cause` is a `CaseCause`; `programmes` and
  // `evidence` are JSON arrays (programme slugs, run_events ids), ascending. Its one writer is `openPracticeCase` in
  // `practiceCasesStore.ts`, a compare-and-set on the signature's newest `openedAt`.
  //
  // A NEW TABLE AND AN INDEX, nothing on an existing table: an older build opening a file at `user_version 58` takes rule 3
  // (it warns, reads as-is and migrates nothing), never names this table, and boots. Every earlier entry is frozen.
  // This build's writer names its columns, so a later build that adds a column to `practice_cases` must make it nullable
  // or give it a DEFAULT, or this build's writer fails after a rollback.
  // RE-MEASURE the slot before the PR and before merge (it must print 57 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE practice_cases (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    signature   TEXT NOT NULL,     -- a trigger signature's text (shared/practice-triggers.ts#signatureText)
    state       TEXT NOT NULL,     -- 'open'; W1a writes nothing else, a later review moves it
    mode        TEXT NOT NULL,     -- 'shadow' in W1a: recorded, no review offered
    cause       TEXT NOT NULL,     -- a CaseCause: 'count' | 'programmes'
    occurrences INTEGER NOT NULL,
    programmes  TEXT NOT NULL,     -- JSON array of programme slugs, ascending
    evidence    TEXT NOT NULL,     -- JSON array of run_events ids, ascending
    windowFrom  INTEGER NOT NULL,
    openedAt    INTEGER NOT NULL
  );
  CREATE INDEX practice_cases_by_signature ON practice_cases(signature, openedAt);
  `,
  // ── 59: user_version 58 -> 59 ─────────────────────────────────────────────
  // The plan model (Linear hierarchy design 2026-11-10 §4.2, D-8181): a programme's epics, checkpoints and tickets
  // (`plan_epics`, `plan_checkpoints`, `plan_tickets`), the one table that binds each of them to a Linear object
  // (`linear_bindings`, never deleted from), the sync's due queue (`plan_sync_due`, keyed by a programme slug or
  // `upkeep:<project>`), `runs.ticketId`, the per-project hierarchy settings on `project_linking`, and the programme's plan
  // columns. `planRequired = 0` marks every programme that existed before this build (it opens runs as today until its team
  // migrates, §4.3); a programme created later takes the default 1. The reserved `linear-sync` row (§7.6) is inserted
  // `paused`, never `active`, so `soleActiveCoordinator()`'s "exactly one active programme" guard is unchanged.
  // `droppedWhy` is a drop's reason; `putBackAt` is set only by the migration's put-back; `failedAt`, `failedWord` and
  // `failedInputs` let the sync return a `failed` binding to `pending`.
  //
  // NEW TABLES AND NULLABLE-OR-DEFAULTED COLUMNS ONLY: an older build opening a file at `user_version 59` takes rule 3 (it
  // warns, reads as-is and migrates nothing); its `SELECT`s name their own columns and never name these, and its
  // `INSERT INTO programs` / `project_linking` / `runs` lists name theirs, so every added column takes its default. So a
  // programme an older build creates on a migrated file (a rollback, then this build again) reads `planRequired` 1, like
  // any programme created after this build: when this build returns, its next `runs open` with no epic is refused
  // `plan-missing`, whose recovery is the coordinator's `plan put` with that programme's home (`references/plan.md`). The
  // plan's own number for this entry was 57; slots 55 to 58 went first (coordinator_calls, lane_arm_settings,
  // testbox_events, practice_cases), so it is 59. RE-MEASURE the slot before the PR and before merge (it must print 58
  // before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE plan_epics (id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT, project TEXT NOT NULL, waves TEXT NOT NULL,
    key TEXT NOT NULL, ordinal INTEGER NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, state TEXT NOT NULL,
    droppedWhy TEXT, putBackAt INTEGER, openedAt INTEGER, doneAt INTEGER, UNIQUE (program, key));
  CREATE UNIQUE INDEX plan_epics_upkeep ON plan_epics(project) WHERE program IS NULL;
  CREATE TABLE plan_checkpoints (id INTEGER PRIMARY KEY AUTOINCREMENT, epicId INTEGER NOT NULL REFERENCES plan_epics(id),
    key TEXT NOT NULL, ordinal INTEGER NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, proves TEXT NOT NULL,
    state TEXT NOT NULL, droppedWhy TEXT, putBackAt INTEGER, metAt INTEGER, evidence TEXT, itemId INTEGER,
    UNIQUE (epicId, key));
  CREATE TABLE plan_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT, project TEXT NOT NULL,
    epicId INTEGER NOT NULL REFERENCES plan_epics(id), checkpointId INTEGER REFERENCES plan_checkpoints(id), key TEXT NOT NULL,
    kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, source TEXT NOT NULL, state TEXT NOT NULL, runId INTEGER,
    droppedWhy TEXT, putBackAt INTEGER, UNIQUE (program, key));
  CREATE UNIQUE INDEX plan_tickets_upkeep ON plan_tickets(epicId, key) WHERE program IS NULL;
  ALTER TABLE runs ADD COLUMN ticketId INTEGER;
  CREATE TABLE linear_bindings (id INTEGER PRIMARY KEY AUTOINCREMENT, localKind TEXT NOT NULL, localId INTEGER NOT NULL,
    workspaceId TEXT NOT NULL, teamKey TEXT, linearId TEXT, identifier TEXT, fingerprint TEXT, syncedAt INTEGER,
    state TEXT NOT NULL, failedAt INTEGER, failedWord TEXT, failedInputs TEXT, driftCount INTEGER NOT NULL DEFAULT 0,
    driftSince INTEGER, heldItemId INTEGER, UNIQUE (localKind, localId, workspaceId));
  CREATE TABLE plan_sync_due (program TEXT PRIMARY KEY, dueAt INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0);
  ALTER TABLE project_linking ADD COLUMN initiatives TEXT NOT NULL DEFAULT 'on';
  ALTER TABLE project_linking ADD COLUMN linearOwner TEXT;
  ALTER TABLE project_linking ADD COLUMN ownsTeam INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE programs ADD COLUMN planBy TEXT;
  ALTER TABLE programs ADD COLUMN planAt INTEGER;
  ALTER TABLE programs ADD COLUMN planRequired INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE programs ADD COLUMN planEnd TEXT;
  ALTER TABLE programs ADD COLUMN planEndWhy TEXT;
  ALTER TABLE programs ADD COLUMN planEndAt INTEGER;
  UPDATE programs SET planRequired = 0;
  INSERT OR IGNORE INTO programs (slug, title, createdAt, state, planRequired) VALUES ('linear-sync', 'Linear sync', 0, 'paused', 0);
  `,
  // ── 60: user_version 59 -> 60 ─────────────────────────────────────────────
  // D-8289 (plan 2026-11-11-new-build-capture, the operator's ruling SH-1): `claude_builds`, the trusted set of Claude Code
  // builds as data. ONE ROW PER BUILD: where it came from (`rig`, the 2026-10-18 rig record seeded here; `fleet`, a build a
  // session ran), its capture (`queued`, `pass`, `fail`, CHECKed: an unknown token is no verdict any reader could trust),
  // whether the capture proved a PermissionRequest's cwd (`cwd`), when it was recorded, the jobs that actually went out
  // (`attempts`), the last try's time sent or not (`lastAttemptAt`, the retry clock), why that try sent nothing (`notSent`,
  // CHECKed: `no-test-box` or `no-runner`, null once a job went out), the verdict's time and the replay output's tail. Its writers are all `CoordStore` methods over
  // `coord/claudeBuildsStore.ts`; its trust reader is `shared/claudeBuildTrust.ts#buildTrustOf` (and later the capture standing beside it). The seed is the four builds
  // `APPROVAL_HOOK_VERSIONS` and `APPROVAL_CWD_TRUSTED` named, so a child on one stays trusted as it was.
  //
  // A NEW TABLE AND ITS SEED, NOTHING ELSE: an older build opening a file at `user_version 60` takes rule 3 (it warns, reads
  // as-is and migrates nothing) and never names it. Every earlier entry is frozen. RE-MEASURE the slot before the PR and
  // before merge (it must print 59 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE claude_builds (
    build         TEXT    PRIMARY KEY,
    source        TEXT    NOT NULL CHECK (source IN ('rig', 'fleet')),
    capture       TEXT    NOT NULL CHECK (capture IN ('queued', 'pass', 'fail')),
    cwd           INTEGER NOT NULL DEFAULT 0,
    seenAt        INTEGER NOT NULL,
    attempts      INTEGER NOT NULL DEFAULT 0,
    lastAttemptAt INTEGER,
    notSent       TEXT    CHECK (notSent IS NULL OR notSent IN ('no-test-box', 'no-runner')),
    verdictAt     INTEGER,
    output        TEXT
  );
  INSERT INTO claude_builds (build, source, capture, cwd, seenAt, verdictAt) VALUES
    ('2.1.296', 'rig', 'pass', 1, 0, 0), ('2.1.300', 'rig', 'pass', 1, 0, 0),
    ('2.1.301', 'rig', 'pass', 1, 0, 0), ('2.1.302', 'rig', 'pass', 1, 0, 0);
  `,
  // ── 61: user_version 60 -> 61 ─────────────────────────────────────────────
  // D-8386 (residue R37 of the centralised-update programme): `nodes.reportedSweep`, the supervisor sweep's record from a
  // node's `update.json` (its `sweep` key, wave 17's D-5314), in the REPORT group beside the five report columns, so
  // `GET /api/updates` can carry it. Its one writer is `upsertNodeMeasurement`, from the inventory's one reader
  // (`reportFrom`). NULL = NOT MEASURED (no key, a key this build cannot read, or no report file), never "nothing down".
  //
  // ONE NULLABLE COLUMN ON AN EXISTING TABLE, nothing else: an older build opening a file at `user_version 61` takes
  // rule 3 (it warns, reads as-is and migrates nothing); its reads and writes name their columns and never this one, so
  // the column stays NULL or stale under it, and this build's next sweep writes it again. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 60 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE nodes ADD COLUMN reportedSweep TEXT;
  `,
  // ── 62: user_version 61 -> 62 ─────────────────────────────────────────────
  // D-8395 (operator ruling 2026-11-12, the claims hard cap): `claims.chainedFrom`, the id of the row a claim continues.
  // A holder measured running that re-takes its paths inside the last `CLAIM_LEASE_MS` before its hard cap ends the old
  // row (`released`, `endedBy 'rechained'`) and inserts a new one with a fresh lease and a fresh hard cap carrying the
  // old id here, so `GET /api/claims?all=1` reads one hold as one chain. Its one writer is `claimAttempt`. NULL = a claim
  // taken afresh, which is every row written before this entry.
  //
  // ONE NULLABLE COLUMN ON AN EXISTING TABLE, nothing else: an older build opening a file at `user_version 62` takes
  // rule 3 (it warns, reads as-is and migrates nothing); its reads and writes name their columns and never this one, so
  // a row it inserts reads as taken afresh. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before
  // merge (it must print 61 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE claims ADD COLUMN chainedFrom INTEGER;
  `,
  // ── 63: user_version 62 -> 63 ─────────────────────────────────────────────
  // D-8399 (the operator's ruling on the test box ledger, amending TC12 of the test box connect plan): `testbox_events.changes`,
  // each setting an `ok` settings act changed with its old and new value, as JSON, and `testbox_staged_changes`, a long
  // `settings-box` act's changes held by its 32-hex act id from the route that started it until the lane writes its end row
  // (which takes them when the act ended ok and drops them either way), so a server restart mid-act loses none. Both are
  // written only by `TestboxAudit` (`server/src/testboxAudit.ts`), which checks every list with `readTestboxLedgerChanges`
  // (`shared/testbox-admin.ts`): a value is one its key's own shape takes, and a secret-bearing setting, a path, an address
  // or a list is a presence word, so no column carries free text, a path or a secret. NULL = the row has none. Staged rows
  // are swept with the ledger (365 days).
  //
  // ONE NULLABLE COLUMN ON AN EXISTING TABLE AND ONE NEW TABLE, nothing else: an older build opening a file at
  // `user_version 63` takes rule 3 (it warns, reads as-is and migrates nothing); its INSERT and SELECT name their columns and
  // never these, so its rows read as having no changes. Every earlier entry is frozen. RE-MEASURE the slot before the PR and
  // before merge (it must print 62 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE testbox_events ADD COLUMN changes TEXT;
  CREATE TABLE testbox_staged_changes (
    actId   TEXT    PRIMARY KEY,
    at      INTEGER NOT NULL,
    changes TEXT    NOT NULL
  );
  `,
  // ── 64: user_version 63 -> 64 ─────────────────────────────────────────────
  // D-8405 (the automatic team link): who set a project's team key and why. `teamSource` is `manual` (the operator typed,
  // chose or cleared it) or `auto` (the automatic pass linked it), NULL for a row no one has decided since this entry;
  // `teamName`, `teamEvidence` (JSON, `isTeamEvidence`) and `teamAt` say which team the pass linked, on what evidence and
  // when (`teamAt` is the operator's time for `manual`); `teamCandidates` (JSON, `isTeamCandidate` each) is the pass's
  // one-tap choices for a project with no key. The writers are `linkingStore.ts`'s `setLinking` (the operator, through
  // `teamSourceAfterWrite`), `linkTeamAuto` (the pass, which never writes over a key or a `manual` source) and
  // `recordTeamCandidates`; a value that does not parse reads as none (absence permits; never a throw).
  //
  // FIVE NULLABLE COLUMNS ON AN EXISTING TABLE, nothing else: an older build opening a file at `user_version 64` takes
  // rule 3 (it warns, reads as-is and migrates nothing); its reads and writes name their columns and never these, so an
  // operator's write there leaves the five as they were (a rollback's residual: a key linked automatically and then
  // changed under the older build still reads `auto` here until the operator saves it again). Every earlier entry is
  // frozen. RE-MEASURE the slot before the PR and before merge (it must print 63 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE project_linking ADD COLUMN teamSource TEXT CHECK (teamSource IN ('manual','auto'));
  ALTER TABLE project_linking ADD COLUMN teamName TEXT;
  ALTER TABLE project_linking ADD COLUMN teamEvidence TEXT;
  ALTER TABLE project_linking ADD COLUMN teamAt INTEGER;
  ALTER TABLE project_linking ADD COLUMN teamCandidates TEXT;
  `,
  // ── 65: user_version 64 -> 65 ─────────────────────────────────────────────
  // #2726 (the invited reply, plan docs/superpowers/plans/2026-11-10-overlord/w1a-invited-replies.md): `mail.answersMail`,
  // the MAIL row id of the mail this row was admitted as the invited reply to. Peer mail (`runId` NULL) of kind `answer`
  // whose `inReplyTo` names a delivery to its sender, of a mail from its recipient, is outside the peer bound
  // (`coord/peerBound.ts`, `peerMailVerdict`), and this column records that admission: the peer counts skip a row that
  // carries it, so an invited reply holds no slot, and `mail_answers_once` makes "one invited reply per mail" a fact of
  // the database as well as of the route. Keyed on the MAIL id, never the delivery id the wire names, because a parked
  // delivery revived by `reviveParkedDeliveries` gets a new delivery id for the same mail and must buy no second reply.
  // Its one writer is `insertMail`, from the mail ingress only. NULL = an ordinary mail, which is every row written
  // before this entry.
  //
  // ONE NULLABLE COLUMN ON AN EXISTING TABLE AND ONE PARTIAL INDEX, nothing else: an older build opening a file at
  // `user_version 65` takes rule 3 (it warns, reads as-is and migrates nothing); its INSERT names its columns and never
  // this one, so a row it writes is an ordinary mail, and its peer counts count invited replies as ordinary mail too:
  // stricter, never looser. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge (it must
  // print 64 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE mail ADD COLUMN answersMail INTEGER REFERENCES mail(id);
  CREATE UNIQUE INDEX mail_answers_once ON mail(answersMail) WHERE answersMail IS NOT NULL;
  `,
  // ── 66: user_version 65 -> 66 ─────────────────────────────────────────────
  // The start report (Overlord spec §3.3.11, H12, W1a): `continuity_starts`, one row per SessionStart the hook reported
  // through `POST /api/sessions/:id/start` (`server/src/continuity/routes.ts`). `reportId` is the hook's own id for the
  // report, so a resend of a spooled report is the same row (`UNIQUE (sessionId, reportId)`); `source` is a word of
  // `START_SOURCES` (`other` for any word outside it); `rowIncarnation` is the registry row's incarnation as the session's
  // environment carries it (`CCRC_SESSION_GENERATION`, a lowercase UUID ccd writes); `model` and `rowIncarnation` are null when the
  // payload or the environment carried none; `reportedAt` is the hook's clock, by which a reader orders a session's starts, and `receivedAt` the server's, which every reader ages from
  // (§11.5). Its one writer is `insertStart` in `server/src/continuity/continuityStore.ts`.
  //
  // A NEW TABLE AND AN INDEX, nothing on an existing table: an older build opening a file at `user_version 66` takes rule 3
  // (it warns, reads as-is and migrates nothing), never names this table, and boots. Every earlier entry is frozen.
  // This build's writer names its columns, so a later build that adds a column to `continuity_starts` must make it
  // nullable or give it a DEFAULT, or this build's writer fails after a rollback.
  // RE-MEASURE the slot before the PR and before merge (it must print 65 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_starts (
    id         INTEGER PRIMARY KEY,
    sessionId  TEXT NOT NULL,
    reportId   TEXT NOT NULL,     -- the hook's own id for this report, so a resend is one row
    uuid       TEXT NOT NULL,     -- the conversation that started
    source     TEXT NOT NULL,     -- startup | resume | clear | compact | fork | other
    model      TEXT,              -- as the payload carries it, or null
    rowIncarnation TEXT,          -- the row's incarnation, CCRC_SESSION_GENERATION (a lowercase UUID), or null
    reportedAt INTEGER NOT NULL,  -- the hook's clock, ms: a session's start order
    receivedAt INTEGER NOT NULL,  -- the server's clock, ms: what every reader ages from
    UNIQUE (sessionId, reportId)
  );
  CREATE INDEX continuity_starts_by_session ON continuity_starts(sessionId, receivedAt);
  `,
  // ── 67: user_version 66 -> 67 ─────────────────────────────────────────────
  // The Overlord face plan, Task 6: the operator's character choice, `face_settings`, one row seeded `(1, 'orb', 0)`
  // (`updatedAt` 0 = never chosen). Its one writer is `CoordStore.setFaceCharacter`, behind `POST /api/face`; its one reader
  // is `CoordStore.faceSettings`, which reads a word `isCharacter` refuses, or a lost row, as the default character.
  // `character` carries NO CHECK, `collect_lane_settings.choice`'s reason: a word a newer build writes must not stop an
  // older build opening the file.
  //
  // ONE NEW TABLE AND ITS SEED, nothing else: an older build opening a file at `user_version 67` takes rule 3 (it warns,
  // reads as-is and migrates nothing) and never names the table. Every earlier entry is frozen. RE-MEASURE the slot before
  // the PR and before merge (it must print 66 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE face_settings (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    character TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  INSERT INTO face_settings (id, character, updatedAt) VALUES (1, 'orb', 0);
  `,
  // ── 68: user_version 67 -> 68 ─────────────────────────────────────────────
  // The generations (Overlord spec §3.3.1 C36, §3.3.11 H12, Table 11.1a, W1a): `continuity_generations`, one row per life
  // of a long-lived identity, minted at each reported start, and `continuity_cursor`, the renewal lane's place in
  // `continuity_starts`. Both have ONE writer, the generations lane, through `server/src/continuity/continuityStore.ts`
  // (every write a compare-and-set on `(identity, term, n)` and both state columns). `state` moves only on a walk begun
  // while `continuity` was live, `shadowState` only on one begun in shadow (`walk` records which; reviews 1896 R1, 1902
  // F1), and each carries its own deadline column, so a shadow walk's deadline never stands on a live row. Every
  // observed-time column is the identity's accumulator (`observed`, carried across mints), and a deadline is wall time.
  // The seed row `continuity` = `shadow` adds the lane to the Shadow lanes card.
  //
  // NEW TABLES, AN INDEX AND ONE SEED ROW, nothing on an existing table: an older build opening a file at `user_version 68`
  // takes rule 3 (it warns, reads as-is and migrates nothing), never names either table, reads the `continuity` lane-arm
  // row as no lane it knows, and boots. Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge
  // (it must print 67 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_generations (
    id          INTEGER PRIMARY KEY,
    identity    TEXT NOT NULL,          -- a coordinator's session id ('overlord' from W1)
    sessionId   TEXT NOT NULL,
    role        TEXT NOT NULL,          -- a FleetRole word
    term        INTEGER NOT NULL,       -- 1 in W1a
    rowIncarnation TEXT,                -- the registry row's incarnation at the start, or null
    n           INTEGER NOT NULL,
    state       TEXT NOT NULL,          -- a GenerationState word; moves only on a live walk
    shadowState TEXT,                   -- the would-be state of a walk begun in shadow, else null
    walk        TEXT,                   -- 'live' | 'shadow': the mode the walk in flight began in; null outside a walk
    walkClass   TEXT,                   -- the walk's TriggerClass, or null
    enteredAt   INTEGER NOT NULL,       -- wall ms the walk's column last changed state
    deadlineAt  INTEGER,                -- wall ms, state's deadline, set once on entry; null outside a timed state
    shadowDeadlineAt INTEGER,           -- wall ms, shadowState's deadline, the same rule
    dueSince    INTEGER,                -- wall ms, shown to the operator; never read for a decision
    dueWhy      TEXT,
    dueClass    TEXT,
    dueSinceObservedMs INTEGER,         -- the accumulator when the trigger became due
    proven      INTEGER NOT NULL DEFAULT 0,
    renudged    INTEGER NOT NULL DEFAULT 0,
    probeRounds INTEGER NOT NULL DEFAULT 0,  -- failed rounds in this probing (0 or 1)
    hostEnded   INTEGER NOT NULL DEFAULT 0,  -- the receipt's first half came in this clearing
    blind       TEXT,                   -- JSON array of the RenewalTrigger words the last pass could not read
    model       TEXT,
    prevModel   TEXT,                   -- the ended generation's model, for a resumed start's class
    lane        TEXT,
    host        TEXT,
    cardHash    TEXT,
    snapshotId  TEXT,
    attempts    INTEGER NOT NULL DEFAULT 0,
    outcome     TEXT,                   -- a GenerationOutcome word, set when ended
    resumed     INTEGER NOT NULL,
    startId     INTEGER NOT NULL UNIQUE REFERENCES continuity_starts(id),
    startReportedAt INTEGER NOT NULL,   -- the start's reportedAt: the hook's clock, the order of a session's starts
    observed    TEXT NOT NULL,          -- JSON Observed, the identity's accumulator
    mintedObservedMs INTEGER NOT NULL,
    softRenewalObservedMs INTEGER,
    holdOffUntilObservedMs INTEGER,     -- absolute, on the accumulator; the gather subtracts mintedObservedMs
    UNIQUE (identity, term, n)
  );
  CREATE UNIQUE INDEX continuity_generations_live ON continuity_generations(identity) WHERE state <> 'ended';
  CREATE TABLE continuity_cursor (lane TEXT PRIMARY KEY, lastStartId INTEGER NOT NULL);
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('continuity', 'shadow', 0);
  `,
  // ── 69: user_version 68 -> 69 ─────────────────────────────────────────────
  // The card door (Overlord spec §3.3.3 C38, §3.3.5, W1a, the card piece): `continuity_snapshots`, the facts each card was
  // rendered from, and `continuity_card_reads`, one row per full read (every page of one card hash served to the session).
  // Both have ONE writer, the card door (`server/src/continuity/routes.ts`), through `continuityStore.ts`. A snapshot's id
  // is the sha256 of its facts with the time of rendering left out, so unchanged facts keep one row; `hash` is the card
  // hash it rendered to when last served and `served` a sequence that orders the serves, so the session's current card is
  // its snapshot with the highest `served` (slug card-current-hash-is-the-last-served). A read carries the conversation's
  // uuid, so the generations lane matches it to the start that minted a generation (slug card-read-by-the-start). A read
  // names its snapshot (a foreign key, no ON DELETE, `foreign_keys` on), so a retention sweep deletes a snapshot's reads
  // before the snapshot, and `continuity_card_reads_by_snapshot` makes each such delete a keyed one (slug
  // card-snapshots-kept; review 2023 F11).
  //
  // NEW TABLES AND INDEXES, nothing on an existing table: an older build opening a file at `user_version 69` takes rule 3
  // (it warns, reads as-is and migrates nothing), never names either table, and boots. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 68 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_snapshots (
    id         TEXT PRIMARY KEY,        -- sha256 of the facts JSON, the time of rendering left out
    sessionId  TEXT NOT NULL,
    at         INTEGER NOT NULL,        -- wall ms it was first rendered
    facts      TEXT NOT NULL,           -- the CardFacts JSON, without \`at\`
    hash       TEXT NOT NULL,           -- the card hash (sha256 of the trimmed text) it rendered to when last served
    served     INTEGER NOT NULL         -- a sequence over every serve: the session's highest is its current card
  );
  CREATE INDEX continuity_snapshots_by_session ON continuity_snapshots(sessionId, served);
  CREATE TABLE continuity_card_reads (
    id         INTEGER PRIMARY KEY,
    sessionId  TEXT NOT NULL,
    uuid       TEXT NOT NULL,           -- the conversation that read it (the door's attributed byUuid)
    snapshotId TEXT NOT NULL REFERENCES continuity_snapshots(id),
    hash       TEXT NOT NULL,
    pages      INTEGER NOT NULL,
    at         INTEGER NOT NULL         -- wall ms the last page was served
  );
  CREATE INDEX continuity_card_reads_by_conversation ON continuity_card_reads(sessionId, uuid, id);
  CREATE INDEX continuity_card_reads_by_snapshot ON continuity_card_reads(snapshotId);
  `,
  // ── 70: user_version 69 -> 70 ─────────────────────────────────────────────
  // The timers (Overlord spec §3.3.12 C61 to C65, Table 3.3.12a, I17; W1a, the timers piece): `continuity_timers`, one row
  // per timer a session set itself. Its moves are `TIMER_TRANSITIONS` (`shared/continuity-timers.ts`), each with ONE
  // writer in `server/src/continuity/continuityStore.ts`: the set (`insertTimer`), the fire (`markTimersFired`, in the
  // transaction that queues its one mail), the cancel (`cancelTimer`, its reason checked against its actor) and the purge
  // of terminal rows past `TIMER_KEEP_MS` (`purgeTimers`). `setterIncarnation` is the setter row's `.generation` at the
  // set (W1's designation term for the Overlord's), so a renewed generation of the same identity gets the mail and a
  // different session under the same id never does. A timer binds a run or a programme, never both (the CHECK).
  //
  // A NEW TABLE and its indexes, nothing on an existing table: an older build opening a file at `user_version 70` takes
  // rule 3 (it warns, reads as-is and migrates nothing), never names the table, and boots. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 69 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_timers (
    id                INTEGER PRIMARY KEY,
    setter            TEXT NOT NULL,          -- a session id, or 'overlord' from W1
    setterIncarnation TEXT NOT NULL,          -- the registry row's .generation; the designation's designatedTerm from W1
    setById           TEXT NOT NULL,          -- the caller as attributed at the set
    setByUuid         TEXT NOT NULL,
    role              TEXT NOT NULL,          -- roleOf at the set, or 'undecided'
    note              TEXT NOT NULL,
    runId             INTEGER,
    programme         TEXT,
    setAt             INTEGER NOT NULL,
    dueAt             INTEGER NOT NULL,
    state             TEXT NOT NULL DEFAULT 'pending',
    firedAt           INTEGER,
    mailId            INTEGER,
    cancelledAt       INTEGER,
    cancelReason      TEXT,
    CHECK (runId IS NULL OR programme IS NULL)
  );
  CREATE INDEX continuity_timers_pending ON continuity_timers(state, dueAt);
  CREATE INDEX continuity_timers_by_setter ON continuity_timers(setter, setAt);
  `,
  // ── 71: user_version 70 -> 71 ─────────────────────────────────────────────
  // Launch profiles PR B (Overlord spec §3.6 H1, §3.3.7 H14, Table 11.1d; W1a): the seed row `launch-profile` = `shadow`
  // adds the launch-profile lane to the Shadow lanes card, and `plain_memory_settings` is the Settings row "Auto memory for
  // plain sessions". ONE ROW, `CHECK (id = 1)`, the `roll_settings` idiom. `choice` is a `PlainAutoMemoryChoice` (`off` or
  // `on`), read back through `isPlainAutoMemoryChoice`, never cast, so NO CHECK: a word a newer build writes reads as
  // unknown here, and the lane writes nothing from it (`plainAutoMemoryOf`). Its one writer is
  // `CoordStore.setPlainAutoMemory`, called only by `POST /api/coord/plain-auto-memory`; its one reader
  // `CoordStore.plainAutoMemorySettings`.
  //
  // THE SEED IS THE SPEC'S DEFAULT (H14): `off` on a fleet host. A lost row reads as the same default. Nothing changes a
  // session from this row while the `launch-profile` row is shadow.
  //
  // A NEW TABLE AND ONE SEED ROW, nothing on an existing table: an older build opening a file at `user_version 71` takes
  // rule 3 (it warns, reads as-is and migrates nothing), never names the table, reads the `launch-profile` lane-arm row as
  // no lane it knows, and boots. Every earlier entry is frozen. It lands after card PR B's entry 69 (#2793) and timers
  // PR A's entry 70 (#2797), which took those slots first; `coord-db.test.ts` holds the order. RE-MEASURE the slot before
  // merge (it must print 70 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE plain_memory_settings (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    choice    TEXT    NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  INSERT INTO plain_memory_settings (id, choice, updatedAt) VALUES (1, 'off', 0);
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('launch-profile', 'shadow', 0);
  `,
  // ── 72: user_version 71 -> 72 ─────────────────────────────────────────────
  // The notes (Overlord spec §3.3.2 C37, W1a, the notes piece): `continuity_notes`, a long-lived session's working notes,
  // and `continuity_handovers`, the handover note a generation writes in `checkpointed`. Both have ONE writer, the note door
  // (`server/src/continuity/routes.ts`), through `continuityStore.ts`, so `continuity_generations` keeps its one writer
  // (slug handover-table). A note is APPEND-ONLY: a revision is a new row naming the note it supersedes (`revises`), a close
  // is a revision with `closes` set, and no statement updates or deletes a note. A note is live while no row revises it and
  // it does not close. `continuity_notes_one_revision` makes a second revision of one note a constraint failure, so two
  // revisions race to one winner (slug revision-by-unique-index); `continuity_notes_by_identity` keys the live read.
  //
  // NEW TABLES AND INDEXES, nothing on an existing table: an older build opening a file at `user_version 72` takes rule 3
  // (it warns, reads as-is and migrates nothing), never names either table, and boots. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 71 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_notes (
    id           INTEGER PRIMARY KEY,
    identity     TEXT NOT NULL,         -- the long-lived identity the note belongs to (a coordinator's session id)
    sessionId    TEXT NOT NULL,         -- the session that wrote it
    generationId INTEGER,               -- the identity's live generation when it was written, or NULL
    keyKind      TEXT NOT NULL,         -- programme | item | run (NoteKey)
    keyRef       TEXT NOT NULL,         -- the programme's slug, or the item's or run's id
    kind         TEXT NOT NULL,         -- thread | caution (NoteKind)
    waitsOn      TEXT NOT NULL,
    next         TEXT NOT NULL,
    revises      INTEGER REFERENCES continuity_notes(id),
    closes       INTEGER NOT NULL DEFAULT 0,
    at           INTEGER NOT NULL       -- wall ms it was written
  );
  CREATE UNIQUE INDEX continuity_notes_one_revision ON continuity_notes(revises) WHERE revises IS NOT NULL;
  CREATE INDEX continuity_notes_by_identity ON continuity_notes(identity, id);
  CREATE TABLE continuity_handovers (
    generationId INTEGER PRIMARY KEY REFERENCES continuity_generations(id),
    note         TEXT NOT NULL,         -- the HandoverNote JSON, its status words dropped
    dropped      INTEGER NOT NULL,      -- how many status words were dropped
    at           INTEGER NOT NULL       -- wall ms it was written
  );
  `,
  // ── 73: user_version 72 -> 73 ─────────────────────────────────────────────
  // The probes (Overlord spec §3.3.5 C41, §3.3.9 C52, W1a, the probes piece, PR B): `continuity_probes`, one row per question
  // of a round. Two writers through `continuityStore.ts`, one per fact: the generations lane opens a round (`openRound`: the
  // questions and what each expects), and the probe door records its answers (`answerRound`: the answer, the grade and
  // whether the session read its card or notes in between, `book`). `roundUnmeasured` is the round's own fact, on each of its
  // rows: the round was short because a read its composition needed had failed, so it is never graded `failed` for that.
  // `continuity_reads` is when a session last read its card or its notes through the continuity doors, one row per door
  // (ONE writer, `stampContinuityRead`, from the card and note GETs): the probe door marks an answer `open` when it follows
  // such a read (slug closed-book-is-unmeasured-in-w1a).
  //
  // NEW TABLES AND AN INDEX, nothing on an existing table: an older build opening a file at `user_version 73` takes rule 3
  // (it warns, reads as-is and migrates nothing), never names either table, and boots. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 72 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_probes (
    id              INTEGER PRIMARY KEY,
    roundId         TEXT NOT NULL,      -- the round's id, shared by its questions
    qid             TEXT NOT NULL,      -- the question's id inside its round (p1 to p5), what the door serves
    sessionId       TEXT NOT NULL,
    generationId    INTEGER NOT NULL REFERENCES continuity_generations(id),
    kind            TEXT NOT NULL,      -- start | compaction | spot (ProbeKind)
    cls             TEXT NOT NULL,      -- the probe class (ProbeClass)
    question        TEXT NOT NULL,
    choices         TEXT,               -- the choices as a JSON list, or NULL for an id or none
    expected        TEXT NOT NULL,      -- never leaves the server
    snapshotId      TEXT,               -- the snapshot a start or compaction round was drawn from; NULL for a spot round
    depthTokens     INTEGER,            -- the context depth a spot or compaction round opened at (the spot baseline)
    modelClass      TEXT,               -- a spot round's model class when it opened
    roundUnmeasured INTEGER NOT NULL DEFAULT 0,
    askedAt         INTEGER NOT NULL,   -- wall ms the round opened
    answeredAt      INTEGER,
    answer          TEXT,
    grade           TEXT,               -- pass | fail | unmeasured (ProbeGrade)
    book            TEXT,               -- closed | open | unmeasured (BookState)
    UNIQUE (roundId, qid),
    UNIQUE (roundId, cls, question)
  );
  CREATE INDEX continuity_probes_by_generation ON continuity_probes(generationId, id);
  CREATE INDEX continuity_probes_by_session ON continuity_probes(sessionId, id);
  CREATE TABLE continuity_reads (
    sessionId TEXT NOT NULL,
    door      TEXT NOT NULL,            -- card | notes
    at        INTEGER NOT NULL,         -- wall ms of the newest read through that door
    PRIMARY KEY (sessionId, door)
  );
  `,
  // ── 74: user_version 73 -> 74 ─────────────────────────────────────────────
  // The anchor piece (Overlord spec §3.3.3 C38; W1a, plan `w1a-anchor.md` Task 2): the seed row `anchor-slot` = `shadow`
  // adds the anchor's switch to the Shadow lanes card. Shadow, the card door's `part=anchor` renders the anchor, logs its
  // size and answers `dark`, so the session hook prints today's role card; only `live`, set by the operator at
  // `POST /api/coord/lane-arm`, serves it. The merge arms nothing.
  //
  // ONE SEED ROW, nothing else: an older build opening a file at `user_version 74` takes rule 3 (it warns, reads as-is and
  // migrates nothing), reads the `anchor-slot` lane-arm row as no lane it knows, and boots. Every earlier entry is frozen.
  // Probes PR B (#2802) took 73, so this entry is 74, the next free slot, pinned to the entry before it (the coordinator's
  // rulings on ask 416 and of 19835). RE-MEASURE the slot before the PR and before merge (it must print 73 before this entry
  // is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('anchor-slot', 'shadow', 0);
  `,
  // ── 75: user_version 74 -> 75 ─────────────────────────────────────────────
  // The push outbox (Overlord spec §6.7, §6.1 C31, §4.3 C67; plan `docs/superpowers/plans/2026-11-14-overlord-w1/
  // w1-push-outbox.md`, Task 3): one row per push, moved only through `pushOutboxStore.ts` by `OUTBOX_TRANSITIONS`;
  // `push_outbox_one_per_source` holds a bound row to one per ask or item (I2), and `claimSeq` ties a verdict to its
  // claim. `reachedOperatorAt` has ONE writer, `stampReach`. No backfill. The anchor (#2803) took 74, so this is 75. NEW
  // TABLES AND TWO NULLABLE COLUMNS: an older build opening a file at `user_version 75` takes rule 3, never names them, and
  // boots. RE-MEASURE the slot before the PR and before merge (it must print 74 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE push_outbox (
    id INTEGER PRIMARY KEY, pushId TEXT NOT NULL UNIQUE,
    sourceKind TEXT, sourceId INTEGER,  -- 'ask' | 'item', or both NULL for an unbound push
    payload TEXT, tag TEXT,             -- the masked PushPayload as JSON, NULL once terminal; tag NULL only when written with no payload
    state TEXT NOT NULL, createdAt INTEGER NOT NULL, armedAt INTEGER NOT NULL,
    claimSeq INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
    claimedAt INTEGER, nextAttemptAt INTEGER, pushedAt INTEGER,
    verdict TEXT, silentWhy TEXT, settledAt INTEGER,
    CHECK ((sourceKind IS NULL) = (sourceId IS NULL))
  );
  CREATE UNIQUE INDEX push_outbox_one_per_source ON push_outbox(sourceKind, sourceId) WHERE sourceKind IS NOT NULL;
  CREATE INDEX push_outbox_due ON push_outbox(state, nextAttemptAt);
  CREATE TABLE push_outbox_meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
  ALTER TABLE asks ADD COLUMN reachedOperatorAt INTEGER;
  ALTER TABLE operator_items ADD COLUMN reachedOperatorAt INTEGER;
  `,

  // ── 76: user_version 75 -> 76 ─────────────────────────────────────────────
  // The portfolio (Overlord spec §5.6 H38; W1, plan `w1-portfolio.md` Task 2): `portfolio_rank`, the operator's order, one row
  // per ranked programme, and `portfolio_rank_revision`, one row whose counter only rises. ONE writer for both,
  // `portfolioStore.ts#setPortfolioRank`, reached only from the rank door; no row exists until the operator writes one.
  // NEW TABLES, nothing on an existing table: an older build opening a file at `user_version 76` takes rule 3 and boots.
  // The anchor took 74 and the push outbox 75, so this entry is 76 (the coordinator's word at landing). RE-MEASURE the slot
  // before the PR and before merge (it must print 75 before this entry is counted; renumber on the coordinator's word):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE portfolio_rank (
    program   TEXT PRIMARY KEY,   -- a programs.slug; the writer checks it exists
    position  INTEGER NOT NULL,   -- the place inside its class band, 1 first
    cls       TEXT NOT NULL,      -- ServiceClass; read through isServiceClass, never a cast
    fixedDate TEXT,               -- YYYY-MM-DD, only on fixed-date
    setAt     INTEGER NOT NULL,   -- wall ms of the write that last placed this row
    setBy     TEXT NOT NULL       -- that write's actor: the session's device actor, or flag-off
  );
  CREATE TABLE portfolio_rank_revision (
    id       INTEGER PRIMARY KEY CHECK (id = 1),
    revision INTEGER NOT NULL,    -- only rises; 0 is "never written", which no row stores
    setAt    INTEGER NOT NULL,
    setBy    TEXT NOT NULL
  );
  `,

  // ── 77: user_version 76 -> 77 ─────────────────────────────────────────────
  // The replay quiz (Overlord spec §3.3.9 C52, §12 M13; W1a, plan `w1a-replay-quiz.md` Task 1; W0-28 ruled B):
  // `continuity_quiz_runs`, one row per replay quiz run the operator ran by hand and recorded. ONE writer,
  // `continuity/quizStore.ts#insertQuizRun`, which sets `baseline` by `continuity/quiz.ts#quizBaseline` in its own
  // transaction. A row holds the score and its interval only, never a PASS or a benefit. `reportSha` is unique, so a resend
  // is one row. The anchor took 74, the push outbox 75 and the portfolio 76, so this entry is 77 (the coordinator's
  // word at landing).
  //
  // A NEW TABLE, nothing on an existing table: an older build opening a file at `user_version 77` takes rule 3 (it warns,
  // reads as-is and migrates nothing), never names the table, and boots. Every earlier entry is frozen. RE-MEASURE the slot
  // before the PR and before merge (it must print 76 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_quiz_runs (
    id            INTEGER PRIMARY KEY,
    measuredAt    INTEGER NOT NULL,     -- wall ms the quiz was measured (the report's)
    recordedAt    INTEGER NOT NULL,     -- wall ms the row was written
    recordedBy    TEXT NOT NULL,        -- who recorded it (attribution, not authentication)
    reportSha     TEXT NOT NULL UNIQUE, -- the report's sha256
    questionsSha  TEXT NOT NULL,        -- the frozen question list's sha256
    questions     INTEGER NOT NULL,
    families      INTEGER NOT NULL,
    score         REAL NOT NULL,
    lo            REAL NOT NULL,        -- the score's interval
    hi            REAL NOT NULL,
    judgeModel    TEXT NOT NULL,
    ccrcRelease   TEXT NOT NULL,
    claudeBuilds  TEXT NOT NULL,        -- the Claude Code builds, a JSON list
    steerArmed    TEXT NOT NULL,        -- yes | no | partial | unmeasured (QuizArmed)
    agentsOnArmed TEXT NOT NULL,        -- yes | no | partial | unmeasured (QuizArmed)
    baseline      INTEGER NOT NULL      -- 1 for M13's baseline (quizBaseline), else 0
  );
  `,

  // ── 78: user_version 77 -> 78 ─────────────────────────────────────────────
  // The loads report (Overlord spec §3.6 H4, Table 11.1e; W1 sandbox, plan `w1-sandbox.md` Task 5): `continuity_start_loads`,
  // what a session's `startup` or `resume` start loaded, one row per start, joined by `startId`. ONE writer,
  // `insertStartLoads` (`continuityStore.ts`), from the loads door: the first body for a start is kept, a resend of the same
  // body changes nothing, and a second body that differs sets `conflicted`, which every reader reads as every property
  // unmeasured. No verdict is stored: every reader computes one from the newest start's row and the server's own profile.
  // `carriedFrom` is the `reportId` of the start a resume carried instructions and hooks from (slug
  // resume-carries-its-own-start).
  //
  // A NEW TABLE, nothing on an existing one: an older build opening a file at `user_version 78` takes rule 3 (it warns, reads
  // as-is and migrates nothing), never names the table, and boots. Every earlier entry is frozen. Sibling W1 pieces add
  // migrations too: whoever lands later renumbers on the coordinator's word; the push outbox (#2838) took 75, the portfolio (#2842) 76
  // and the replay quiz (#2839) 77, so this is 78 (the coordinator's word at landing, 2026-11-15). RE-MEASURE the slot
  // before the PR and before merge (it must print 77 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_start_loads (
    startId        INTEGER PRIMARY KEY REFERENCES continuity_starts(id),
    profileRole    TEXT,               -- from CCRC_LAUNCH_PROFILE, or NULL when the session had none
    profileDigest  TEXT,               -- 64 lowercase hex, or NULL
    launchRc       TEXT,               -- CCRC_LAUNCH_RC: on | off, or NULL
    claudeVersion  TEXT,               -- the build, or NULL
    permissionMode TEXT,               -- the hook payload's word, or NULL
    cwdInWorkspace INTEGER,            -- 1 | 0, or NULL when unmeasured
    loaded         TEXT NOT NULL,      -- JSON: per known kind, its sorted list or "unmeasured"
    carriedFrom    TEXT,               -- the reportId a resume carried from, or NULL
    bodySha256     TEXT NOT NULL,      -- the first report's narrowed body, reportedAt left out
    conflicted     INTEGER NOT NULL DEFAULT 0,  -- 1 once a second, different body arrived for this start
    reportedAt     INTEGER NOT NULL,   -- the hook's clock, ms
    receivedAt     INTEGER NOT NULL    -- the server's clock, ms
  );
  `,

  // ── 79: user_version 78 -> 79 ─────────────────────────────────────────────
  // The renewal act (Overlord spec §3.3.2 C37 and §3.3.11 H12; W1a, plan `w1a-renewal-act.md` Task 3): two tables of the
  // generations lane, which is their only writer. `continuity_checkpoints` holds the checkpoint the lane assembles for a
  // generation before it renews it: the identity's live notes and, for a coordinator, its last ten rulings (each a JSON
  // array), and the handover note's JSON or NULL (a hard trigger carries none). The card reads the row of the generation
  // that ended last. `continuity_renew_calls` holds one row per `SessionHost.renew` call the lane makes for a try of one
  // renewal (an episode: a generation that went back to active may renew again), inserted BEFORE the call (a crash then
  // never repeats a try) and given its answer word after (since Overlord wave 360, `refused` also answers a try the act held
  // before the call, its pre-call re-read, and made no call for: `renewalPreCall.ts#heldCallAnswer`; a comment only, the
  // SQL below is unchanged). `continuity_soft_renewals` holds one row per soft due the lane fed,
  // the soft budget's count across generations.
  //
  // NEW TABLES, nothing on an existing table: an older build opening a file at `user_version 78` takes rule 3 (it warns,
  // reads as-is and migrates nothing), never names any of them, and boots. Every earlier entry is frozen.
  // The push outbox (#2838) took 75, the portfolio (#2842) 76, the replay quiz (#2839) 77 and the loads report (#2847) 78,
  // so this entry is 79, the next free slot, pinned to the entry before it (the coordinator's word at landing).
  // RE-MEASURE the slot before the PR and before merge (it must print 78 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_checkpoints (
    generationId INTEGER PRIMARY KEY,   -- the generation the checkpoint was assembled for (continuity_generations.id)
    notes        TEXT NOT NULL,         -- JSON array: the identity's live notes as stored
    rulings      TEXT NOT NULL,         -- JSON array: a coordinator's last ten rulings, newest first; [] for any other role
    handover     TEXT,                  -- JSON: the handover note (with its generation and dropped count), or NULL
    at           INTEGER NOT NULL       -- wall ms the lane stored it
  );
  CREATE TABLE continuity_renew_calls (
    generationId INTEGER NOT NULL,
    episode      INTEGER NOT NULL,      -- the renewal: wall ms its generation entered clearing (set once on entry)
    try          INTEGER NOT NULL,      -- the try within the renewal (1-based)
    at           INTEGER NOT NULL,      -- wall ms the call was claimed, before it was made
    answer       TEXT,                  -- the RenewResult word, or NULL while the call is in flight or its answer was lost
    PRIMARY KEY (generationId, episode, try)
  );
  CREATE TABLE continuity_soft_renewals (
    id           INTEGER PRIMARY KEY,
    identity     TEXT NOT NULL,
    term         INTEGER NOT NULL,
    generationId INTEGER NOT NULL,      -- the generation whose soft due was fed
    observedMs   INTEGER NOT NULL       -- the identity's accumulator when it was fed
  );
  CREATE INDEX continuity_soft_renewals_identity ON continuity_soft_renewals(identity, term);
  `,

  // ── 80: user_version 79 -> 80 ─────────────────────────────────────────────
  // The answer marks (Overlord spec §9.2.1 C70; W1, plan `w1-delegation-marks.md` Task 2): `answer_marks`, every change of
  // the operator's two marks (`could-answer`, `unsure`) on a row of Waiting on you, append-only; the newest record of a row's
  // mark is its value. ONE writer, `answerMarkStore.ts#recordAnswerMark`, reached only from the operator's door. A record
  // names its row by kind and id and copies no fact of it (plan question 10). `kind` and `mark` carry no CHECK on purpose: a
  // later build may name another kind or mark, and every reader takes them through `isAnswerMarkKind`/`isAnswerMarkName`.
  // Sandbox A took 78 and the renewal act (#2852) 79, so this entry is 80, the next free slot (the coordinator's word).
  //
  // A NEW TABLE, nothing on an existing table: an older build opening a file at `user_version 80` takes rule 3 (it warns,
  // reads as-is and migrates nothing), never names the table, and boots. Every earlier entry is frozen. RE-MEASURE the slot
  // before the PR and before merge (it must print 79 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE answer_marks (
    id     INTEGER PRIMARY KEY AUTOINCREMENT,
    kind   TEXT NOT NULL,                       -- AnswerMarkKind; read through isAnswerMarkKind, never a cast
    rowId  INTEGER NOT NULL,                    -- operator_items.id or asks.id, by kind; no copy of either row
    mark   TEXT NOT NULL,                       -- AnswerMarkName; read through isAnswerMarkName, never a cast
    value  INTEGER NOT NULL CHECK (value IN (0, 1)),
    at     INTEGER NOT NULL,                    -- wall ms of the change
    actor  TEXT NOT NULL                        -- the session's device actor, or flag-off
  );
  CREATE INDEX answer_marks_row ON answer_marks (kind, rowId, mark, id);
  `,

  // ── 81: user_version 80 -> 81 ─────────────────────────────────────────────
  // The Overlord authority journal's head row (spec §7.6, Table 7.6a; plan `w1-authority-journal.md` Task 3, question 5): the
  // position of the last record of `~/.ccrc/overlord-authority.jsonl` whose row committed. ONE writer, the apply step of
  // `overlordAuthorityJournal.ts#OverlordAuthorityJournal.appendInTx`, in the transaction of the authority row it records. Boot
  // coherence compares the file's head with it. It landed first, so it keeps 81 and responses A takes 82 (the
  // coordinator's word). A NEW TABLE: an older build at `user_version 81` takes rule 3 and never names it. RE-MEASURE the slot:
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_authority_head (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    sequence   INTEGER NOT NULL,
    journalId  TEXT NOT NULL,
    digest     TEXT NOT NULL,
    at         INTEGER NOT NULL     -- the record's acceptedAt, as epoch milliseconds
  );
  `,

  // ── 82: user_version 81 -> 82 ─────────────────────────────────────────────
  // The response record (Overlord spec §4.3 C66, C67; W1, plan `w1-responses.md` Task 2): `operator_responses`, one row per
  // message ccrc put in front of the operator, sealed once by the response lane; `response_receipts`, what a device reported
  // of it, written only by the receipts door; `response_boots`, one row per boot of this server (question 17). One writer
  // for each fact, named in `responsesStore.ts` and `writers-map.test.ts`. Each kind's reference is one partial unique index
  // over columns its own CHECKs make non-null, and every insert names its conflict, so a repeat is nothing and a CHECK throws.
  // NEW TABLES, nothing on an existing table: an older build opening a file at `user_version 82` takes rule 3, never names
  // them, and records nothing (Table 11.1a). Sibling W1 pieces add migrations too: the renewal act (#2852) took 79,
  // answer marks A (#2879) 80 and authority journal A (#2895) 81, so this is 82 (the coordinator's word, 2026-11-16).
  // RE-MEASURE the slot before the PR and before merge (it must print 81 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE operator_responses (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, label TEXT NOT NULL, pushId TEXT UNIQUE,
    refKind TEXT, refId INTEGER, refKey TEXT, carriesKind TEXT, carriesId INTEGER, hasActions INTEGER NOT NULL DEFAULT 0,
    tag TEXT, delivery TEXT NOT NULL, state TEXT NOT NULL, acceptedSubs TEXT NOT NULL DEFAULT '[]',
    sends INTEGER NOT NULL DEFAULT 0, bootMeasured INTEGER NOT NULL, bootEpoch INTEGER,
    restoreMeasured INTEGER NOT NULL, restoreGeneration INTEGER, insertedAt INTEGER NOT NULL, admittedAt INTEGER,
    deliveredAt INTEGER, windowCapAt INTEGER, shownAt INTEGER, openedAt INTEGER, actedAt INTEGER,
    outcome TEXT, how TEXT, why TEXT, sealedAt INTEGER, handledAt INTEGER,
    CHECK ((bootMeasured = 1) = (bootEpoch IS NOT NULL)),
    CHECK ((restoreMeasured = 1) = (restoreGeneration IS NOT NULL)),
    CHECK ((kind = 'push') = (pushId IS NOT NULL)), CHECK ((carriesKind IS NULL) = (carriesId IS NULL)),
    CHECK ((kind = 'waiting') = (refKind IS NOT NULL)), CHECK ((kind IN ('waiting', 'reply')) = (refId IS NOT NULL)),
    CHECK ((kind = 'digest') = (refKey IS NOT NULL)));
  CREATE UNIQUE INDEX operator_responses_one_waiting ON operator_responses(refKind, refId) WHERE kind = 'waiting';
  CREATE UNIQUE INDEX operator_responses_one_digest ON operator_responses(refKey) WHERE kind = 'digest';
  CREATE UNIQUE INDEX operator_responses_one_reply ON operator_responses(refId) WHERE kind = 'reply';
  CREATE INDEX operator_responses_open ON operator_responses(state, windowCapAt);
  CREATE INDEX operator_responses_by_insert ON operator_responses(insertedAt);
  CREATE TABLE response_receipts (id INTEGER PRIMARY KEY, responseId INTEGER NOT NULL, receipt TEXT NOT NULL,
    source TEXT NOT NULL, version INTEGER, endpointHash TEXT NOT NULL DEFAULT '', at INTEGER NOT NULL,
    CHECK ((source = 'worker') = (version IS NOT NULL)));
  CREATE UNIQUE INDEX response_receipts_once ON response_receipts(responseId, receipt, source, endpointHash);
  CREATE TABLE response_boots (epoch INTEGER PRIMARY KEY, bootedAt INTEGER NOT NULL, buildSha TEXT);
  `,

  // ── 83: user_version 82 -> 83 ─────────────────────────────────────────────
  // What each goals version rests on (Overlord spec §3.8, Table 11.1a; W1, plan `w1-portfolio.md` Task 4): `ratifiedBy`
  // (a `RatifiedBy` word: `coordinator`, `item` or `operator`) and `ratifiedAt` on the pin (`programs`) and on each
  // modification, `ratifiedActor` beside them (the account gate's actor of the operator's ratify, its device label and
  // session hash, because an act that confers authority keeps its device; NULL for every other source, review 2240 F7), and
  // `programs.doneWhenBy` (`pin` or `mod:<id>`), the version that wrote the current definition of done.
  // The source only: whether it ratifies is `goalRatification`'s, decided at every read. Writers, all in `ledgersStore.ts`:
  // `setSpecPin` and `ratifyGoalsVersion` on `programs`, `addModification` and `ratifyGoalsVersion` on the modifications,
  // and `doneWhenBy` only in the statements that write `doneWhen` (`setSpecPin`, `setDoneWhen`). The pin's source counts only
  // when `ratifiedAt >= inShortAt` (`pinSource`, review 2240 F2), so an older build's re-pin reads unrecorded. Nothing is back-filled:
  // NULL is a version nobody recorded, read as `unrecorded`. Responses A (#2884) landed 82, so this is 83 (the coordinator's
  // word, 2026-11-16).
  //
  // SEVEN NULLABLE COLUMNS on existing tables: an older build opening a file at `user_version 83` takes rule 3 (it warns,
  // reads as-is and migrates nothing), names none of them and boots. Its re-pin or modification leaves these columns as they
  // stand. For the pin that is closed (the stamp rule above). For the definition of done it is ACCEPTED: an older build's
  // modification with a list leaves `doneWhenBy` naming the version before it, so after a roll-forward that list reads that
  // version's verdict until this build's next write (slug done-when-provenance-survives-a-rollback).
  // Every earlier entry is frozen. RE-MEASURE the slot before the PR and before merge (it must print 82 before this entry
  // is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE programs ADD COLUMN ratifiedBy TEXT;                  -- RatifiedBy word; parseRatifiedBy, never a cast
  ALTER TABLE programs ADD COLUMN ratifiedAt INTEGER;               -- wall ms the pin's source was recorded
  ALTER TABLE programs ADD COLUMN doneWhenBy TEXT;                  -- 'pin' or 'mod:<id>'; NULL is unrecorded
  ALTER TABLE programme_modifications ADD COLUMN ratifiedBy TEXT;   -- RatifiedBy word; parseRatifiedBy, never a cast
  ALTER TABLE programme_modifications ADD COLUMN ratifiedAt INTEGER;
  ALTER TABLE programs ADD COLUMN ratifiedActor TEXT;               -- the operator's ratify: the gate's actor; else NULL
  ALTER TABLE programme_modifications ADD COLUMN ratifiedActor TEXT; -- the operator's ratify: the gate's actor; else NULL
  `,

  // ── 84: user_version 83 -> 84 ─────────────────────────────────────────────
  // The response record's retention (Overlord spec §9.4 rule 10; W1, plan `w1-responses.md` Task 7, question 16): one row,
  // the operator's retention of response rows in whole days, seeded with the default (180). ONE writer, the retention door's
  // `responsesStore.ts#setResponseRetention`; the response lane reads it and deletes nothing when it cannot. A NEW TABLE,
  // nothing on an existing table: an older build at `user_version 84` takes rule 3, never names it, and keeps no response
  // rows. Portfolio B (#2904) landed 83, so this is 84 (the coordinator's word, 2026-11-16).
  // RE-MEASURE the slot before the PR and before merge (it must print 83 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE response_settings (id INTEGER PRIMARY KEY CHECK (id = 1), retentionDays INTEGER NOT NULL,
    updatedAt INTEGER NOT NULL);
  INSERT INTO response_settings (id, retentionDays, updatedAt) VALUES (1, 180, 0);
  `,

  // ── 85: user_version 84 -> 85 ─────────────────────────────────────────────
  // Overlaps and goal conflicts (Overlord spec §5.5 H23, §5.6 H38, Table 11.1a; W2, plan `w2-overlaps.md` Task 3, questions
  // 4 and 8). `claim_collisions`: one row per conflicting path and holder of a REFUSED claim, written only by
  // `claimCollisions.ts#recordCollisions` after the claim's own transaction committed, in a transaction of its own, and pruned
  // there after 48 hours. `programme_pairs`: one row per EPISODE of a pair key (`<kind>:<a>:<b>`), at most one standing
  // (closedAt NULL), written by `programmePairsStore.ts`. Every column PR B writes (mailedAt, ruled, ruledAt, ruledBy) is here.
  // NEW TABLES, nothing on an existing table: an older build opening a file at `user_version 85` takes rule 3, never names
  // them. The next slot on the main this branch merged (84 there, responses B's); other open PRs hold 85 too, so the second
  // to land renumbers at landing, on the coordinator's word. RE-MEASURE the slot before the PR and before merge (it must
  // print 84 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE claim_collisions (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, project TEXT NOT NULL, path TEXT NOT NULL,
    claimedPath TEXT NOT NULL, requesterId TEXT NOT NULL, requesterRun INTEGER, holderClaimId INTEGER NOT NULL);
  CREATE INDEX claim_collisions_at ON claim_collisions (at);
  CREATE TABLE programme_pairs (id INTEGER PRIMARY KEY, pairKey TEXT NOT NULL, kind TEXT NOT NULL, progA TEXT NOT NULL,
    progB TEXT NOT NULL, episode INTEGER NOT NULL, firstSeenAt INTEGER NOT NULL, lastSeenAt INTEGER NOT NULL,
    evidence TEXT NOT NULL, goalsA TEXT, goalsB TEXT, closedAt INTEGER, closedWhy TEXT, mailedAt INTEGER, ruled TEXT,
    ruledAt INTEGER, ruledBy TEXT, UNIQUE (pairKey, episode));
  CREATE UNIQUE INDEX programme_pairs_standing ON programme_pairs (pairKey) WHERE closedAt IS NULL;
  `,

  // ── 86: user_version 85 -> 86 ─────────────────────────────────────────────
  // The decision-model records and day counts (Overlord spec §3.7 H6, Table 11.1a; W2, plan `w2-decision-model.md` Task 4):
  // `decision_records`, one answer per key ("never asked twice"; the key holds the host kind and origin and the line the row
  // was gathered under, review 2262 F20), refs and non-private inline fields only, never an operator message's text
  // (question 7); `decision_days`, each row's HTTP attempts per UTC day by serve and maintain, the calls reserved by requests
  // in flight, and M19's time unavailable. Writers in `decisionModelStore.ts` alone: `recordDecision`, and
  // `reserveDecisionCalls` and `settleDecisionCalls` (the anchor columns are PR B's `recordAnchorRun`). NEW TABLES, nothing
  // on an existing table: an older build ignores them (Table 11.1a). Nothing reads or writes them until PR B wires the caller.
  // The slot is positional: overlaps A (#2949) took 85, so this is 86 (the coordinator's word, 2026-11-17, mail 22345).
  `
  CREATE TABLE decision_records (id INTEGER PRIMARY KEY, row TEXT NOT NULL, revision TEXT NOT NULL, modelId TEXT NOT NULL,
    hostKind TEXT NOT NULL, origin TEXT NOT NULL, stateHash TEXT NOT NULL, lineGen INTEGER NOT NULL, verdict TEXT NOT NULL,
    p REAL NOT NULL, band TEXT NOT NULL, ms INTEGER NOT NULL, refs TEXT NOT NULL, inline TEXT, at INTEGER NOT NULL,
    UNIQUE (row, revision, modelId, hostKind, origin, stateHash, lineGen));
  CREATE TABLE decision_days (row TEXT NOT NULL, day TEXT NOT NULL, serve INTEGER NOT NULL DEFAULT 0,
    maintain INTEGER NOT NULL DEFAULT 0, reserved INTEGER NOT NULL DEFAULT 0, unavailableMs INTEGER NOT NULL DEFAULT 0,
    anchorBands TEXT, anchorDrift INTEGER, PRIMARY KEY (row, day));
  `,

  // ── 87: user_version 86 -> 87 ─────────────────────────────────────────────
  // Row revisions on asks and operator items (Overlord W2, plan `w2-revisions.md` Task 3; spec §6.7): a counter each write
  // that changes what an answer acts on raises by one in its own SET; bookkeeping writes leave it (the closed census,
  // `single-definition/row-revisions.test.ts`). Inserts leave it 0. An older build ignores the column (Table 11.1a, rule 3).
  // The next slot on the main this merged (decision model A landed 86), on the coordinator's word. Other open PRs hold 87
  // too: whoever lands second renumbers at landing, on the coordinator's word.
  `
  ALTER TABLE asks ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE operator_items ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
  `,
  // ── 88: user_version 87 -> 88 ─────────────────────────────────────────────
  // The daily backstop's setting (Overlord spec R19, Table 11.1d; W1, plan `w1-renewal-readings.md` Task 2): one row, the hour
  // and IANA zone at which an Overlord generation that has lived through it is due a soft renewal, seeded 04:00 UTC and marked
  // default (question 2). ONE writer, its door's `continuityStore.ts#setBackstop`; `backstopRead` narrows it. A NEW TABLE,
  // nothing on an existing table: an older build at `user_version 88` takes rule 3 and never names it. Overlaps A (#2949)
  // landed 85, decision model A (#2948) 86 and row revisions (#2965) 87, so this is 88 (the coordinator's word,
  // 2026-11-17); other open PRs hold 88 too, and whoever lands second renumbers on the coordinator's word. RE-MEASURE the
  // slot before the PR and before merge (it must print 87 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE renewal_backstop_settings (id INTEGER PRIMARY KEY CHECK (id = 1), hour INTEGER NOT NULL, zone TEXT NOT NULL,
    isDefault INTEGER NOT NULL, setAt INTEGER NOT NULL);
  INSERT INTO renewal_backstop_settings (id, hour, zone, isDefault, setAt) VALUES (1, 4, 'UTC', 1, 0);
  `,
  // ── 89: user_version 88 -> 89 ─────────────────────────────────────────────
  // What a programme says is left (Overlord W2 remaining work A, plan `w2-remaining-work.md` Task 2; spec §5.6 H38, Table
  // 11.1a): `programme_remaining`, one append-only row per statement a coordinator makes of the waves left (a range with a
  // reason, at the plan when `runId` is null or at that run's wave boundary); `programme_edges`, what the programme waits
  // on, each a `needs-landed` or `needs-decision` edge whose `target` is the canonical JSON of an `EdgeTarget`
  // (`shared/programmeFacts.ts#edgeTargetKey`), so the partial unique index sees two equal targets as one open edge. ONE
  // writer of both inserts, `programmeFactsStore.ts#insertRemaining`, in the statement's transaction; the edge's state
  // columns (`state`, `endedAt`, `evidence`, `unmeasuredSince`) are remaining work B's edge arm's alone. NEW TABLES only:
  // an older build at this `user_version` takes rule 3 and never names them. Renewal readings A (#2962) landed 88, so this is
  // 89 by position (the coordinator's standing license, 2026-11-17); whoever of the open PRs holding 89 lands second
  // renumbers at landing, on the coordinator's word. RE-MEASURE the slot:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE programme_remaining (
    id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT NOT NULL REFERENCES programs(slug), at INTEGER NOT NULL,
    byId TEXT NOT NULL, runId INTEGER, lo INTEGER NOT NULL, hi INTEGER NOT NULL, reason TEXT NOT NULL, build TEXT
  );
  CREATE INDEX programme_remaining_by_program ON programme_remaining (program, id);
  CREATE TABLE programme_edges (
    id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT NOT NULL REFERENCES programs(slug),
    statementId INTEGER NOT NULL REFERENCES programme_remaining(id), kind TEXT NOT NULL, target TEXT NOT NULL,
    why TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'open', openedAt INTEGER NOT NULL, endedAt INTEGER, evidence TEXT,
    unmeasuredSince INTEGER
  );
  CREATE UNIQUE INDEX programme_edges_one_open ON programme_edges (program, kind, target) WHERE state = 'open';
  CREATE INDEX programme_edges_by_program ON programme_edges (program, state);
  `,

  // ── 90: user_version 89 -> 90 ─────────────────────────────────────────────
  // The previous generation's account (account organization plan 2026-11-16, Task D1, §4; #2909): `prevLane` on
  // `continuity_generations`, the `lane` of the identity's newest row within the term when the next is minted, as
  // `prevModel` is. ONE writer, `continuityStore.ts#mintGeneration`; `generationsLane.ts#renewalInputsOf` relates it to
  // `lane` by the roster's organization labels (`startOtherOrg`, the Overlord's `resumed-other-org`). Nothing is
  // back-filled: NULL is a first generation, a predecessor with no lane, or a row an older build wrote, and each reads as
  // "previous account unknown", which blinds the row and never reads as "same" (slug unknown-org-is-no-preference).
  // ONE NULLABLE COLUMN on an existing table: an older build opening a file at `user_version 90` takes rule 3 (it warns,
  // reads as-is and migrates nothing), never names it, and boots; its mint leaves the column NULL, which reads as above.
  // ROLLBACK EXPOSURE (review 2335 F1): `resumed-other-org` is the first trigger word added after the vocabulary shipped.
  // An older build's `genRowOf` refuses a row whose `dueWhy` or `blind` carries a word it does not know, and
  // `liveGenerations` is all-or-failure, so one such row fails that build's whole generations read (fail-closed by design,
  // review 2003 F13). It takes a rollback below this PR onto a database that already holds such a row.
  // Overlaps (#2949) landed 85, decision model A (#2948) 86, row revisions (#2965) 87, renewal readings A
  // (#2962) 88 and remaining work A (#2951) 89, so this is 90 (the coordinator's word, 2026-11-17). RE-MEASURE the slot
  // before the PR and before merge (it must print 89 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE continuity_generations ADD COLUMN prevLane TEXT;   -- the previous generation's account; NULL is unknown
  `,

  // ── 91: user_version 90 -> 91 ─────────────────────────────────────────────
  // The Overlord's designation (spec §3.1, §3.2 C2, §3.4 C45, C46; W1, plan `w1-designation.md` Task 1): `overlord_designation`,
  // the one row of who the Overlord is, what is pending, its term, model class and account set. One writer each, named in
  // `overlordDesignationStore.ts`. NEW TABLE, nothing on an existing table: an older build opening a file at `user_version 91`
  // takes rule 3, never names it. Renewal readings A (#2962) landed 88, remaining work A (#2951) 89 and account organization D (#2958) 90, so this is 91; sibling W1 pieces add migrations too, so
  // this number is renumbered at landing on the coordinator's word. RE-MEASURE the slot before the PR and before merge (it must print 90 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_designation (id INTEGER PRIMARY KEY CHECK (id = 1), sessionId TEXT, generation TEXT,
    pendingId TEXT, pendingGeneration TEXT, pendingKind TEXT CHECK (pendingKind IN ('designate','rebind')),
    pendingSince INTEGER, pendingDeadlineAt INTEGER, pendingActor TEXT,
    term INTEGER NOT NULL CHECK (term >= 0), designatedTerm INTEGER NOT NULL CHECK (designatedTerm >= 0),
    model TEXT NOT NULL CHECK (model IN ('fable','opus')), accountPools TEXT NOT NULL,
    pastIds TEXT NOT NULL DEFAULT '[]', actor TEXT NOT NULL, attemptId TEXT, attemptOutcome TEXT, attemptAt INTEGER,
    stopsOwed TEXT NOT NULL DEFAULT '[]', updatedAt INTEGER NOT NULL,
    CHECK ((sessionId IS NULL) = (generation IS NULL)), CHECK ((pendingId IS NULL) = (pendingKind IS NULL)),
    CHECK (pendingId IS NULL OR (pendingDeadlineAt IS NOT NULL AND pendingSince IS NOT NULL AND pendingActor IS NOT NULL)),
    CHECK (pendingKind IS NOT 'rebind' OR sessionId IS NOT NULL));
  `,

  // ── 92: user_version 91 -> 92 ─────────────────────────────────────────────
  // A run's own bound pull request, as its close measured it (Overlord W2 done tests A, plan `w2-done-tests.md` DT7):
  // `{ pr, merged, head }` JSON from `prstate.ts#closePrFactsOf`, written ONLY by `CoordStore.closeRun` in the close's
  // transaction; NULL is a close that measured no bound row (an abandon, a failed close) or a row closed before this
  // column, which the done-test reader answers `unmeasurable`. ONE NULLABLE COLUMN: an older build at `user_version 92`
  // takes rule 3 and never names it. Overlaps A (#2949) took 85, decision model A (#2948) 86, row revisions (#2965) 87,
  // renewal readings A (#2962) 88, remaining work A (#2951) 89, org D (#2958) 90 and designation A (#2950) 91, so this
  // is 92 (the coordinator's word, 2026-11-17).
  // RE-MEASURE the slot before the PR and before merge (it must print 91 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN closePr TEXT;                          -- ClosePrFacts JSON; NULL is no record
  `,
  // ── 93: user_version 92 -> 93 ─────────────────────────────────────────────
  // The programme's phases (programme work map WM0, D-8715; spec 2026-11-16 §7 D14): `plan_phases`, a programme's ordered
  // phases (a phase is dropped when `droppedWhy` is set, and keeps its references), and `plan_phase_refs`, each phase's
  // references to a whole epic or one ticket (`refId` is that epic's or ticket's id by `kind`), a ticket reference carrying
  // the phase a recorded carry took it to (`carriedTo`, with `carriedAt`). Written by `planStore.ts` alone. NEW TABLES,
  // nothing on an existing table: an older build opening a file at `user_version 93` takes rule 3, never names them. This
  // branch started at 88; renewal readings A (#2962) landed 88, remaining work A (#2951) 89, account organization D
  // (#2958) 90, designation A (#2950) 91 and done tests A (#2964) 92 first, so WM0 took the next slot each time (the
  // coordinator's terms: the second to land takes it). RE-MEASURE the slot before merge (it must print 92 before this
  // entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE plan_phases (id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT NOT NULL, key TEXT NOT NULL,
    ordinal INTEGER NOT NULL, title TEXT NOT NULL, summary TEXT NOT NULL, droppedWhy TEXT, UNIQUE (program, key));
  CREATE TABLE plan_phase_refs (id INTEGER PRIMARY KEY AUTOINCREMENT, phaseId INTEGER NOT NULL REFERENCES plan_phases(id),
    kind TEXT NOT NULL CHECK (kind IN ('epic', 'ticket')), refId INTEGER NOT NULL, carriedTo INTEGER REFERENCES plan_phases(id),
    carriedAt INTEGER, UNIQUE (phaseId, kind, refId), CHECK ((carriedTo IS NULL) = (carriedAt IS NULL)),
    CHECK (carriedTo IS NULL OR kind = 'ticket'));
  `,

  // ── 94: user_version 93 -> 94 ─────────────────────────────────────────────
  // Sealed forecasts (Overlord W2 forecasts A, plan `w2-forecasts-health.md` Task 3; spec §5.6 H38, Table 11.1a row "Sealed
  // forecasts (85% dates)"): `programme_forecasts`, one row per closed work run (its wave boundary, `closingRunId` UNIQUE),
  // computed as of `asOf` from the statement it names (`statementId`, NULL when none stood) and replayable from `seed`;
  // `outcome` is `open` until the forecast lane scores it at `p85At`. Writers: `programmeFactsStore.ts#sealForecast` (the
  // INSERT, `ON CONFLICT DO NOTHING`) and `#scoreForecast` (`outcome` and `scoredAt` only, on an `open` row), each called
  // only by its arm of the forecast lane. NEW TABLE only: an older build at this `user_version` takes rule 3 and never
  // names it. Account organization D (#2958) landed 90, the Overlord's designation (#2950) 91, done tests A (#2964) 92 and the
  // programme's phases (#2974) 93, so this is 94 by position (the coordinator's standing renumber license, 2026-11-17);
  // whoever lands second renumbers. RE-MEASURE the slot (it must print 93 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE programme_forecasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT NOT NULL REFERENCES programs(slug),
    closingRunId INTEGER NOT NULL UNIQUE REFERENCES runs(id), sealedAt INTEGER NOT NULL, asOf INTEGER NOT NULL,
    statementId INTEGER REFERENCES programme_remaining(id), lo INTEGER, hi INTEGER, kind TEXT NOT NULL, reason TEXT,
    source TEXT, n INTEGER, seed INTEGER, medianAt INTEGER, p85At INTEGER, outcome TEXT NOT NULL DEFAULT 'open', scoredAt INTEGER
  );
  CREATE INDEX programme_forecasts_by_program ON programme_forecasts (program, id);
  `,

  // ── 95: user_version 94 -> 95 ─────────────────────────────────────────────
  // The drift, migration and inbound stores of the Linear hierarchy (design 2026-11-10 §7.2 to §7.5, wave 4, D-8183), one entry
  // for every table of the wave. `linear_drift_marks`: per workspace, the drift pass's watermark for each changed* kind (the
  // `updatedAt` that kind's read reached, one per kind so a change between two reads is never skipped; D-8723) and when it
  // last ran. `linear_drift_events`: one row per owned field found changed on a bound object (`bindingId` is
  // `linear_bindings.id`), whether ccrc put it back, and when it commented; `value` and `actor` hold LINEAR TEXT, read only
  // under `untrusted`, and `actor` is always the literal `not read` in this build (the changed* documents select no actor and
  // `ops.ts` is frozen; D-8703). `linear_migrations`: one row per team migration (`state` is a `MigrationState` word, `map` the
  // approved map, `itemId` the operator item that asks for it, `reportItemId` the report's), and `linear_migration_moves`: one
  // row per subject it moves, with the object before and after, unique per (migration, subject) so a re-run never doubles a move.
  // `linear_inbound`: an issue a person filed in a managed team, seen by the inbound sweep; `state` is `waiting | mailed |
  // handed | taken | placed | closed | raised` (`INBOUND_STATES`), `reason` a close's reason (with the refusal's marker when
  // ccrc gave the close up), `actedAt` when the close's Linear writes landed or were given up, and `itemId` the operator item a
  // `raise` made (the one fact that links a raised row to its answer); those three are D-8723's. `title` and `body` are the
  // reporter's LINEAR TEXT (read only under `untrusted`), kept, bounded by the plan's ticket bounds, so `plan triage upkeep`
  // and `plan take` make the ticket without calling Linear (D-8705).
  // `linear_sync_streaks` and `linear_probe_settled` (D-8723) persist the plan sync's D-8701 episode streaks and its settled-probe marks,
  // which wave 3 kept in process memory (its carried findings 1 and 6).
  //
  // NEW TABLES ONLY, rule 3: an older build opening a file at `user_version 95` warns, reads as-is, names none of them and
  // boots. The plan's number was 58; row revisions (#2965) took 87, renewal readings A (#2962) 88, remaining work A (#2951)
  // 89, account organization D (#2958) 90, designation A (#2950) 91, done tests A (#2964) 92 and the work map's phases
  // (#2974) 93 and forecasts A (#2987) 94, so this is 95, and it is renumbered at landing if another lands first (D-8673).
  // RE-MEASURE the slot before the PR and before merge (it must print 94 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE linear_drift_marks (workspaceId TEXT PRIMARY KEY, initiatives TEXT NOT NULL, projects TEXT NOT NULL,
    milestones TEXT NOT NULL, issues TEXT NOT NULL, passAt INTEGER NOT NULL);
  CREATE TABLE linear_drift_events (id INTEGER PRIMARY KEY AUTOINCREMENT, bindingId INTEGER NOT NULL, at INTEGER NOT NULL,
    field TEXT NOT NULL, value TEXT NOT NULL, actor TEXT NOT NULL, restored INTEGER NOT NULL, commentedAt INTEGER);
  CREATE TABLE linear_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, workspaceId TEXT NOT NULL, teamKey TEXT NOT NULL,
    state TEXT NOT NULL, map TEXT, itemId INTEGER, reportItemId INTEGER, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
    appliedAt INTEGER, putBackAt INTEGER);
  CREATE TABLE linear_migration_moves (id INTEGER PRIMARY KEY AUTOINCREMENT, migrationId INTEGER NOT NULL,
    subject TEXT NOT NULL, kind TEXT NOT NULL, linearId TEXT, identifier TEXT, before TEXT, after TEXT NOT NULL,
    appliedAt INTEGER, revertedAt INTEGER);
  CREATE UNIQUE INDEX linear_migration_moves_one ON linear_migration_moves(migrationId, subject);
  CREATE TABLE linear_inbound (linearId TEXT PRIMARY KEY, workspaceId TEXT NOT NULL, teamKey TEXT NOT NULL,
    identifier TEXT NOT NULL, title TEXT NOT NULL, body TEXT, seenAt INTEGER NOT NULL, mailedTo TEXT, mailedAt INTEGER,
    handedTo TEXT, reason TEXT, actedAt INTEGER, state TEXT NOT NULL, itemId INTEGER);
  CREATE TABLE linear_sync_streaks (key TEXT PRIMARY KEY, keyDigest TEXT NOT NULL, since INTEGER NOT NULL,
    lastFilledAt INTEGER NOT NULL, refills INTEGER NOT NULL);
  CREATE TABLE linear_probe_settled (workspaceId TEXT NOT NULL, program TEXT NOT NULL, PRIMARY KEY (workspaceId, program));
  `,

  // ── 96: user_version 95 -> 96 ─────────────────────────────────────────────
  // The designation row's actor (Overlord spec §3.6 H3, §7.4 C27; W1, plan `w1-gates.md` Task 3): its kind, issuer and
  // strength beside the subject `actor` and `pendingActor` already hold, read through `shared/overlord-identity.ts#readActorColumns`
  // and written by `overlordDesignationStore.ts`'s writers from one `RecordedActor`. The CHECK lists are the L0 maps' keys
  // (`designation-actor.test.ts` holds them). The defaults are MEASURED, not guessed: only the account gate's doors wrote
  // the row before this, so every row reads operator, account-gate, operator, and a pending actor standing is filled the same.
  // SIX COLUMNS on an existing table: an older build opening a file at `user_version 96` takes rule 3 (it warns, reads as-is
  // and migrates nothing), never names them, and its writers leave the pending three as they were. A standing attempt with
  // a half actor reads `unmeasured` (fail closed); an old-build clear of pendingId and pendingActor reads cleared even when
  // metadata remains. WM0 (#2974) took 93, forecasts A (#2987) took 94 and Linear hierarchy (#2982) took 95, so this takes 96. Sibling pieces add migrations too, so this
  // number is renumbered at landing. RE-MEASURE the slot before the PR and before merge (it must print 95 before this
  // entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE overlord_designation ADD COLUMN actorKind TEXT NOT NULL DEFAULT 'operator'
    CHECK (actorKind IN ('operator','session','server'));
  ALTER TABLE overlord_designation ADD COLUMN actorIssuer TEXT NOT NULL DEFAULT 'account-gate'
    CHECK (actorIssuer IN ('account-gate','session-cookie','attribution','server'));
  ALTER TABLE overlord_designation ADD COLUMN actorStrength TEXT NOT NULL DEFAULT 'operator'
    CHECK (actorStrength IN ('attributed','workload','operator'));
  ALTER TABLE overlord_designation ADD COLUMN pendingActorKind TEXT
    CHECK (pendingActorKind IS NULL OR pendingActorKind IN ('operator','session','server'));
  ALTER TABLE overlord_designation ADD COLUMN pendingActorIssuer TEXT
    CHECK (pendingActorIssuer IS NULL OR pendingActorIssuer IN ('account-gate','session-cookie','attribution','server'));
  ALTER TABLE overlord_designation ADD COLUMN pendingActorStrength TEXT
    CHECK (pendingActorStrength IS NULL OR pendingActorStrength IN ('attributed','workload','operator'));
  UPDATE overlord_designation SET pendingActorKind = 'operator', pendingActorIssuer = 'account-gate', pendingActorStrength = 'operator'
    WHERE pendingActor IS NOT NULL;
  `,

  // ── 97: user_version 96 -> 97 ─────────────────────────────────────────────
  // The renewal hand-offs (Overlord spec §3.3.9 C50, §3.3.11, Tables 11.1d and 11.1e; W1a, plan `w1a-renewal-handoffs.md`
  // Tasks 1, 3 and 4). `continuity_renew_requests`: the operator's Renew now, written only by `POST /api/sessions/:id/renew`
  // and read by the generations lane after its `renew-requests` cursor (`continuity_cursor`); `live` is whether the
  // `continuity` row was live at the press, and the lane never turns a shadow press into a due (ruling F1 on review 2312). `operator_marks`: the
  // `operator-at-programme` mark, its `at` written only by the console's prompt route; `operator_mark_quiet`: the mark's
  // observed quiet, written only by the generations lane, keyed on the `at` it was kept for (the coordinator's ruling F5 on
  // review 1902: a row of the lane's own, so the route and the lane never write one row, and a `quiet` kept for an older `at`
  // reads as none). `renewal_mode_settings`: the Setting "when soft renewals happen", ONE ROW, the `plain_memory_settings`
  // idiom, its `mode` read back through `isRenewalMode`, never cast, so NO CHECK; NO SEED ROW: no row reads as the spec's
  // default (`renewalModeOf`), and the door's write inserts it. NEW TABLES, nothing on an existing table: an older build
  // opening a file at `user_version 97` takes rule 3, never names them, and boots. Overlaps (#2949) landed 85, decision model A
  // (#2948) 86, row revisions (#2965) 87, renewal readings A (#2962) 88, remaining work A (#2951) 89, org D (#2958) 90, designation A (#2950) 91, done tests A (#2964) 92, the programme work map WM0 (#2974) 93, forecasts A (#2987) 94, Linear hierarchy W4 (#2982) 95 and gates A (#2993) 96, so this is 97 (the coordinator's word, 2026-11-18, mail 24004); others may hold 97 too, and the second to land renumbers on the coordinator's word.
  // RE-MEASURE the slot before merge (it must print 96 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_renew_requests (id INTEGER PRIMARY KEY, sessionId TEXT NOT NULL, actor TEXT NOT NULL, at INTEGER NOT NULL,
    live INTEGER NOT NULL CHECK (live IN (0, 1)));
  CREATE INDEX continuity_renew_requests_by_session ON continuity_renew_requests(sessionId, id);
  CREATE TABLE operator_marks (programme TEXT PRIMARY KEY, at INTEGER NOT NULL);
  CREATE TABLE operator_mark_quiet (programme TEXT PRIMARY KEY, at INTEGER NOT NULL, quiet TEXT NOT NULL);
  CREATE TABLE renewal_mode_settings (
    id        INTEGER PRIMARY KEY CHECK (id = 1),
    mode      TEXT    NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  `,

  // ── 98: user_version 97 -> 98 ────────────────────────────────────────────
  // The decision model's arming, host and lines (Overlord spec §3.7 H6, Table 11.1a and 11.1d; W2, plan `w2-decision-model.md`
  // Task 6). `decision_rows`, each row's switch (`off`, `shadow`, `armed`), its daily ceiling, an armed gate's line and the
  // server's hold: in `OVERLORD_AUTHORITY_TABLES`, so it is NEVER SEEDED (a row with no journal head reads `missing` at boot
  // and rolls authority back); an absent row reads `DECISION_ROW_DEFAULT`, and the first move inserts it, journal record
  // first. `decision_host`, the one host (kind, endpoint, origin, model id; the key itself is in the `.server` slot, never
  // here). `decision_lines`, every admitted line, newest per row and key current, with its canary and its anchors' baseline.
  // ONE writer each, in `decisionModelStore.ts`: `moveDecisionRowInTx`, `setDecisionHostInTx`, and `admitDecisionLine` with
  // `recordCanary` for the canary columns. NEW TABLES only: an older build at this `user_version` takes rule 3 and never names
  // them (Table 11.1a, "Ignores them"). Account organization D (#2958) landed 90, designation A (#2950) 91, done tests A (#2964) 92, the
  // programme work map WM0 (#2974) 93, forecasts A (#2987) 94, Linear hierarchy W4 (#2982) 95, gates A (#2993) 96 and
  // handoffs (#2934) 97, so this is 98 by position (the coordinator's standing license, 2026-11-17; renumbered at the landing
  // merge). RE-MEASURE the slot before the PR and before merge (it must print 97 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE decision_rows (row TEXT PRIMARY KEY, mode TEXT NOT NULL CHECK (mode IN ('off', 'shadow', 'armed')),
    ceiling INTEGER NOT NULL, armedLineId INTEGER, armedLineValue REAL, heldCause TEXT, heldAt INTEGER,
    updatedAt INTEGER NOT NULL, actor TEXT NOT NULL);
  CREATE TABLE decision_host (id INTEGER PRIMARY KEY CHECK (id = 1), kind TEXT NOT NULL, endpoint TEXT NOT NULL,
    origin TEXT NOT NULL, modelId TEXT NOT NULL, keySetAt INTEGER, updatedAt INTEGER NOT NULL, actor TEXT NOT NULL);
  CREATE TABLE decision_lines (id INTEGER PRIMARY KEY, row TEXT NOT NULL, revision TEXT NOT NULL, hostKind TEXT NOT NULL,
    origin TEXT NOT NULL, modelId TEXT NOT NULL, line REAL NOT NULL, labelled INTEGER NOT NULL, errors INTEGER NOT NULL,
    bound REAL NOT NULL, canaryExpected INTEGER NOT NULL, canaryAsked INTEGER NOT NULL DEFAULT 0,
    canaryCrossed INTEGER NOT NULL DEFAULT 0, baseline TEXT NOT NULL, admittedAt INTEGER NOT NULL);
  CREATE INDEX decision_lines_by_key ON decision_lines (row, hostKind, origin, modelId, revision, id);
  `,

  // ── 99: user_version 98 -> 99 ─────────────────────────────────────────────
  // The Overlord's ladder (spec §7.5, H25; W1, plan `w1-ladder.md` Task 2): `overlord_ladder`, the operator's rung (one row, none
  // seeded: an absent row reads `chat`), and `overlord_latches`, one row per latch with its cause and cap (a cleared row stays as
  // history; one cause has at most one standing row). The rung words carry no CHECK: `shared/overlord-ladder.ts#RUNGS` is their one
  // home. One writer each, named in `overlordLadderStore.ts`. NEW TABLES ONLY, nothing on an existing table: an older build opening
  // a file at `user_version 99` takes rule 3, never names them. The slot is POSITIONAL, so it is renumbered at landing on the
  // coordinator's word, as sibling W1 pieces add migrations too. RE-MEASURE the slot before the PR and before merge (it must print
  // 98 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_ladder (
    id             INTEGER PRIMARY KEY CHECK (id = 1),
    operatorRung   TEXT NOT NULL,
    actor          TEXT NOT NULL,
    updatedAt      INTEGER NOT NULL,
    recordSequence INTEGER,
    recordFrom     TEXT,
    narrowedAt     INTEGER,
    CHECK ((recordSequence IS NULL) OR (recordFrom IS NULL))
  );
  CREATE TABLE overlord_latches (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    cause          TEXT NOT NULL,
    cap            TEXT NOT NULL,
    detail         TEXT NOT NULL,
    raisedAt       INTEGER NOT NULL,
    raisedBy       TEXT NOT NULL,
    raiseSequence  INTEGER,
    clearedAt      INTEGER, clearedBy TEXT, clearSequence INTEGER,
    CHECK ((clearedAt IS NULL) = (clearedBy IS NULL)),
    CHECK ((clearedAt IS NULL) = (clearSequence IS NULL))
  );
  CREATE UNIQUE INDEX overlord_latches_standing ON overlord_latches(cause) WHERE clearedAt IS NULL;
  `,

  // ── 100: user_version 99 -> 100 ───────────────────────────────────────────
  // The replay quiz's record path (Overlord W1a, plan `2026-11-17-overlord-quiz-record.md` Task 7, §5; slug
  // quiz-run-pending-until-confirmed): `continuity_quiz_runs` gains the run's state, the single-arm report's counts, its mode
  // and the interval's method, and the operator's ruling. `continuity/quizStore.ts#insertQuizRun` (the one inserter, from the
  // record door) writes `pending` with no baseline; `continuity/quizStore.ts#ruleQuizRun` is the ONE writer of `state`,
  // `ruledAt`, `ruledBy` and `baseline`. An existing row reads `confirmed` (none exist live: the record door never shipped
  // before this entry), and the new count columns are NULL on it.
  // COLUMNS ON AN EXISTING TABLE, nullable or defaulted: an older build opening a file at `user_version 100` takes rule 3 (it
  // warns, reads as-is and migrates nothing), never names them, and boots. Its `quizBaselineRead` reads `baseline = 1` alone,
  // and a pending row carries 0 there, so it still never counts an unconfirmed run. Done tests A (#2964) landed 92, the
  // programme's phases (#2974) 93, forecasts A (#2987) 94, the Linear hierarchy's wave 4 (#2982) 95, gates A (#2993) 96,
  // the renewal hand-offs (#2934) 97, decision model B (#2990) 98 and the ladder (#2994) 99, so this is 100 by position
  // (the coordinator's standing renumber license); whoever lands second renumbers.
  // RE-MEASURE the slot before the PR and before merge (it must print 99 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE continuity_quiz_runs ADD COLUMN state TEXT NOT NULL DEFAULT 'confirmed';   -- pending | confirmed | discarded
  ALTER TABLE continuity_quiz_runs ADD COLUMN ruledAt INTEGER;      -- wall ms of the operator's confirm or discard
  ALTER TABLE continuity_quiz_runs ADD COLUMN ruledBy TEXT;         -- the operator's device actor
  ALTER TABLE continuity_quiz_runs ADD COLUMN answered INTEGER;
  ALTER TABLE continuity_quiz_runs ADD COLUMN correct INTEGER;
  ALTER TABLE continuity_quiz_runs ADD COLUMN runFailed INTEGER;
  ALTER TABLE continuity_quiz_runs ADD COLUMN absent INTEGER;
  ALTER TABLE continuity_quiz_runs ADD COLUMN arm TEXT;             -- treatment: recall on, the one arm run
  ALTER TABLE continuity_quiz_runs ADD COLUMN settingsMode TEXT;    -- restricted | fallback
  ALTER TABLE continuity_quiz_runs ADD COLUMN pilot TEXT;           -- skipped-by-ruling
  ALTER TABLE continuity_quiz_runs ADD COLUMN ci INTEGER;
  ALTER TABLE continuity_quiz_runs ADD COLUMN method TEXT;
  ALTER TABLE continuity_quiz_runs ADD COLUMN bootstrapB INTEGER;
  ALTER TABLE continuity_quiz_runs ADD COLUMN inputs TEXT;          -- the report's four input shas, a JSON object
  `,

  // ── 101: user_version 100 -> 101 ──────────────────────────────────────────
  // Health changes and what each run cost (Overlord W2 forecasts B, plan `w2-forecasts-health.md` Task 7; spec §5.6 H38).
  // `programme_health`: append-only, one row per change of a programme's health word, with its evidence (JSON); `noticed`
  // is 1 on a row whose worse word recorded a record-only notice, so the lane records at most one per programme and word
  // a day. `run_spend`: one row per closed run, `measured` (a fresh reading inside the run's window), `absent` or
  // `outside`; `startCost` stays NULL (cost restarts at the wave's /clear, the coordinator's ruling on Step 1). Writers:
  // `programmeFactsStore.ts#appendHealth` and `#recordRunSpend` (`ON CONFLICT DO NOTHING`), each called only by its arm
  // of the forecast lane. `runs.dispatchConversation` (fix round 1, F3): the registry's conversation id the run was
  // dispatched into, after its `/clear`; NULL when the dispatch could not measure it (a spend reading then counts
  // `outside`). Its one writer is the dispatch write, `CoordStore#dispatchRun`. NEW TABLES and one nullable column: an
  // older build at this `user_version` takes rule 3 and never names them.
  // Forecasts A (#2987) landed 94, the Linear hierarchy's wave 4 (#2982) 95, gates A (#2993) 96, the renewal hand-offs
  // (#2934) 97, decision model B (#2990) 98, the ladder (#2994) 99 and the quiz record (#2991) 100, so this is 101 by
  // position; whoever lands second renumbers. RE-MEASURE the slot (it must print 100 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE programme_health (
    id INTEGER PRIMARY KEY AUTOINCREMENT, program TEXT NOT NULL REFERENCES programs(slug), at INTEGER NOT NULL,
    word TEXT NOT NULL, evidence TEXT NOT NULL, noticed INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX programme_health_by_program ON programme_health (program, id);
  CREATE TABLE run_spend (
    runId INTEGER PRIMARY KEY REFERENCES runs(id), at INTEGER NOT NULL, state TEXT NOT NULL, cost REAL, class TEXT,
    readAt INTEGER, startCost REAL
  );
  ALTER TABLE runs ADD COLUMN dispatchConversation TEXT;
  `,

  // ── 102: user_version 101 -> 102 ──────────────────────────────────────────
  // The stale deny digest (Overlord approvals PR 0, plan 2026-11-18-overlord-approvals.md §3.2.1; the coordinator's
  // plan-review ruling F5, 2026-11-18). `approvals.denyCurrent`: 1 when the child's deny digest was the managed deny
  // file's current one at mint, 0 when the installer's digest history named it instead (a child spawned under an older
  // deny file, which a running Claude Code never re-reads). The row's `class` stays the classifier's; the rule door
  // refuses an allow on a 0 row (`approvalAllowRefusal`), while a deny or a hand-over stays open. ONE writer, the store's
  // `insertApproval`, called by the raise.
  // ONE ADDITIVE COLUMN with a constant default and a CHECK, and nothing else: an older build opening a file at this
  // `user_version` takes rule 3 (it warns, reads as-is and migrates nothing), never names the column, and its inserts
  // store 1. Its rule door does not read the column, but a rollback is a restart, which empties the held inputs, so it
  // refuses a 0 row's allow `guard-escalate` (the PR's note says so). The slot is the next free one by position: the quiz record (#2991) took
  // 100 and forecasts B (#3003) 101, so this is 102, and the landing merge renumbers by position (the coordinator's word, 2026-11-18). RE-MEASURE the slot before merge:
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE approvals ADD COLUMN denyCurrent INTEGER NOT NULL DEFAULT 1 CHECK (denyCurrent IN (0, 1));
  `,

  // ── 103: user_version 102 -> 103 ──────────────────────────────────────────
  // The door process's act key (Overlord spec §3.3.11 H12 "The fence", Table 11.1a's row `continuity_generations`; W1, plan
  // `w1-door-process.md` Task 1). `continuity_act_keys`, one row per generation, ever: the launch nonce's sha256 (UNIQUE, so a
  // nonce binds at most one generation) and the key's sha256, never the key. THREE WRITERS, ONE ROW, in
  // `server/src/continuity/actKeyStore.ts`: `issueActKey` (the row), `noteRefusedClaim` (`claimsRefused`, `lastRefusedAt`) and
  // `advanceActCounter` (`counter`, only upward). `continuity_starts.doorNonceSha256`: the hash the spawn bound to a start,
  // written by `insertStart` alone; null for an older hook's start, which binds no nonce. A NEW TABLE and a NULLABLE COLUMN: an
  // older build at this `user_version` takes rule 3, never names the table, and its `insertStart` names its columns, so the
  // column reads null. The ladder (#2994) landed 99, the quiz record (#2991) 100,
  // forecasts B (#3003) 101 and approvals PR 0 (#3045) 102 first, so this is 103 by position (the coordinator's brief,
  // 2026-11-18).
  // RE-MEASURE the slot before the PR and before merge (it must print 102 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE continuity_act_keys (generationId INTEGER PRIMARY KEY, nonceSha256 TEXT NOT NULL UNIQUE, keySha256 TEXT NOT NULL,
    issuedAt INTEGER NOT NULL, counter INTEGER NOT NULL DEFAULT 0, claimsRefused INTEGER NOT NULL DEFAULT 0, lastRefusedAt INTEGER);
  ALTER TABLE continuity_starts ADD COLUMN doorNonceSha256 TEXT;
  `,
  // ── 104: user_version 103 -> 104 ─────────────────────────────────────────
  // The approval census (approvals plan 2026-11-18, §3.1, Tasks 1.3 and 1.4): `approval_census`, one row per permission
  // prompt that leaves no approvals row (Table 2a's paths 1, 2, 6 and 7, and `unmeasured` with its `why` for a prompt
  // the census cannot place), written ONLY by the questions owner's census
  // (`approvalCensusStore.ts#insertCensusRow`, through `coord/questions.ts`) the first time it sees the prompt, keyed by
  // the session and the sighting so a repeat sighting writes none (`approval_census_one_per_sighting`). `summary` is the
  // envelope's summary through the egress masker and the redactor, cleared at `APPROVAL_INPUT_RETENTION_DAYS` as an
  // approvals row's input is. Two facts each minted approvals row keeps from mint, never an operand: `commandWords` (the
  // classifier's statement list's command words, JSON, NULL when it cannot list them) and `literalInRoot` (0 or 1). And
  // `push_outbox.pushSource`, the approval push's source (`approval:<n>` or `census:<n>`), written by the unbound insert.
  // NEW TABLE AND THREE NULLABLE COLUMNS: an older build opening a file at `user_version 104` takes rule 3 and boots, its
  // inserts naming none of them. The slot is POSITIONAL, renumbered at this PR's landing merge on the coordinator's word
  // (quiz PR 2, #2991, landed 100; forecasts B, #3003, landed 101; approvals PR 0, #3045, landed 102; door A1, #3035, landed 103; the Linear follow-up
  // (#3021) takes 105 by the coordinators' agreement). RE-MEASURE the slot before the PR and before merge (it
  // must print 103 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE approval_census (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sessionId   TEXT    NOT NULL,
    sightingKey TEXT    NOT NULL,
    path        TEXT    NOT NULL,
    why         TEXT,
    route       TEXT,
    thread      TEXT    CHECK (thread IS NULL OR thread IN ('main', 'subagent')),
    tool        TEXT,
    summary     TEXT,
    runId       INTEGER,
    seenAt      INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX approval_census_one_per_sighting ON approval_census(sessionId, sightingKey);
  CREATE INDEX approval_census_by_time ON approval_census(seenAt);
  ALTER TABLE approvals ADD COLUMN commandWords TEXT;
  ALTER TABLE approvals ADD COLUMN literalInRoot INTEGER CHECK (literalInRoot IS NULL OR literalInRoot IN (0, 1));
  ALTER TABLE push_outbox ADD COLUMN pushSource TEXT;
  `,

  // ── 105: user_version 104 -> 105 ──────────────────────────────────────────
  // The mail idempotency key (Overlord wave 164, note `docs/superpowers/programs/overlord/mail-idempotency-key.md`).
  // `mail.clientKey`: the optional key a sender named on `POST /api/mail`, so a retried send answers the mail it already
  // made (`coord/mailKey.ts#mailKeyVerdict`). `mail_client_key_once` makes "one mail per (`fromId`, `clientKey`)" a fact of the
  // database as well as of the route. `mail.inReplyTo`: the delivery id the send named, as sent, which the key compares
  // (review 2725 F1); NULL when it named none. One writer for both, `insertMail`, from the mail ingress only. NULL = no key,
  // which is every row written before this entry and every send that names none.
  // TWO NULLABLE COLUMNS ON AN EXISTING TABLE AND ONE PARTIAL INDEX, nothing else: an older build opening a file at this
  // `user_version` takes rule 3 (it warns, reads as-is and migrates nothing); its INSERT names its columns and never these,
  // so a row it writes carries no key, and the index admits any number of those. The slot is the next free one by
  // position: door A1 (#3035) landed 103 and approvals PR 1 (#3043) 104, so this is 105, which the Linear follow-up (#3021)
  // was promised too; whoever lands second renumbers (the coordinator's standing license). RE-MEASURE the slot before merge
  // (it must print 104 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE mail ADD COLUMN clientKey TEXT;
  ALTER TABLE mail ADD COLUMN inReplyTo INTEGER;
  CREATE UNIQUE INDEX mail_client_key_once ON mail(fromId, clientKey) WHERE clientKey IS NOT NULL;
  `,

  // ── 106: user_version 105 -> 106 ──────────────────────────────────────────
  // A ticket's done time and evidence (programme work map WM1, D-8727; spec 2026-11-16 §4.1, D11): `plan_tickets.doneAt`
  // and `doneEvidence`, JSON `{ runId }` or `{ pr }`. Written by `planStore.ts` alone (the done arm of `onRunAdvancedInTx`
  // and `markTicketDone`), and by this migration's back-fill: every `done` ticket that names a run gets `{ runId }` from
  // it and `doneAt` from that run's `closedAt` (NULL when the run has none). Measured on main before this entry: the done
  // arm is the only writer of `done` and leaves `runId` set, so every done ticket names its done run (review 2268 F1).
  // The JSON is spelled as `JSON.stringify({ runId })` spells it. TWO NULLABLE COLUMNS on an existing table: an older
  // build opening a file at `user_version 106` takes rule 3, never names them, and its done arm leaves them NULL, which
  // the work map reads as "no evidence stored". WM0 (#2974) took 93, main reached 102 with the approvals PR 0's
  // denyCurrent, the door process A1 (#3035) took 103, the approval census (#3043) 104 and the mail idempotency key
  // (#3056) 105, so this is 106 by position at WM1's fourth merge of main (c5b4d587c); whoever lands second renumbers.
  // RE-MEASURE the slot before the PR and before merge (it must print 105 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE plan_tickets ADD COLUMN doneAt INTEGER;      -- when the ticket was done; NULL is unknown or not done
  ALTER TABLE plan_tickets ADD COLUMN doneEvidence TEXT;   -- {"runId":n} or {"pr":n}; NULL is none stored
  UPDATE plan_tickets SET doneEvidence = '{"runId":' || runId || '}',
    doneAt = (SELECT r.closedAt FROM runs r WHERE r.id = plan_tickets.runId)
    WHERE state = 'done' AND runId IS NOT NULL;
  `,

  // ── 107: user_version 106 -> 107 ──────────────────────────────────────────
  // The Linear hierarchy's wave 4 follow-ups (D-8183, D-8734 drift-cursor-and-return-tables), one entry for both tables.
  // `linear_drift_cursors`: per workspace and changed* kind, a sweep that reached the drift pass's page cap and goes on at the next
  // pass (review 2408 F3): `since` is the watermark the sweep reads from (it stays put until the sweep ends), `after` Linear's page
  // cursor to go on from, `newest` the newest `updatedAt` the sweep has read so far, and `startedAt` when it began (ccrc's clock:
  // a finished sweep never moves the watermark past its start less a margin, so a change made while it walked is read again). A
  // row is the sweep in progress; a finished sweep deletes it. `linear_inbound_notes`: what the owner's next mail about a `waiting`
  // inbound issue must say beyond the first mail, one row per issue, kept while its row is `waiting`: the inbound lane deletes it in
  // the transaction that mails it to a live owner, and any other move of the row out of `waiting` (a triage, a take, a retire)
  // deletes it in that move's own transaction: `kind` `returned` is a coordinator's `plan take` return made while the team had no live
  // Linear owner (review 2443 A3; `program` the returning programme, `note` its note, masked as the return mail carries it), and
  // `reopened` an issue Linear reopened after its row was retired (D-8735; `program` and `note` null). `at` is when, and it is
  // in that mail's subject, so no mail of an earlier round dedupes it away. (`linear_inbound.state` also takes `retired` from this
  // build, D-8735: a word in a TEXT column, no schema change, and an older build reads such a row as a state none of its sweeps
  // select.) `linear_inbound.retiredWhy` (review 2457 F4, D-8735): why a `retired` row left the lane (`completed`, `canceled`,
  // `ccrc-own` or `moved-out`), null on every other row; a reopen clears it. It is a word ccrc decides, never text of the issue.
  //
  // ADDITIVE ONLY, rule 3: an older build opening a file at `user_version 107` warns, reads as-is, names none of these and boots
  // (its writers name their columns, so the nullable `retiredWhy` stays null under them).
  // Measured on main at build time (D-8673): main ended at 95; Overlord gates A (#2993) landed first and took 96, and the
  // renewal hand-offs (#2934) took 97, the decision model B (#2990) took 98, the Overlord's ladder (#2994) took 99, the quiz
  // record (#2991) took 100, the health changes (#3003) took 101, approvals PR 0 (#3045) took 102, door A1 (#3035)
  // took 103, approvals PR 1 (#3043) took 104, the mail idempotency key (#3056) took 105 and the plan's done evidence
  // (#2997) took 106, so this, the twelfth lander, takes 107. RE-MEASURE the slot before the PR and before merge (it must
  // print 106 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE linear_drift_cursors (workspaceId TEXT NOT NULL, kind TEXT NOT NULL, since TEXT NOT NULL, after TEXT NOT NULL,
    newest TEXT, startedAt INTEGER NOT NULL, PRIMARY KEY (workspaceId, kind));
  CREATE TABLE linear_inbound_notes (linearId TEXT PRIMARY KEY, kind TEXT NOT NULL, program TEXT, note TEXT, at INTEGER NOT NULL);
  ALTER TABLE linear_inbound ADD COLUMN retiredWhy TEXT;
  `,

  // ── 108: user_version 107 -> 108 ──────────────────────────────────────────
  // Urgent mail (mid-turn mail PR 2, plan `docs/superpowers/plans/2026-11-19-mid-turn-mail.md` Task 2.2, P1).
  // `mail.urgentAs`: the sender's role for an urgent mail, `coordinator` or `overlord`, decided by
  // `coord/urgentMail.ts#urgentSenderVerdict` and written once by `insertMail`, its one writer, from the mail ingress only.
  // NULL = not urgent, which is every row written before this entry and every send that does not ask. Stored as the role
  // rather than a boolean, so a later designation or a closed run never changes what an old mail says. `mail_urgent` is
  // a partial index over the urgent rows only, so the hold's read (`urgentHolds`) and the one-outstanding test scan them
  // and not the whole table.
  // ONE NULLABLE COLUMN AND ONE PARTIAL INDEX: an older build opening a file at this `user_version` takes rule 3 (it warns,
  // reads as-is and migrates nothing); its INSERT names its columns and never this one, so a row it writes is not urgent.
  // The slot is POSITIONAL: the mail idempotency key (#3056) landed 105, the work map's done evidence (#2997) 106 and the
  // Linear wave 4 follow-ups (#3021) 107 first, so this is 108; whoever lands second renumbers (the coordinator's standing
  // license). RE-MEASURE the slot before merge (it must print 107 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE mail ADD COLUMN urgentAs TEXT CHECK (urgentAs IS NULL OR urgentAs IN ('coordinator', 'overlord'));
  CREATE INDEX mail_urgent ON mail(urgentAs) WHERE urgentAs IS NOT NULL;
  `,

  // ── 109: user_version 108 -> 109 ──────────────────────────────────────────
  // The gate's fence refusals (Overlord W1 gates B, plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-gates.md` Task 5,
  // slug witness-after-the-fence): a refused `stale-generation` write at an Overlord door, recorded as a counted fact for a
  // later cause row, since a forger without the act key never reaches the witness. `why` is the fence's reason word
  // (no-live-generation, generation-mismatch, key-unissued, key-mismatch, no-key, fork, ended); `generationId` is NULL when
  // no live generation was read. One writer, `overlordGateStore.ts#recordFenceRefusal`, which prunes rows older than 30
  // days in the same transaction. The act key is never a column. ONE NEW TABLE AND ITS INDEX, nothing else: an older build
  // opening a file at this `user_version` takes rule 3 and never names the table. The slot is the next free one by
  // position: WM1 (#2997) took 106 the Linear wave 4 follow-ups (#3021) 107 and the mid-turn mail PR 2 (#3073) 108, so this is 109; whoever lands second renumbers (the coordinator's standing license).
  `
  CREATE TABLE overlord_fence_refusals (
    id           INTEGER PRIMARY KEY,
    sessionId    TEXT    NOT NULL,
    generationId INTEGER,
    door         TEXT    NOT NULL,
    why          TEXT    NOT NULL,
    at           INTEGER NOT NULL
  );
  CREATE INDEX overlord_fence_refusals_by_session ON overlord_fence_refusals (sessionId, at);
  `,

  // ── 110: user_version 109 -> 110 ──────────────────────────────────────────
  // The session hook's reports and the witness checks (Overlord W1 door process B1, plan
  // `docs/superpowers/plans/2026-11-14-overlord-w1/w1-door-process.md` Task 7). `continuity_hook_reports`: what the hook says
  // its session did (a door tool call's witness, a reader's start and stop, a quiet turn's end clearing the readers, a model
  // switch), one row a report; `receivedAt` is the server's clock and the one every window reads, `at` the hook's own. One
  // writer, `hookReportStore.ts#insertHookReport`, which prunes its own rows past their keep (witness 24 h, the rest 7 days) in
  // the same transaction. `picked-up` is never a row: it moves the operator's message. Its id is AUTOINCREMENT, so a pruned
  // witness's id is never handed to a new one, whose check would then read `used` (review 2870 F2). `continuity_witness_checks`:
  // gates B's check of a witness (Task 9), written by `recordWitnessCheck`; its `witnessId` is UNIQUE so a witness is used once.
  // TWO NEW TABLES AND ONE INDEX, nothing else: an older build opening a file at this `user_version` takes rule 3 and never names
  // them. The slot is the next free one by position (after 109); whoever lands second renumbers (the standing license).
  `
  CREATE TABLE continuity_hook_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, sessionId TEXT NOT NULL, kind TEXT NOT NULL, key TEXT,
    agentId TEXT, detail TEXT, at INTEGER NOT NULL, receivedAt INTEGER NOT NULL);
  CREATE INDEX continuity_hook_reports_by_key ON continuity_hook_reports (sessionId, kind, key, receivedAt);
  CREATE TABLE continuity_witness_checks (id INTEGER PRIMARY KEY, sessionId TEXT NOT NULL, generationId INTEGER NOT NULL, witnessKey TEXT,
    witnessId INTEGER UNIQUE, outcome TEXT NOT NULL, why TEXT, at INTEGER NOT NULL);
  `,

  // ── 111: user_version 110 -> 111 ──────────────────────────────────────────
  // The waiting workers' sleep (waiting workers spec 2026-11-19, Part 2; D-8790): the seed row `working-idle-sleep` =
  // `shadow` adds the case's switch to the Shadow lanes card. Shadow, the run-done sleep lane logs a dispatched worker on a
  // `working` run that it would put to sleep, and acts on nothing; only `live`, set by the operator at
  // `POST /api/coord/lane-arm`, puts it to sleep and mails its coordinator. The merge arms nothing.
  //
  // ONE SEED ROW, nothing else, and `OR IGNORE`: a file that already carries the row (a database rolled back below this
  // entry with its rows kept, as a test rebuilds one) keeps the stored choice and migrates, where a plain INSERT would
  // refuse to start on the lane's primary key. An older build opening a file at this entry's version takes rule 3 (it
  // warns, reads as-is and migrates nothing), reads the `working-idle-sleep` lane-arm row as no lane it knows, and boots. Every earlier entry
  // is frozen. This is the next free slot by position on `main`; door B1 took 110 first, so this entry moved up to
  // 111; approvals PR 3 builds on the slots after 110 too, so whoever lands second moves up. RE-MEASURE the slot before
  // the PR and before merge (it must print the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('working-idle-sleep', 'shadow', 0);
  `,

  // ── 112: user_version 111 -> 112 ──────────────────────────────────────────
  // The dispatch cap counts only working workers (waiting workers spec 2026-11-19, Part 3; D-8792): the seed row
  // `cap-counts-working` = `shadow` adds the cap's switch to the Shadow lanes card. Shadow, the cap counts every active run
  // as before and the caps view reports how many have a worker measured waiting; only `live`, set by the operator at
  // `POST /api/coord/lane-arm`, leaves those runs out of the count. The merge arms nothing, and shadow is its off switch.
  //
  // `OR IGNORE`: a file that already holds the row (a replay over a database rolled back one version, as
  // decision-model-records.test.ts does) keeps the operator's choice, and the entry is a no-op there rather than a refusal.
  //
  // ONE SEED ROW, nothing else: an older build opening a file at this entry's version takes rule 3 (it warns, reads as-is
  // and migrates nothing), reads the `cap-counts-working` lane-arm row as no lane it knows, and boots. Every earlier entry
  // is frozen. This is the next free slot by position on `main`: door B1 took 110 and capacity Task 2 took 111 first, so this
  // entry moved up to 112; approvals PR 3 builds on the slots after 111 too, so whoever lands second moves up (the
  // coordinator's standing license). RE-MEASURE the slot before
  // the PR and before merge (it must print the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('cap-counts-working', 'shadow', 0);
  `,

  // ── 113: user_version 112 -> 113 ──────────────────────────────────────────
  // The admission wait (D-6095, fleet-capacity W1-4): a coordinator whose dispatch, or send-back of a parked run, the
  // concurrency cap refused is mailed when the cap has room again. `admissionWaitSince` is the OLDEST refusal and only
  // orders the queue; `lastRefusedAt` is the newest refusal and re-arms the wake; `admissionWokenAt` is when the
  // `admissionWake` lane last mailed for it. The writers are `CoordStore`'s `stampAdmissionWait` (the first two),
  // `markAdmissionWoken` (the third) and `clearAdmissionWait`, which `advanceInner` calls on every state move, so a
  // dispatched, sent-back, closed or abandoned run is never mailed.
  //
  // THREE NULLABLE COLUMNS, NOTHING ELSE (no NOT NULL, no CHECK): an older build opening a file at this `user_version`
  // takes rule 3 (it warns, reads as-is and migrates nothing), never names them, and boots. Every earlier entry is frozen.
  // The slot is POSITIONAL: the next free one after capacity Task 3's seed (112), which this branch stacks on; door B1 took
  // 110 and capacity Task 2 took 111 (the stack took 52, the draft 107, and this entry 111 before them); whoever lands
  // second renumbers (the coordinator's standing license).
  // RE-MEASURE the slot before the PR and before merge (with Task 3 landed it must print 112 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN admissionWaitSince INTEGER;
  ALTER TABLE runs ADD COLUMN lastRefusedAt INTEGER;
  ALTER TABLE runs ADD COLUMN admissionWokenAt INTEGER;
  `,

  // ── 114: user_version 113 -> 114 ──────────────────────────────────────────
  // The per-team migration's own facts (Linear hierarchy design 2026-11-10 §10, wave 7, D-8186, D-8800), four nullable columns on
  // `linear_migrations` (migration 95's table, which no build before this one writes): `project`, the ccrc project whose team
  // this migration reshapes (its Linear owner proposes the map, and the console's row reads its state); `report`, what the report
  // lists beyond the move rows, as JSON (issues skipped as changed, issues of a live programme still waiting, and after put back
  // the issues that moved since and the milestones left under their canceled project); `putBackAskedAt`, when the operator asked
  // for put back (the migration lane runs it, never the act); `reportDoneAt`, when the operator closed the report (the next team
  // may start only then, §10.2). One writer, `planStore.ts#setMigration`. FOUR NULLABLE COLUMNS AND NOTHING ELSE: an older build
  // opening a file at this `user_version` takes rule 3 and never names them. The slot is the next free one by position: the
  // admission wait's columns (113) are the last on main, so this is 114, renumbered at landing if another lands first (D-8673).
  // RE-MEASURE the slot before the PR and before merge (it must print 113 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE linear_migrations ADD COLUMN project TEXT;
  ALTER TABLE linear_migrations ADD COLUMN report TEXT;
  ALTER TABLE linear_migrations ADD COLUMN putBackAskedAt INTEGER;
  ALTER TABLE linear_migrations ADD COLUMN reportDoneAt INTEGER;
  `,

  // ── 115: user_version 114 -> 115 ──────────────────────────────────────────
  // The park (approvals plan 2026-11-18, §3.3; approvals PR 3). Four nullable columns on `approvals`, kept from mint or
  // written once: `parkWord` (`live`, `shadow` or `capped`, decided at mint and stored, F1; NULL on a row minted before this
  // build or released at mint), `parkKey` (the key a retry repeats: the child's registry id, the run and the sha256 of the
  // canonical `[tool_name, cwd, tool_input]`), `fetchedAt` (the ruling read's first serve of a ruling, F8-c) and `wouldPark`
  // (the shadow's record, 1 when a `shadow` row lapsed where a `live` one would have parked). `approval_parks`, one row per
  // key, written only through `approvalParkStore.ts` from the questions owner: the slots its `live` rows reserve at mint
  // (at most three), its retries, its first park and horizon (`state` `open` or `void`), a principal's ruling and its one
  // use (`rulingUses` 0 or 1), and the coordinator's verdicts on the key (F3). The Shadow lanes card's `approval-park` row,
  // seeded `shadow`, gated in this build until PR 3v (`lane-arm.ts`).
  // ADDITIVE ONLY, rule 3: an older build opening a file at this version warns, reads as-is, names none of these and boots;
  // it reads a `parked` row's state as `unknown`, which it never writes and never rules.
  // The slot is POSITIONAL and the coordinator's: urgent mail (#3073) landed 108, Overlord gates B (#3076) 109, door
  // process B1 (#3099) 110, the waiting workers' sleep (#3101) 111, the dispatch cap's switch (#3103) 112, capacity Task 4
  // (#3117) 113 and the per-team Linear migration (#3109) 114 first, so this is 115. RE-MEASURE the slot before merge (it
  // must print 114 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE approvals ADD COLUMN parkWord TEXT;
  ALTER TABLE approvals ADD COLUMN parkKey TEXT;
  ALTER TABLE approvals ADD COLUMN fetchedAt INTEGER;
  ALTER TABLE approvals ADD COLUMN wouldPark INTEGER;
  CREATE INDEX approvals_by_park_key ON approvals(parkKey) WHERE parkKey IS NOT NULL;
  CREATE TABLE approval_parks (
    parkKey TEXT PRIMARY KEY, childId TEXT NOT NULL, runId INTEGER NOT NULL,
    slots INTEGER NOT NULL DEFAULT 0, retries INTEGER NOT NULL DEFAULT 0,
    firstRowId INTEGER, parkedAt INTEGER, horizon INTEGER, state TEXT NOT NULL DEFAULT 'open',
    rulingVerdict TEXT, rulingAuthority TEXT, rulingBy TEXT, rulingReason TEXT, rulingClass TEXT, rulingRowId INTEGER,
    rulingAt INTEGER, rulingUses INTEGER NOT NULL DEFAULT 0,
    coordDeclined INTEGER NOT NULL DEFAULT 0, coordDenied INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL
  );
  CREATE INDEX approval_parks_by_horizon ON approval_parks(horizon);
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('approval-park', 'shadow', 0);
  `,

  // ── 116: user_version 115 -> 116 ──────────────────────────────────────────
  // The project row names its Linear workspace and carries two linking facts (Linear hierarchy wave 8, D-8808 and D-8809,
  // plan Tasks 8.1, 8.4 and 8.5), three columns on `project_linking`: `teamWorkspace` is the slot id (a workspace id) the
  // row's team key resolves in, so a key two connected workspaces share never answers `team-ambiguous` for the project (NULL:
  // none set, the key resolves as before); `teamSuggestions` holds the coordinators' suggestions; `teamCallId` names the call
  // that recorded the Overlord's link. THREE NULLABLE COLUMNS, no default, nothing else: an older build opening a file at this
  // `user_version` takes rule 3 and never names them. This is the next free slot by position on `main`: door B1 took 110, the
  // waiting workers' sleep 111, the cap-counts-working seed 112, the admission wait 113, wave 7's per-team migration 114 and
  // the approvals park (#3106) 115 first, so this entry moved up to 116; whoever lands second renumbers (the coordinator's
  // standing license). RE-MEASURE the slot before the PR and before merge (it must print 115, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE project_linking ADD COLUMN teamWorkspace TEXT;
  -- Task 8.4: the coordinators' suggestions, a JSON array, one element per suggesting session; NULL: none. A candidate
  -- only: nothing in the pass or the decider reads it, and every writer that sets a key clears it.
  ALTER TABLE project_linking ADD COLUMN teamSuggestions TEXT;
  -- Task 8.5 (D-8809): the call that recorded the Overlord's link (a coordinator_calls id); NULL: none. Migration 64's CHECK on
  -- teamSource cannot widen without a table rebuild, so the Overlord's link is stored as teamSource 'auto' with this id set, and
  -- ONE reader derives its source (linkingStore.ts's linkSourceOf). Every writer that sets or changes the key clears it.
  ALTER TABLE project_linking ADD COLUMN teamCallId INTEGER;
  `,
  // ── 117: user_version 116 -> 117 ─────────────────────────────────────────────
  // The in-place bind (D-6096, fleet-capacity W1-4b): a coordinator whose wave the concurrency cap refused takes that wave
  // as the run's own worker, in a sibling worktree. `inPlace` is 1 for such a run and NULL for every other; its one writer
  // is `CoordStore.bindInPlace`, and its readers decide what an in-place run does NOT do: it starts no process, so it is
  // charged to neither cap (`dispatchedAt` stays NULL), and its close and abandon compose no `ws-*` verb on the claimant,
  // whose workspace is the coordinator's own (`closeDecide.ts`).
  //
  // ONE NULLABLE COLUMN, NOTHING ELSE (no NOT NULL, no CHECK): an older build opening a file at `user_version 117` takes
  // rule 3 (it warns, reads as-is and migrates nothing), never names it, and boots. Every earlier entry is frozen.
  // RE-MEASURE the slot before the PR and before merge (it must print 116 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN inPlace INTEGER;
  `,

  // ── 118: user_version 117 -> 118 ──────────────────────────────────────────
  // What a broker activity's end rests on (session helpers S1, D-8830; spec 2026-11-19-session-helpers-design.md §7.1,
  // Table 9): `endBasis` is `observed`, `task-report` (an Agent's final task notification) or `backfill-unmeasured` (S2's
  // one-time pass). NULL means `observed`: every row written before this entry, and every row the fold ends observed (it
  // writes the basis as absence). The CHECK holds the three words and Table 9's two rules, which
  // `delegation-end-basis.ts#endBasisDefect` mirrors for the checkpoint: a task report has an `endedAt`, a backfill has none.
  // ONE NULLABLE COLUMN, nothing else: SQLite tests an added column's CHECK against every row, and every row is NULL here.
  // An older build opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates nothing); its
  // reads and writes name their columns and never this one. The slot is the next free one by position on `main`
  // (66c63606c3 holds 117; this entry took 112 at d0b7467b9 and 116 at 5041cf1733, and moved up each time other entries
  // landed first); whoever lands second renumbers (the coordinator rules a collision at landing). RE-MEASURE the slot
  // before merge (it must print 117, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE delegation_activities ADD COLUMN endBasis TEXT CHECK (
    endBasis IS NULL
    OR endBasis = 'observed'
    OR (endBasis = 'task-report' AND endedAt IS NOT NULL)
    OR (endBasis = 'backfill-unmeasured' AND endedAt IS NULL)
  );
  `,

  // ── 119: user_version 118 -> 119 ──────────────────────────────────────────
  // A new Claude Code build needs no operator (Overlord, `docs/superpowers/programs/overlord/claude-release-unattended.md`,
  // slug capture-retry-ceiling): `claude_builds.fails` counts a build's failed capture verdicts. Its one writer is
  // `recordClaudeBuildVerdict`; its reader is `shared/claudeBuildTrust.ts#captureStandingOf`, which captures a failed build
  // again by itself until the count reaches the ceiling, and only then asks the operator. The UPDATE counts the one
  // failure every failed row already carries, so a build that failed before this entry is retried like any other.
  // ONE COLUMN WITH A DEFAULT, nothing else: an older build opening a file at this entry's version takes rule 3 (it warns,
  // reads as-is and migrates nothing); its reads and writes name their columns and never this one, and the default 0 covers
  // every row it inserts (a new build's row then reads as never failed, which is what it is). The slot is the next free
  // one by position on `main` (77a1fefe46 holds 118); whoever lands second renumbers. RE-MEASURE the slot before merge (it
  // must print 118, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE claude_builds ADD COLUMN fails INTEGER NOT NULL DEFAULT 0;
  UPDATE claude_builds SET fails = 1 WHERE capture = 'fail';
  `,

  // ── 120: user_version 119 -> 120 ──────────────────────────────────────────
  // The weekly unattended replay quiz's last word (run 3212; the operator's ruling of 2026-11-22: the quiz runs, records and
  // confirms itself): `continuity_quiz_status`, ONE row (`id` 1), what `deploy/history-quiz-unattended.mjs`'s last tick on
  // the fleet box reported through `POST /api/continuity/quiz-status`. ONE writer, `continuity/quizStore.ts#writeQuizStatus`;
  // `mailedKey` is the week and word the coordinator was last mailed for, so a stop word is mailed once a week. The Shadow
  // lanes card reads it. The coordinator allotted slot 120 to this entry beside run 3213's 119, which landed first (#3170);
  // it is the next free one by position on `main`.
  //
  // Review 3232 (fix round 1) adds the confirmation's binding to the record and the operator's withdraw to the runs table:
  // `confirmKeyHash` is the sha256 of the single-use key the record door answered an unattended record (NULL for a hand
  // record; a ruled run's hash is never read, because the ruler reads the key only while the run is pending), so only the caller that recorded a run can have the server confirm it; `withdrawnAt` and
  // `withdrawnBy` are the operator's withdraw of a wrong baseline (state `withdrawn`); `wokeAt` is when the coordinator was
  // mailed that this run became the baseline, keyed on the run so a lost wake is sent again on a later tick. The status row
  // gains the runner's trace and the waiting streak that mails `setup-account-gone` once.
  //
  // A NEW TABLE and nullable columns on one existing table: an older build opening a file at this entry's version takes
  // rule 3 (it warns, reads as-is and migrates nothing), never names the new table, inserts runs by named columns (each new
  // one NULL) and reads an unknown state as no state. Every earlier entry is frozen. RE-MEASURE the slot
  // before merge (it must print 119 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  // Since run 3538 the status row's `account` is the week's account when the week's folder records one, else the setup's.
  // The SQL comment on that column says "the setup's account id": it is stored text of this frozen entry, so it stays.
  `
  CREATE TABLE continuity_quiz_status (
    id          INTEGER PRIMARY KEY CHECK (id = 1),
    week        TEXT,                  -- the ISO week (UTC) the tick worked, or NULL before any week
    act         TEXT NOT NULL,         -- the act the tick reached
    outcome     TEXT NOT NULL,         -- ok | waiting | refused | failed
    word        TEXT,                  -- the stop's word, or NULL
    detail      TEXT,                  -- one line, or NULL
    account     TEXT,                  -- the setup's account id, or NULL before setup
    at          INTEGER NOT NULL,      -- wall ms of the tick (the runner's)
    receivedAt  INTEGER NOT NULL,      -- wall ms the server stored it
    mailedKey   TEXT,                  -- '<week> <word>' the coordinator was last mailed for, or NULL
    reportedBy  TEXT,                  -- the runner's trace ('quiz-unattended <user> <role> <time>')
    waitingSince TEXT,                 -- the ISO week the current run of waiting ticks began, or NULL
    goneMailedKey TEXT                 -- the waitingSince week setup-account-gone was mailed for, or NULL
  );
  ALTER TABLE continuity_quiz_runs ADD COLUMN confirmKeyHash TEXT;  -- sha256 of the unattended record's single-use key
  ALTER TABLE continuity_quiz_runs ADD COLUMN withdrawnAt INTEGER;  -- wall ms of the operator's withdraw
  ALTER TABLE continuity_quiz_runs ADD COLUMN withdrawnBy TEXT;     -- the operator's device actor
  ALTER TABLE continuity_quiz_runs ADD COLUMN wokeAt INTEGER;       -- wall ms the coordinator was mailed this baseline
  `,

  // ── 121: user_version 120 -> 121 ──────────────────────────────────────────
  // The run cap is derived from the machine (D-8920; the operator's ruling of 2026-11-22, task note
  // `docs/superpowers/programs/overlord/run-cap-derived.md`): `coordinator_state.capMode` says what the stored
  // `maxConcurrentWorkers` IS. `automatic`: the cap is derived from the fleet host's memory and cores
  // (`caps.ts#deriveCap`), and the stored number is only what is used while the host is unmeasured. `override`: the
  // operator set the stored number, and it is the cap. ONE writer, `CoordStore.setCaps`; one reader, `CoordStore.capMode`.
  //
  // THE UPGRADE MOVES NO CAP SOMEBODY SET. A fresh box, and a box that still holds the untouched seed (3, never
  // written: `updatedAt` 0), is `automatic`: nobody chose that number. A row somebody wrote (`updatedAt > 0`, the caps
  // route's stamp) or edited by hand to another number becomes `override`: that number bounded things the formula does
  // not measure (other tenants of the box, disk per worktree, account usage), and it may have been LOWERED on purpose,
  // so an upgrade must not raise it, or drop it, with no operator act. The control then says "Set by hand: N.
  // Automatic would be M" and offers `use automatic`: one tap, and a recorded one. The UPDATE below is that rule;
  // `run-cap-derived.test.ts` reds without it.
  //
  // AN OLDER BUILD opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates nothing);
  // its reads and writes name their columns and never this one, so it enforces the stored number as it always did: an
  // override if one stands, else the number the box ran on before. A number it WRITES leaves the mode as it was. STILL
  // OPEN: after a roll forward, a number set by the older build under `automatic` is not an override until it is set
  // again, so a cap lowered during a rollback is replaced by the derived one. It is recorded when it happens (the
  // automatic cap's feed line, `caps.ts#capAutomaticNotice`, keyed on that write), and nothing prevents it.
  //
  // The slot is the next free one by position on `main` (b33a9ae13 holds 120); whoever lands second renumbers.
  // RE-MEASURE the slot before merge (it must print 120, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE coordinator_state ADD COLUMN capMode TEXT NOT NULL DEFAULT 'automatic'
    CHECK (capMode IN ('automatic', 'override'));
  UPDATE coordinator_state SET capMode = 'override' WHERE updatedAt > 0 OR maxConcurrentWorkers <> 3;
  `,

  // ── 122: user_version 121 -> 122 ──────────────────────────────────────────
  // The class the Overlord's generation was minted under (Overlord W1 renewal readings PR C, plan `w1-renewal-readings.md`
  // Task 5, slug designated-class-stamped-at-mint): `designatedClass` on `continuity_generations`, the designation's model
  // class when the generation was minted as the Overlord, so `classChanged` asks whether the operator changed the class
  // after the mint and never compares the class the generation runs (a fallback generation runs another). ONE writer,
  // `continuityStore.ts#mintGeneration`. Nothing is back-filled: NULL is a coordinator's or a plain session's generation, an
  // Overlord generation minted before this entry or by an older build, and `classChanged` reads it unmeasured.
  // ONE NULLABLE COLUMN on an existing table: an older build opening a file at `user_version 122` takes rule 3 (it warns,
  // reads as-is and migrates nothing), never names it, and boots; its mint leaves the column NULL, which reads as above.
  // RE-MEASURE the slot before merge (it must print 121 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE continuity_generations ADD COLUMN designatedClass TEXT;   -- the designation's class at the mint; NULL is unknown
  `,

  // ── 123: user_version 122 -> 123 ──────────────────────────────────────────
  // The coordinator advisor (plan `2026-11-23-coordinator-advisor.md`, D-8967, D-8970, D-8971). `advisor_settings` is the
  // Settings row "Coordinator advisor": ONE ROW, `CHECK (id = 1)`, the `plain_memory_settings` idiom. `choice` (an
  // `AdvisorChoice`), `cap` and `scope` (an `AdvisorScope` as JSON) are read back through `coordinatorAdvisorOf`'s
  // narrowings, never cast, so NO CHECK on them: a word a newer build writes reads as unknown, and the lane writes nothing
  // from it. Its one writer is `CoordStore.setCoordinatorAdvisor` (`POST /api/coord/coordinator-advisor`), its one reader
  // `CoordStore.coordinatorAdvisorSettings`. `advisor_calls` holds one row per advisor call a coordinator's transcript
  // carried, keyed by the session and the call's own id, so a duplicate streamed line or a transcript a swap carried
  // counts once; `day` is the UTC day of the line's timestamp, and the four token columns are the `advisor_message`
  // usage of the call's message (NULL until a line carries it). `advisor_reads` is the forward reader's place in each
  // coordinator's transcript and what it saw since the spawn it last read for, and `droppedDay` the UTC day of a drop,
  // which outlives a new spawn. ONE writer of both: the count lane
  // (`advisorStore.ts#recordAdvisorRead`). Rows older than 14 days are pruned by it.
  // THREE NEW TABLES: an older build opening a file at `user_version 123` takes rule 3 (it warns, reads as-is, migrates
  // nothing) and never names them.
  // RE-MEASURE the slot before merge (it must print 122 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE advisor_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    choice TEXT NOT NULL,
    cap INTEGER NOT NULL,
    scope TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  INSERT INTO advisor_settings (id, choice, cap, scope, updatedAt) VALUES (1, 'off', 12, '{"kind":"all"}', 0);
  CREATE TABLE advisor_calls (
    sessionId TEXT NOT NULL,
    callId TEXT NOT NULL,
    day TEXT NOT NULL,
    at INTEGER NOT NULL,
    model TEXT,
    inputTokens INTEGER,
    outputTokens INTEGER,
    cacheReadTokens INTEGER,
    cacheWriteTokens INTEGER,
    PRIMARY KEY (sessionId, callId)
  );
  CREATE INDEX advisor_calls_by_day ON advisor_calls (sessionId, day);
  CREATE TABLE advisor_reads (
    sessionId TEXT PRIMARY KEY,
    file TEXT NOT NULL,
    offset INTEGER NOT NULL,
    spawnAt INTEGER NOT NULL,
    requests INTEGER NOT NULL,
    lastMessageId TEXT,
    available TEXT,
    availableAt INTEGER,
    lastCallAt INTEGER,
    unreadable INTEGER NOT NULL,
    droppedDay TEXT,
    updatedAt INTEGER NOT NULL
  );
  `,

  // ── 124: user_version 123 -> 124 ──────────────────────────────────────────
  // The capture's not-sent words widen (capture runner spec docs/superpowers/specs/2026-11-22-build-capture-runner-design.md
  // §2.2, §2.5 Table 6; the coordinator's ruling on PR 1's fix round 1): `claude_builds.notSent` keeps its CHECK, now over
  // `shared/claudeBuildTrust.ts#BUILD_CAPTURE_NOT_SENT_MAP`'s nine words, so the box's `build-absent` and `path-refused`, a frame
  // that never left (`not-started`), a fleet agent busy with another capture (`busy`) and the three a failed copy leaves are
  // each recorded as themselves instead of folded into `no-runner` or `no-test-box`. SQLite cannot alter a CHECK, so the table
  // is rebuilt: the same columns in the same order, every row copied as it stands, the old table dropped and the new one
  // renamed. No index, trigger, view or foreign key names `claude_builds`. An older build opening a file at this entry's
  // version takes rule 3 (it warns, reads as-is and migrates nothing): it reads a word it does not know as no reason
  // (`claudeBuildsStore.ts#claudeBuildRecords`), and every word it writes is still allowed. The rebuild preserves the failed
  // verdict counter from migration 119. The slot is the next free one by position on `main` (c7f7e84bca holds 123).
  // RE-MEASURE the slot before merge (it must print 123, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE claude_builds_124 (
    build         TEXT    PRIMARY KEY,
    source        TEXT    NOT NULL CHECK (source IN ('rig', 'fleet')),
    capture       TEXT    NOT NULL CHECK (capture IN ('queued', 'pass', 'fail')),
    cwd           INTEGER NOT NULL DEFAULT 0,
    seenAt        INTEGER NOT NULL,
    attempts      INTEGER NOT NULL DEFAULT 0,
    lastAttemptAt INTEGER,
    notSent       TEXT    CHECK (notSent IS NULL OR notSent IN ('no-test-box', 'no-runner', 'build-absent', 'path-refused',
                    'not-started', 'busy', 'copy-refused', 'copy-failed', 'no-admin-lane')),
    verdictAt     INTEGER,
    output        TEXT,
    fails         INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO claude_builds_124 (build, source, capture, cwd, seenAt, attempts, lastAttemptAt, notSent, verdictAt, output, fails)
    SELECT build, source, capture, cwd, seenAt, attempts, lastAttemptAt, notSent, verdictAt, output, fails FROM claude_builds;
  DROP TABLE claude_builds;
  ALTER TABLE claude_builds_124 RENAME TO claude_builds;
  `,

  // ── 125: user_version 124 -> 125 ──────────────────────────────────────────
  // The one sequence (Overlord spec §10.4, H3, H27; Table 11.1a's row `overlord_sequence`; plan
  // `docs/superpowers/plans/2026-11-14-overlord-w1/w1-sequence-monitor.md` Task 1): one line per stamped change, in one order,
  // written by `overlordSequenceStore.ts#stampSequenceInTx` inside the transaction that writes the stamped row, and deleted only by
  // `pruneSequenceThrough`, which records the highest seq it ever deleted in `overlord_sequence_pruned` (no row: nothing was
  // pruned). AUTOINCREMENT, so a prune that empties the table never reissues a number. No index on `at`: the retention lane
  // reads the oldest lines by `seq`, the primary key. TWO NEW TABLES, nothing else: an older build opening a file at this
  // entry's version takes rule 3 (it warns, reads as-is and migrates nothing) and never names them. The slot is the next free
  // one by position on `main`. RE-MEASURE the slot before merge (it must print 124, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_sequence (
    seq       INTEGER PRIMARY KEY AUTOINCREMENT,  -- never reissued, even after a prune empties the table
    kind      TEXT NOT NULL,                      -- a SEQUENCE_KIND_MAP key (shared/overlord-sequence.ts)
    id        TEXT NOT NULL,                      -- the subject's id, opaque text
    state     TEXT NOT NULL,                      -- the state the change entered, one of the kind's words
    actor     TEXT NOT NULL,                      -- the actor the stamped row records
    actorKind TEXT NOT NULL,                      -- gates A's ActorKind, written at stamp time
    at        INTEGER NOT NULL CHECK (at >= 0)    -- wall ms the stamped writer took
  );
  CREATE TABLE overlord_sequence_pruned (
    one     INTEGER PRIMARY KEY CHECK (one = 1),
    through INTEGER NOT NULL CHECK (through >= 1) -- the highest seq any prune has deleted
  );
  `,

  // ── 126: user_version 125 -> 126 ──────────────────────────────────────────
  // Overlord W1 serviceability PR B (run 3296; spec C57 "A history of limits", Table 11.1a): `limit_samples`, one row per
  // Anthropic account reading, keyed on the reading's own time, so one reading is one row however many beats see it. ONE
  // writer, the sampler (`limitSampler.ts`) through `coord/limitSamplesStore.ts`'s insert and prune; kept 30 days. A NEW
  // TABLE only: an older build opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates
  // nothing) and never names it; a restored older file has a gap, which `poolRunway` reads as `thin` or `no-sample`. The
  // slot is the next free one by position on `main`; whoever lands second renumbers. RE-MEASURE the slot before merge (it
  // must print 125 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE limit_samples (
    account TEXT NOT NULL, ts INTEGER NOT NULL,        -- the reading's own time, from its limits file (epoch s)
    five REAL, seven REAL, five_reset_at INTEGER, seven_reset_at INTEGER,
    five_rolled INTEGER NOT NULL, seven_rolled INTEGER NOT NULL, five_window_minutes INTEGER,
    sampled_at INTEGER NOT NULL,                       -- the beat's time (epoch s)
    PRIMARY KEY (account, ts)
  ) WITHOUT ROWID;
  CREATE INDEX limit_samples_ts ON limit_samples(ts);
  `,

  // ── 127: user_version 126 -> 127 ──────────────────────────────────────────
  // The programme lifecycle (spec docs/superpowers/specs/2026-11-24-programme-lifecycle-design.md §3, §13; D-8983, D-8985,
  // D-8989, D-8990, D-8993). Step 1 adds the binding (`coordinator`, `coordinatorUuid`, `coordinatorSince`), the
  // placeholder columns, the partial unique index that makes a second binding of one incarnation a constraint failure
  // (`IFNULL`, because SQLite treats NULLs as distinct in a unique index), and the tables `programme_events` and
  // `programme_picks`. Step 2 writes one `started` event per row. Step 4 (before step 3, so an ended programme binds
  // nothing) rewrites the stored state by one rule: a set `planEnd` is the decision; a `done`/`abandoned` over an open run
  // becomes `active` (D-51's side effect); any other D-51 end is kept and recorded. Step 3 seeds a binding only for an
  // unambiguous pair, or for a live programme with no open run the unambiguous claimant `main`'s `openRun` admits, with a
  // null uuid; every other claimant of a live programme's open runs is named in a `migrated` event as a conflict. It names
  // no programme and skips the reserved row (`LINEAR_SYNC_PROGRAMME`); `programme-lifecycle-migration.test.ts` scans this
  // entry for any other string literal that could be a slug. An older build opening a file at this entry's version takes
  // rule 3 (it warns, reads as-is and migrates nothing): it names none of the new columns or tables. The slot is the next
  // free one by position on `main` (25ed1ee2d holds 126: 125 and 126 landed first, so this entry moved from 125 to 127).
  // RE-MEASURE the slot before merge (it must print 126, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE programs ADD COLUMN coordinator TEXT;
  ALTER TABLE programs ADD COLUMN coordinatorUuid TEXT;
  ALTER TABLE programs ADD COLUMN coordinatorSince INTEGER;
  ALTER TABLE programs ADD COLUMN placeholder TEXT;
  ALTER TABLE programs ADD COLUMN filedInto TEXT;
  CREATE UNIQUE INDEX programs_one_per_coordinator ON programs (coordinator, IFNULL(coordinatorUuid, ''))
    WHERE coordinator IS NOT NULL;
  CREATE TABLE programme_events (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    program     TEXT    NOT NULL,
    at          INTEGER NOT NULL,
    edge        TEXT    NOT NULL,
    fromState   TEXT,
    toState     TEXT,
    actorKind   TEXT    NOT NULL,
    actor       TEXT    NOT NULL,
    why         TEXT    NOT NULL,
    session     TEXT,
    sessionUuid TEXT,
    detail      TEXT
  );
  CREATE INDEX programme_events_by_program ON programme_events (program, at);
  CREATE INDEX programme_events_by_session ON programme_events (session, sessionUuid);
  CREATE TABLE programme_picks (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    session TEXT,
    program TEXT    NOT NULL,
    at      INTEGER NOT NULL
  );
  CREATE INDEX programme_picks_by_program ON programme_picks (program);

  CREATE TEMP TABLE m127_now AS SELECT CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) AS at;

  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why)
    SELECT slug, createdAt, 'started', NULL, state, 'migration', 'unmeasured',
      'who started it was not recorded before this build'
    FROM programs WHERE slug != '${LINEAR_SYNC_PROGRAMME}' ORDER BY slug;

  CREATE TEMP TABLE m127_open AS
    SELECT program, COUNT(*) AS n FROM runs WHERE state NOT IN ${TERMINAL_STATES_SQL} GROUP BY program;

  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why, detail)
    SELECT p.slug, (SELECT at FROM m127_now), 'migrated', p.state, p.planEnd, 'migration', 'unmeasured',
      'the plan''s end is the decision', json_object('rule', 'plan-end')
    FROM programs p WHERE p.slug != '${LINEAR_SYNC_PROGRAMME}' AND p.planEnd IN ('done', 'abandoned') AND p.state != p.planEnd
    ORDER BY p.slug;
  UPDATE programs SET state = planEnd
    WHERE slug != '${LINEAR_SYNC_PROGRAMME}' AND planEnd IN ('done', 'abandoned') AND state != planEnd;

  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why, detail)
    SELECT p.slug, (SELECT at FROM m127_now), 'migrated', p.state, 'active', 'migration', 'unmeasured',
      'ended by the auto-retire while a run was open; its runs say it is live', json_object('rule', 'ended-over-open-runs')
    FROM programs p JOIN m127_open o ON o.program = p.slug
    WHERE p.slug != '${LINEAR_SYNC_PROGRAMME}' AND p.planEnd IS NULL AND p.state IN ('done', 'abandoned') AND o.n > 0
    ORDER BY p.slug;
  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why, detail)
    SELECT p.slug, (SELECT at FROM m127_now), 'migrated', p.state, p.state, 'migration', 'unmeasured',
      'ended by the auto-retire before this build; kept until the operator''s decision', json_object('rule', 'auto-retire-kept')
    FROM programs p
    WHERE p.slug != '${LINEAR_SYNC_PROGRAMME}' AND p.planEnd IS NULL AND p.state IN ('done', 'abandoned')
      AND NOT EXISTS (SELECT 1 FROM m127_open o WHERE o.program = p.slug AND o.n > 0)
    ORDER BY p.slug;
  UPDATE programs SET state = 'active'
    WHERE slug != '${LINEAR_SYNC_PROGRAMME}' AND planEnd IS NULL AND state IN ('done', 'abandoned')
      AND slug IN (SELECT program FROM m127_open WHERE n > 0);

  CREATE TEMP TABLE m127_live AS
    SELECT slug FROM programs WHERE slug != '${LINEAR_SYNC_PROGRAMME}' AND state NOT IN ('done', 'abandoned');
  CREATE TEMP TABLE m127_claims AS
    SELECT DISTINCT program, claimedBy AS s FROM runs WHERE state NOT IN ${TERMINAL_STATES_SQL} AND claimedBy IS NOT NULL;
  CREATE TEMP TABLE m127_pairs AS
    SELECT c.program, c.s FROM m127_claims c
    WHERE c.program IN (SELECT slug FROM m127_live)
      AND (SELECT COUNT(*) FROM m127_claims c2 WHERE c2.program = c.program) = 1
      AND (SELECT COUNT(*) FROM m127_claims c3 WHERE c3.s = c.s) = 1;
  CREATE TEMP TABLE m127_past AS
    SELECT l.slug AS program,
      (SELECT r.claimedBy FROM runs r WHERE r.program = l.slug AND r.claimedBy IS NOT NULL ORDER BY r.id LIMIT 1) AS s
    FROM m127_live l WHERE NOT EXISTS (SELECT 1 FROM m127_open o WHERE o.program = l.slug AND o.n > 0);
  DELETE FROM m127_past WHERE s IS NULL;
  CREATE TEMP TABLE m127_seeds AS
    SELECT program, s, 'the one claimant of its open runs; incarnation not recorded' AS why FROM m127_pairs
    UNION ALL
    SELECT p.program, p.s, 'the claimant main admitted; incarnation not recorded' FROM m127_past p
    WHERE (SELECT COUNT(*) FROM m127_past p2 WHERE p2.s = p.s) = 1
      AND p.s NOT IN (SELECT s FROM m127_claims);

  UPDATE programs SET
    coordinator = (SELECT s FROM m127_seeds WHERE program = programs.slug),
    coordinatorUuid = NULL,
    coordinatorSince = (SELECT at FROM m127_now)
    WHERE slug IN (SELECT program FROM m127_seeds);
  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why, session, sessionUuid)
    SELECT program, (SELECT at FROM m127_now), 'coordinator', NULL, NULL, 'migration', 'unmeasured', why, s, NULL
    FROM m127_seeds ORDER BY program;

  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why, session, sessionUuid, detail)
    SELECT c.program, (SELECT at FROM m127_now), 'migrated', NULL, NULL, 'migration', 'unmeasured',
      CASE WHEN (SELECT COUNT(*) FROM m127_claims c2 WHERE c2.program = c.program) > 1
        THEN 'its open runs are claimed by more than one session: hand it to one'
        ELSE 'its claimant also claims open runs in another programme: hand each programme to one coordinator' END,
      c.s, NULL,
      json_object('rule', CASE WHEN (SELECT COUNT(*) FROM m127_claims c2 WHERE c2.program = c.program) > 1
          THEN 'programme-several-claimants' ELSE 'session-in-several' END,
        'others', (SELECT json_group_array(x) FROM (
          SELECT c4.s AS x FROM m127_claims c4 WHERE c4.program = c.program AND c4.s != c.s
          UNION SELECT c5.program FROM m127_claims c5 WHERE c5.s = c.s AND c5.program != c.program ORDER BY 1)))
    FROM m127_claims c
    WHERE c.program IN (SELECT slug FROM m127_live) AND c.program NOT IN (SELECT program FROM m127_pairs)
    ORDER BY c.program, c.s;
  INSERT INTO programme_events (program, at, edge, fromState, toState, actorKind, actor, why, session, sessionUuid, detail)
    SELECT p.program, (SELECT at FROM m127_now), 'migrated', NULL, NULL, 'migration', 'unmeasured',
      'its past claimant is also the claimant of another programme: hand it to one coordinator', p.s, NULL,
      json_object('rule', 'past-claimant-in-several')
    FROM m127_past p WHERE p.program NOT IN (SELECT program FROM m127_seeds) ORDER BY p.program;

  DROP TABLE m127_now;
  DROP TABLE m127_open;
  DROP TABLE m127_live;
  DROP TABLE m127_claims;
  DROP TABLE m127_pairs;
  DROP TABLE m127_past;
  DROP TABLE m127_seeds;
  `,

  // ── 128: user_version 127 -> 128 ──────────────────────────────────────────
  // The Overlord's timers (Overlord spec §3.3.12 C61 to C65, M36; plan `docs/superpowers/plans/2026-11-14-overlord-w1/
  // w1-overlord-timers.md` Task 2): `continuity_timers.setRestoreGeneration`, the restore generation read at the set (NULL:
  // not measured then, or a row an older build or this migration left), written by `insertTimer` alone on every set; and
  // `continuity_timer_refusals`, one count per UTC day, timer door and refusal word, raised by `recordTimerRefusal` and
  // pruned by `purgeTimerRefusals`. A COLUMN ON AN EXISTING TABLE AND A NEW TABLE: an older build opening a file at this
  // entry's version takes rule 3 (it warns, reads as-is and migrates nothing), names its columns in every timer SELECT and
  // never names the new table, so it boots and reads every timer as before. The slot is the next free one by position on
  // `main`; whoever lands second renumbers. RE-MEASURE the slot before merge (it must print 127 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE continuity_timers ADD COLUMN setRestoreGeneration INTEGER;  -- restoreGeneration() at the set; NULL: unmeasured
  CREATE TABLE continuity_timer_refusals (
    day  TEXT NOT NULL,     -- the UTC date of the refusal, YYYY-MM-DD
    door TEXT NOT NULL,     -- a TimerDoor (shared/continuity-timers.ts)
    word TEXT NOT NULL,     -- the refusal word the door answered
    n    INTEGER NOT NULL,  -- how many times that day
    PRIMARY KEY (day, door, word)
  ) WITHOUT ROWID;
  `,

  // ── 129: user_version 128 -> 129 ──────────────────────────────────────────
  // The invariant monitor's findings (Overlord spec §10.4 "One invariant monitor", §12 M24; plan
  // `docs/superpowers/plans/2026-11-14-overlord-w1/w1-sequence-monitor.md` Task 6, question 12): one row per episode of a
  // violation, written only by `invariantFindingsStore.ts` (`recordFinding` inserts, `resolveFindings` stamps `resolvedAt`); at
  // most one open row per invariant, subject and mode (the partial unique index), so a row is the deduplication and M24's count.
  // A live row carries its item and its latch answer, a shadow row neither. Rows are never deleted in W1. And the Shadow lanes
  // card's `invariants` row, seeded `shadow`: the monitor records and raises nothing until the operator sets it Live. A NEW TABLE
  // AND ONE SEED ROW: an older build opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates
  // nothing), never names the table, and its `isLaneArmLane` refuses the row's word. The slot is the next free one by position on
  // `main`; whoever lands second renumbers. RE-MEASURE the slot before merge (it must print 128 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_invariant_findings (
    id         INTEGER PRIMARY KEY,
    invariant  TEXT NOT NULL,
    subject    TEXT NOT NULL,
    mode       TEXT NOT NULL CHECK (mode IN ('shadow', 'live')),
    seq        INTEGER,                  -- the line that showed it; NULL for a finding over a table (I2, I7, I17)
    message    TEXT NOT NULL,            -- ids, kinds and states only, never a body (§10.4)
    foundAt    INTEGER NOT NULL,
    itemId     INTEGER,                  -- the live finding's item; NULL in shadow
    latched    TEXT CHECK (latched IN ('raised', 'standing', 'row-only')),   -- NULL in shadow
    resolvedAt INTEGER,
    CHECK ((mode = 'live') = (itemId IS NOT NULL)),
    CHECK ((mode = 'live') = (latched IS NOT NULL))
  );
  CREATE UNIQUE INDEX overlord_invariant_findings_open ON overlord_invariant_findings (invariant, subject, mode)
    WHERE resolvedAt IS NULL;
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('invariants', 'shadow', 0);
  `,

  // ── 130: user_version 129 -> 130 ──────────────────────────────────────────
  // The paste delivery recipe's capture lane (Desktop polish wave 178; task note docs/superpowers/programs/desktop-polish/
  // paste-delivery.md section 7): `claude_build_deliveries`, one row per (build, part), the recipe's results beside the trust
  // table and never in it. `claude_builds` is NOT altered, and a delivery result never writes a trust row. ONE writer, the
  // capture lane, through `coord/claudeBuildDeliveriesStore.ts`'s `markDeliveryAttempt` and `recordDelivery` (`CoordStore`
  // keeps the delegates). `result` is the result's JSON, written only from a result the one reader accepted and the recipe
  // judged current; `version`, `word`, `result` and `at` are set together, and null on a row that holds attempts only.
  // A NEW TABLE only: an older build opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates
  // nothing) and never names it. The slot is the next free one by position on `main`; whoever lands second renumbers.
  // `release` is the release tag of the test box that ran the stored result (the result's own `release`, review 3882 F5, the
  // coordinator's ruling), null when that box could not read it.
  // RE-MEASURE the slot before merge (it must print 129, the count before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE claude_build_deliveries (
    build         TEXT    NOT NULL,
    part          INTEGER NOT NULL CHECK (part >= 0),
    version       TEXT,
    release       TEXT,
    word          TEXT,
    result        TEXT,
    at            INTEGER,
    attempts      INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    lastAttemptAt INTEGER,
    notSent       TEXT,
    PRIMARY KEY (build, part)
  );
  `,

  // ── 131: user_version 130 -> 131 ──────────────────────────────────────────
  // X2 P4.3: one console-wide Docs settings row. No seed: absence means empty.
  // RE-MEASURE the slot before merge (it must print 130 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE docs_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    body TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  `,

  // ── 132: user_version 131 -> 132 ──────────────────────────────────────────
  // The Overlord's readiness word (spec §6.4, H20, C56, C57; plan `docs/superpowers/plans/2026-11-14-overlord-w1/
  // w1-readiness.md` Task 2): `overlord_readiness`, one row per change of word, stamped on `overlord_sequence` in its own
  // transaction, with `pushedAt` on an episode's first `dead` row; and `overlord_readiness_items`, which operator item the lane
  // raised for which cause and how it ended. ONE writer, `coord/overlordReadinessStore.ts`, called by the readiness lane alone.
  // The word is checked by the writer against `READINESS_WORDS`, never by SQL, so a new word is a row of the map. NEW TABLES
  // only: an older build opening a file at this entry's version takes rule 3 and never names them. The slot is the next free
  // one by position on `main`; whoever lands second renumbers. RE-MEASURE the slot before merge (it must print 131 before this
  // entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_readiness (
    id INTEGER PRIMARY KEY, sessionId TEXT, word TEXT NOT NULL, why TEXT, untilAt INTEGER, strandCause TEXT,
    restartable INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL,
    seq INTEGER,       -- the overlord_sequence line stamped in the same transaction
    pushedAt INTEGER   -- set only on an episode's first dead row, in the transaction that writes it
  );
  CREATE INDEX overlord_readiness_at ON overlord_readiness (at);
  CREATE TABLE overlord_readiness_items (
    id INTEGER PRIMARY KEY, item TEXT NOT NULL CHECK (item IN ('stranded', 'count', 'hold')),
    key TEXT NOT NULL, itemId INTEGER NOT NULL, raisedAt INTEGER NOT NULL, settledAt INTEGER,
    closedBy TEXT CHECK (closedBy IN ('lane', 'operator'))
  );
  CREATE UNIQUE INDEX overlord_readiness_items_open ON overlord_readiness_items (item, key) WHERE settledAt IS NULL;
  `,

  // ── 133: user_version 132 -> 133 ──────────────────────────────────────────
  // The Overlord's account holds (spec §3.6; plan `docs/superpowers/plans/2026-11-14-overlord-w1/w1-renewal-readings.md` Task 11):
  // a start that loaded what the launch profile does not list holds its account out of the ordered list until the operator
  // clears it. One row per lane; TWO writers, `continuity/accountHolds.ts#holdAccount` (two callers behind `holdOfStart`: the
  // generations pass, and a failed designate or rebind start's `failPending`, renewal readings G) and
  // `#clearAccountHold` (the operator's door). NEW TABLE only: an older build takes rule 3 and never names it. RE-MEASURE the
  // slot before merge (it must print 132 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_account_holds (
    lane TEXT PRIMARY KEY, cause TEXT NOT NULL CHECK (cause = 'launch-profile-unmet'), startId INTEGER NOT NULL,
    heldAt INTEGER NOT NULL, clearedAt INTEGER, clearedBy TEXT
  );
  `,

  // ── 134: user_version 133 -> 134 ──────────────────────────────────────────
  // The box frames recipe's capture lane (Desktop polish wave 187; plan docs/superpowers/plans/2026-11-26-box-frames-recipe.md
  // section 5.3): `claude_build_frames`, one row per (build, part), beside the trust and delivery tables and never in them.
  // ONE writer, the capture lane, through `coord/claudeBuildFramesStore.ts` (`CoordStore` keeps the delegates). `record` is
  // the result's JSON with its frame text set to null, and `text` that frame's reduced text, kept for the newest four framed
  // builds and set aside for older ones; `checked` is the receiver's word at store time (`clear` or a refusal word, and then
  // no text). `version`, `word`, `record`, `checked` and `at` are set together, and null on a row that holds attempts only.
  // A NEW TABLE only: an older build opening a file at this entry's version takes rule 3 and never names it. The slot is the
  // first free one by position on `main` at this branch's last merge of it (133 was taken first, by the account holds).
  // RE-MEASURE the slot before merge (it must print 133 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE claude_build_frames (
    build         TEXT    NOT NULL,
    part          INTEGER NOT NULL CHECK (part >= 0),
    version       TEXT,
    word          TEXT,
    record        TEXT,
    text          TEXT,
    checked       TEXT,
    at            INTEGER,
    attempts      INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    lastAttemptAt INTEGER,
    notSent       TEXT,
    PRIMARY KEY (build, part)
  );
  `,

  // ── 135: user_version 134 -> 135 ──────────────────────────────────────────
  // The Overlord's request record (spec §5.1, C9, H7, H22; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-requests.md`
  // Task A3): `overlord_requests`, one row per request, its cited operator messages by id and hash (never their words), and one
  // append-only row per move. ONE owner of the three tables' SQL, `coord/overlordRequestStore.ts`. No CHECK holds a word or a close
  // note: `shared/overlordRequests.ts` governs every word. The id is issued by `nextRequestId`, never AUTOINCREMENT. The partial
  // unique index makes one message found one root request. NEW TABLES only: an older build takes rule 3 and never names them.
  // The slot is the next free one by position on `main` at this branch's last merge of it (134 was taken first, by the box
  // frames). RE-MEASURE the slot before merge (it must print 134 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_requests (
    id INTEGER PRIMARY KEY, origin TEXT NOT NULL, summary TEXT NOT NULL, owner TEXT, parentRequestId INTEGER,
    consulted TEXT NOT NULL DEFAULT '[]', state TEXT NOT NULL, doneTest TEXT, expectedPaths TEXT NOT NULL DEFAULT '[]',
    dependsOn TEXT, takenFrom TEXT, openedAt INTEGER NOT NULL, lastNewsAt INTEGER, news TEXT, followUpAt INTEGER,
    nudges INTEGER NOT NULL DEFAULT 0, counters TEXT NOT NULL DEFAULT '[]', closedAt INTEGER, closeNote TEXT,
    revision INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX overlord_requests_by_state ON overlord_requests (state);
  CREATE INDEX overlord_requests_by_parent ON overlord_requests (parentRequestId);
  CREATE TABLE overlord_request_messages (
    requestId INTEGER NOT NULL, messageId INTEGER NOT NULL, sha256 TEXT NOT NULL, root INTEGER NOT NULL CHECK (root IN (0, 1)),
    at INTEGER NOT NULL, PRIMARY KEY (requestId, messageId)
  );
  CREATE UNIQUE INDEX overlord_request_messages_one_root ON overlord_request_messages (messageId) WHERE root = 1;
  CREATE TABLE overlord_request_moves (
    id INTEGER PRIMARY KEY, requestId INTEGER NOT NULL, move TEXT NOT NULL, actorKind TEXT NOT NULL, actor TEXT NOT NULL,
    fromState TEXT, toState TEXT NOT NULL, reason TEXT, actId INTEGER, revision INTEGER NOT NULL, at INTEGER NOT NULL
  );
  CREATE INDEX overlord_request_moves_by_request ON overlord_request_moves (requestId, id);
  `,

  // ── 136: user_version 135 -> 136 ──────────────────────────────────────────
  // The Overlord's act rows (spec §10.1, C25, H24, H27, Table 10.1a; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md`
  // Tasks A2 and A3): `overlord_acts`, one row per act, with every column of Table 10.1a, so W3 adds behaviour and no column (question
  // 11): the W2 index's `outcomeAt`, the spec's later `reason`, and `programme`, the act's target programme that the ceiling counts
  // by. ONE owner of its SQL, `coord/overlordActsStore.ts`. The id is issued by `nextActId`, never AUTOINCREMENT, so a refused or
  // rolled-back write reserves none. `overlord_acts_natural` holds one live act per natural key (I3): a row settled `refused` frees
  // it. `overlord_acts_op_key` holds one act per operation key in a session's generation. NEW TABLE only: an older build takes rule
  // 3 and never names it. RE-MEASURE the slot before merge (it must print 135 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_acts (
    id INTEGER PRIMARY KEY, at INTEGER NOT NULL, sequence INTEGER NOT NULL, kind TEXT NOT NULL, effect TEXT, class TEXT,
    effectiveClass TEXT, evidenceClass TEXT, requestId INTEGER, targets TEXT NOT NULL, programme TEXT, naturalKey TEXT NOT NULL,
    naturalKind TEXT NOT NULL, naturalId INTEGER NOT NULL, naturalRevision INTEGER NOT NULL CHECK (naturalRevision >= 0),
    widens INTEGER NOT NULL DEFAULT 0 CHECK (widens IN (0, 1)), widenedProgramme TEXT, summary TEXT NOT NULL, why TEXT NOT NULL,
    reason TEXT, authority TEXT NOT NULL, dissent TEXT, reversibility TEXT NOT NULL, outcome TEXT, outcomeAt INTEGER,
    state TEXT NOT NULL CHECK (state IN ('pending', 'done', 'refused', 'unknown', 'staged', 'effective', 'vetoed', 'voided', 'preempted', 'shadow')),
    overturnedAt INTEGER, overturnNote TEXT, seenAt INTEGER, dependsSince INTEGER, divergedAt INTEGER, pushedAt INTEGER,
    term INTEGER NOT NULL, generationId INTEGER NOT NULL, model TEXT, lane TEXT, actorKind TEXT NOT NULL, actorSubject TEXT NOT NULL,
    actorIssuer TEXT NOT NULL, identityStrength TEXT NOT NULL, isolation TEXT NOT NULL, opKey TEXT NOT NULL, opDoor TEXT NOT NULL,
    opCallSha256 TEXT NOT NULL, opSessionId TEXT NOT NULL, opGenerationId INTEGER NOT NULL, options TEXT, chosen TEXT,
    recommended TEXT, citedIds TEXT, probability REAL, checks TEXT NOT NULL DEFAULT '[]', stagedUntil INTEGER, stagedOutcome TEXT,
    performerSession TEXT, performedAt INTEGER,
    CHECK (widens = 1 OR widenedProgramme IS NULL)
  );
  CREATE UNIQUE INDEX overlord_acts_natural ON overlord_acts (naturalKey) WHERE state <> 'refused';
  CREATE UNIQUE INDEX overlord_acts_op_key ON overlord_acts (opSessionId, opGenerationId, opKey);
  CREATE INDEX overlord_acts_by_state ON overlord_acts (state);
  CREATE INDEX overlord_acts_by_kind ON overlord_acts (kind, at);
  CREATE INDEX overlord_acts_by_effect ON overlord_acts (effect, at);
  `,

  // ── 137: user_version 136 -> 137 ──────────────────────────────────────────
  // The label queue (Overlord W2, plan `w2-label-queue.md` Task 3; spec §3.7 H6): `label_cards`, the states the weekly lane
  // picked for the operator, one card per state at a revision (`UNIQUE`); `decision_labels`, the operator's card labels, keyed
  // by state and never by host or model (LQ7). Ids, words and hashes only, never text. Writers in `labelQueueStore.ts` alone:
  // `pickLabelCardsInTx` inserts cards, `closeLabelCardInTx` closes one and writes its label. NEW TABLES only: an older build
  // takes rule 3 and never names them. The slot is the next free one by position on `main` at this branch's last merge of it
  // (135 and 136 were taken first, by the request record and the act rows). RE-MEASURE the slot before merge (it must print
  // 136 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE label_cards (id INTEGER PRIMARY KEY, week TEXT NOT NULL, row TEXT NOT NULL, revision TEXT NOT NULL,
    stateHash TEXT NOT NULL, recordId INTEGER NOT NULL, pickedAt INTEGER NOT NULL, closedAt INTEGER, closedBy TEXT,
    outcome TEXT CHECK (outcome IN ('labelled', 'not-sure')), UNIQUE (row, revision, stateHash));
  CREATE TABLE decision_labels (id INTEGER PRIMARY KEY, row TEXT NOT NULL, revision TEXT NOT NULL, stateHash TEXT NOT NULL,
    label TEXT NOT NULL, source TEXT NOT NULL, cardId INTEGER, actor TEXT NOT NULL, at INTEGER NOT NULL,
    UNIQUE (row, revision, stateHash, source));
  `,

  // ── 138: user_version 137 -> 138 ──────────────────────────────────────────
  // The Overlord's request ids (spec §5.5, H22; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-request-ids.md` Task
  // A1): `runs.requestId`, `mail.requestId` and `programme_modifications.requestId`, the request a run, a mail or a goals
  // change was made for, and `runs_request` for the reads of a request's runs (`CoordStore.runsForRequest`). ONE writer per
  // column, each in the insert it already makes: `openRun`, `insertMail` and `addModification`. NULL = names no request,
  // which is every row written before this entry and every row an older client writes.
  //
  // THREE NULLABLE COLUMNS ON EXISTING TABLES AND ONE PARTIAL INDEX, nothing else (entry 65's shape): an older build opening
  // a file at this entry's version takes rule 3 (it warns, reads as-is and migrates nothing); its INSERTs name their columns
  // and never these, so a row it writes names no request. The slot is the next free one by position on `main` at this
  // branch's last merge of it (135, 136 and 137 were taken first, by the request record, the act rows and the label queue).
  // RE-MEASURE the slot before the PR and before merge (it must print 137 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE runs ADD COLUMN requestId INTEGER REFERENCES overlord_requests(id);
  ALTER TABLE mail ADD COLUMN requestId INTEGER REFERENCES overlord_requests(id);
  ALTER TABLE programme_modifications ADD COLUMN requestId INTEGER REFERENCES overlord_requests(id);
  CREATE INDEX runs_request ON runs(requestId) WHERE requestId IS NOT NULL;
  `,

  // ── 139: user_version 138 -> 139 ──────────────────────────────────────────
  // The box frames alarm (Desktop polish wave 198; plan docs/superpowers/plans/2026-11-28-box-frames-alarm.md section 4):
  // one added column, `claude_build_frames.shape`, a frame's shape version and hash with the row's `at`, as JSON, never its
  // tokens (the capture owner's change A, call 1963). ONE writer, `coord/claudeBuildFramesStore.ts#recordFrames`, the capture
  // lane its one caller; read only when its `at` is the row's, so a part an older build re-records (its upsert does not name
  // the column) reads unshaped. AN ADDED COLUMN only: an older build opening a file at this entry's version takes rule 3,
  // never names the column, and boots. The slot is the first free one by position on `main` at this branch's last merge of
  // it (136, 137 and 138 were taken first, by the act rows, the label queue and the request ids). RE-MEASURE the slot before
  // merge (it must print 138 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE claude_build_frames ADD COLUMN shape TEXT;
  `,

  // ── 140: user_version 139 -> 140 ──────────────────────────────────────────
  // The Overlord act journal's two tables (spec §7.6 H27; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-journal.md`
  // Tasks A2 and A3): `overlord_act_journal_head`, the singleton head row of `~/.ccrc/overlord-acts.jsonl` (the sequence, journal
  // id and digest of the last record whose act row committed, and the request floor only Confirm's adopt writes, act journal B),
  // whose one writer in PR A is `coord/overlordActJournal.ts`'s append step; and `overlord_act_heads`, one signed (or unsigned,
  // with its word) head a day, whose one writer is `coord/overlordActHeadStore.ts#recordActHeadInTx`. Neither holds a word of the
  // operator's. NEW TABLES only: an older build takes rule 3 and never names them. The slot is the next free one by position on
  // `main` at this branch's last merge of it (137, 138 and 139 were taken first, by the label queue, the request ids and the box
  // frames alarm's shape column). RE-MEASURE the slot before merge (it must print 139 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_act_journal_head (
    id INTEGER PRIMARY KEY CHECK (id = 1), sequence INTEGER NOT NULL, journalId TEXT NOT NULL, digest TEXT NOT NULL,
    at INTEGER NOT NULL, requestFloor INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE overlord_act_heads (
    day TEXT PRIMARY KEY, sequence INTEGER NOT NULL, journalId TEXT NOT NULL, digest TEXT NOT NULL, signature TEXT, unsigned TEXT,
    at INTEGER NOT NULL, CHECK ((signature IS NULL) <> (unsigned IS NULL))
  );
  `,

  // ── 141: user_version 140 -> 141 ──────────────────────────────────────────
  // The operation key a witness check was made under (Overlord W2, act rows A part two; plan
  // `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md` question 4, Task A5): `continuity_witness_checks.opKey`, the
  // call's `x-ccrc-op-key` when it carried a well-formed one, so a used witness spent under the call's own key reads `retried`
  // and the latch does not count the first. ONE writer, `hookReportStore.ts#recordWitnessCheck`, in the insert it already makes.
  // NULL = a check made with no key, which is every row written before this entry and every row an older server writes.
  //
  // ONE NULLABLE COLUMN ON AN EXISTING TABLE, nothing else (entry 65's shape): an older build opening a file at this entry's
  // version takes rule 3 (it warns, reads as-is and migrates nothing); its INSERT names its columns and never this one. The slot
  // is the next free one by position on `main` at 64fdbe6e92 (139 and 140 were taken first, by the box frames alarm and the act
  // journal); the W2 follow-up (#3768) builds on 141 too, so whoever lands later renumbers on the coordinator's word.
  // RE-MEASURE the slot before merge (it must print 140 before this entry):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE continuity_witness_checks ADD COLUMN opKey TEXT;
  `,

  // ── 142: user_version 141 -> 142 ──────────────────────────────────────────
  // The Overlord's follow-up (spec §5.4; plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-follow-up.md` Task 3, FU1): the six
  // nullable columns on `overlord_requests` that the follow-up lane keeps: `followedUpAt` and `followUpReason` (the latest follow-up),
  // `newsResets` and `newsSeenAt` (the news rule), `movedAt` (the movement mark of the current streak) and `rungUnmeasuredSince`
  // (the unreadable ladder's hold, FU7). ONE writer, `recordFollowUpInTx` in `coord/overlordRequestStore.ts`. NULL = not yet followed
  // up, or no stamp. No CHECK and no vocabulary: `shared/overlordRequests.ts` governs every word.
  //
  // SIX NULLABLE COLUMNS ON AN EXISTING TABLE, nothing else (entry 138's shape): an older build opening a file at this entry's
  // version takes rule 3 (it warns, reads as-is and migrates nothing); its statements name their columns and never these.
  // THIS ENTRY IS SLOT 142, the first free one by position on `main` at this branch's last merge of it (139, 140 and 141 were
  // taken first, by the box frames alarm, #3709, the act journal, #3700, and act rows A part two, #3795). RE-MEASURE the slot
  // before merge (it must print 141 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE overlord_requests ADD COLUMN followedUpAt INTEGER;
  ALTER TABLE overlord_requests ADD COLUMN followUpReason TEXT;
  ALTER TABLE overlord_requests ADD COLUMN newsResets INTEGER;
  ALTER TABLE overlord_requests ADD COLUMN newsSeenAt INTEGER;
  ALTER TABLE overlord_requests ADD COLUMN movedAt INTEGER;
  ALTER TABLE overlord_requests ADD COLUMN rungUnmeasuredSince INTEGER;
  `,

  // ── 143: user_version 142 -> 143 ──────────────────────────────────────────
  // The kit store (Kit W1 Task A5; plan docs/superpowers/plans/2026-11-29-kit-w1-store.md): four new tables, the packages and
  // marketplace sources a session's kit is composed from, the role and project layers that name packages, and the event record
  // of every write. ONE writer of all four, `kit/kitStore.ts` (`applySeed`, `setLayer`, `setSourceTrust`); `parts` and a
  // layer's `packages` are JSON, a source's `trusted` is 0 or 1, and `origin` says whether the seed or the operator wrote a row.
  // FOUR NEW TABLES only: an older build opening a file at this entry's version takes rule 3, never names them, and boots. The
  // slot is the first free one by position on `main` at this branch's last merge of it (origin/main held 142 entries when the
  // slot was measured). RE-MEASURE the slot before merge (it must print 142 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE kit_packages (name TEXT PRIMARY KEY, version TEXT NOT NULL, source TEXT NOT NULL,
    kind TEXT NOT NULL, parts TEXT NOT NULL, origin TEXT NOT NULL, addedAt INTEGER NOT NULL);
  CREATE TABLE kit_sources (name TEXT PRIMARY KEY, kind TEXT NOT NULL, location TEXT NOT NULL,
    trusted INTEGER NOT NULL CHECK (trusted IN (0,1)), origin TEXT NOT NULL, changedAt INTEGER NOT NULL, changedBy TEXT NOT NULL);
  CREATE TABLE kit_layers (scope TEXT NOT NULL CHECK (scope IN ('role','project')), key TEXT NOT NULL,
    packages TEXT NOT NULL, updatedAt INTEGER NOT NULL, updatedBy TEXT NOT NULL, PRIMARY KEY (scope, key));
  CREATE TABLE kit_events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, actor TEXT NOT NULL,
    act TEXT NOT NULL CHECK (act IN ('seed','layer','trust')), detail TEXT NOT NULL);
  `,

  // ── 144: user_version 143 -> 144 ──────────────────────────────────────────
  // The Shadow lanes card's `kit-launch` row (Kit W2 Task 5; plan docs/superpowers/plans/2026-11-30-kit-w2-one-lane.md),
  // seeded `shadow`, on the `invariants` row's precedent: a reviewer the review dispatch mints is given its kit and pinned at
  // its first launch, and in shadow nothing changes any launch. Its gate (`LANE_ARM_TEXT`) refuses Live until ccd's live arm
  // ships. ONE ROW in an existing table only: an older build opening a file at this entry's version takes rule 3 and boots,
  // and reads the row as a lane it does not know. The slot is the first free one by position on `main` at this branch's
  // last merge of it (origin/main held 143 entries when the slot was measured, and the coordinator gave the number).
  // RE-MEASURE the slot before merge (it must print 143 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('kit-launch', 'shadow', 0);
  `,

  // ── 145: user_version 144 -> 145 ──────────────────────────────────────────
  // Flows wave 1 (spec 2026-11-19 §7, plan `2026-11-19-flows-w1.md`): the operator's flows and their published versions.
  // `flows.draft` and `flow_versions.doc` hold a `FlowDoc` as JSON; a read checks its shape (`shared/flows.ts#parseFlowDoc`)
  // and answers one it cannot read `unreadable`. A `flow_versions` row is inserted once and never updated. Writers:
  // `server/src/flows/flowsStore.ts` alone. NEW TABLES only: an older build at this `user_version` takes rule 3 and never
  // names them. Entries 1 to 144 are on main (measured 2026-11-30: Kit W2's `kit-launch` row took 144), so this is
  // 145 by position; whoever lands second renumbers. RE-MEASURE the slot (it must print 144 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE flows (
    id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, sourceTemplate TEXT, sourceVersion INTEGER,
    draft TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
  );
  CREATE TABLE flow_versions (
    flowId INTEGER NOT NULL REFERENCES flows(id), version INTEGER NOT NULL, doc TEXT NOT NULL, publishedAt INTEGER NOT NULL,
    PRIMARY KEY (flowId, version)
  );
  `,

  // ── 146: user_version 145 -> 146 ──────────────────────────────────────────
  // The automatic ticket (Linear automation wave 9; plan docs/superpowers/plans/2026-11-30-linear-automation-w9-auto-ticket.md;
  // D-9205, D-9206, D-9208). FOUR OBJECTS in one entry: `linear_auto_ticket_settings`, the setting's one row (`id` 1), which this
  // entry does NOT seed (SQL never reads the clock): the server's boot seeds it `on` with `since` = the app clock's time
  // (`planStore.ts#seedAutoTicketSetting`), so nothing first seen before the install is filed, and `setAutoTicketDefault` stays the
  // one writer of the choice (only `updatedAt` and `updatedBy` move with it, never `since`);
  // `project_linking.autoTickets`, the per-project override (NULL = Default); `fleet_pr_tickets`, one row per pull request with no
  // run that ccrc ticketed, keyed (project, pr); and `plan_ticket_notes`, a closed review's one comment on its run's ticket
  // (the comment names the round and the tip, not a count; a refused one is given up once, `givenUpWord` and `givenUpAt`, written by
  // `markNoteGivenUp` alone, and never touches the ticket's binding).
  // ONE writer of all four, `coord/planStore.ts`.
  //
  // THREE NEW TABLES AND ONE NULLABLE COLUMN: an older build opening a file at this entry's version takes rule 3 (it warns, reads
  // as-is and migrates nothing); its statements name their columns and never these. The Flows landing (#3904) took slot 145 first,
  // so this is 146 by position. RE-MEASURE the slot before merge (it must print 145 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE linear_auto_ticket_settings (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT NOT NULL,
    since INTEGER NOT NULL, updatedAt INTEGER, updatedBy TEXT);
  ALTER TABLE project_linking ADD COLUMN autoTickets TEXT;
  CREATE TABLE fleet_pr_tickets (id INTEGER PRIMARY KEY AUTOINCREMENT, project TEXT NOT NULL, pr INTEGER NOT NULL,
    ticketId INTEGER REFERENCES plan_tickets(id), author TEXT NOT NULL, sessionId TEXT, lastPhase TEXT NOT NULL,
    observedAt INTEGER NOT NULL, rereadAt INTEGER, settledAt INTEGER, UNIQUE (project, pr));
  CREATE TABLE plan_ticket_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, ticketId INTEGER NOT NULL REFERENCES plan_tickets(id),
    reviewRunId INTEGER NOT NULL UNIQUE, body TEXT NOT NULL, queuedAt INTEGER NOT NULL, sentAt INTEGER, givenUpWord TEXT, givenUpAt INTEGER);
  `,

  // ── 147: user_version 146 -> 147 ──────────────────────────────────────────
  // Flows wave 2 (plan `2026-11-19-flows-w2.md`): the operator's default flow, and the flow a programme pins.
  // `flow_settings` is one row (`id = 1`); `defaultFlowId` NULL is "no default". `programs.flowId`/`flowVersion` are the
  // programme's flow pin, written once in the row's first INSERT from the default's newest version and never updated; both
  // NULL is "no flow pinned" (today's method, as built in). Not the spec pin (`specPath`) and not the landing pin. Writers:
  // `flow_settings` by `server/src/flows/flowsStore.ts` alone; the two columns by the programme row's one creator
  // (`programmeLifecycleStore.ts#mintInTx`), which takes the value from `flows/flowPinSql.ts` when its caller asks for the
  // default (a start) and writes NULL otherwise (a rebuild). Every `INSERT INTO programs` names its columns, so an older build
  // at this `user_version` leaves both NULL. The Linear automatic ticket (#3917) took slot 146 first, so this is 147 by
  // position; RE-MEASURE (it must print 146 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE flow_settings (id INTEGER PRIMARY KEY CHECK (id = 1), defaultFlowId INTEGER REFERENCES flows(id));
  INSERT INTO flow_settings (id, defaultFlowId) VALUES (1, NULL);
  ALTER TABLE programs ADD COLUMN flowId INTEGER;
  ALTER TABLE programs ADD COLUMN flowVersion INTEGER;
  `,

  // ── 148: user_version 147 -> 148 ──────────────────────────────────────────
  // Comments on a document section, the accepted record (native Docs reader wave 81, SC2; spec
  // `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §6; D-9225). ONE TABLE, `doc_comments`, whose states are
  // times: `at` (Queued), `readAt` (Read), `answeredAt` (Answered), `erasedAt` (the words, the answer and both digests cleared by
  // age, the row kept). The spec's `pin` is stored as its parts, the committed pin's `section`, `path`, `pinCommit` and `pinRef`
  // (a draft-origin comment stores the pin derived from its head), so the console's list filters by place in SQL. `requestId` is
  // unique on its own (S9: not scoped to a sign-in). `mailId` is NULL only inside the accepting transaction, between the row and
  // its notice. ONE writer, `coord/docCommentsStore.ts`; no route and no lane holds the handle.
  //
  // ONE NEW TABLE: an older build opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates
  // nothing); no statement of its names this table, so its comments are neither erased nor reachable while it runs. Agreed with
  // the Linear rollout (#3952), which carries its own entry: whichever lands second takes the next slot by position, so this is
  // 149 if that one lands first. RE-MEASURE the slot before merge (it must print 147 before this entry is counted as 148):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE doc_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, requestId TEXT NOT NULL, actor TEXT NOT NULL,
    project TEXT NOT NULL, section TEXT NOT NULL, path TEXT NOT NULL, pinCommit TEXT NOT NULL, pinRef TEXT NOT NULL,
    line INTEGER NOT NULL, lineEnd INTEGER NOT NULL, level INTEGER NOT NULL, label TEXT NOT NULL,
    text TEXT, textDigest TEXT, program TEXT NOT NULL, sentTo TEXT NOT NULL, sentToUuid TEXT NOT NULL, mailId INTEGER,
    notifiedAt INTEGER NOT NULL, at INTEGER NOT NULL, readAt INTEGER, readBy TEXT, answer TEXT, answerDigest TEXT,
    answeredAt INTEGER, answeredBy TEXT, erasedAt INTEGER);
  CREATE UNIQUE INDEX doc_comments_request ON doc_comments (requestId);
  CREATE INDEX doc_comments_program ON doc_comments (program, answeredAt);
  `,

  // ── 149: user_version 148 -> 149 ──────────────────────────────────────────
  // Flows wave 3b (plan `2026-11-20-flows-w3b.md`): the outcomes a programme's bound coordinator reports for an instruction or
  // skill block of its pinned flow, each with the block the flow leads to and what the engine WOULD do there
  // (`flows/outcome.ts#wouldSendOf`). The engine's shadow: a row is evidence, and nothing reads it to act. Inserted once,
  // never updated. Writer: `server/src/flows/flowsStore.ts#recordFlowOutcome` alone (166 adds its `entry` and `clientKey`,
  // the same writer). ONE NEW TABLE AND ITS INDEX: an older
  // build at this `user_version` never names it. The slot is POSITIONAL: whoever lands later merges main and renumbers this
  // entry, its comment and the counts by position; RE-MEASURE (it must print 148 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE flow_outcomes (
    id INTEGER PRIMARY KEY, program TEXT NOT NULL, flowId INTEGER NOT NULL, version INTEGER NOT NULL,
    blockId TEXT NOT NULL, outcome TEXT NOT NULL, nextBlock TEXT NOT NULL, wouldSend TEXT NOT NULL,
    byId TEXT NOT NULL, at INTEGER NOT NULL
  );
  CREATE INDEX flow_outcomes_by_program ON flow_outcomes (program, flowId, at);
  `,

  // ── 150: user_version 149 -> 150 ──────────────────────────────────────────
  // The Shadow lanes card's three kit rows beside the reviewer's `kit-launch` (Kit W3; plan
  // docs/superpowers/plans/2026-12-01-kit-w3-all-lanes.md, Task 2): `kit-launch-worker`, `kit-launch-plain` and
  // `kit-launch-overlord`, each seeded `shadow` on 144's precedent, so each role goes live on its own and in shadow nothing
  // changes any launch. THREE ROWS in an existing table only: an older build opening a file at this entry's version takes rule
  // 3 and boots, and reads each row as a lane it does not know. The coordinator issued 151 (148 to 150 were in flight); the
  // slot is by position, so whoever lands later renumbers. RE-MEASURE the slot before merge (it must print 149 before this
  // entry is counted as 150):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('kit-launch-worker', 'shadow', 0);
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('kit-launch-plain', 'shadow', 0);
  INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('kit-launch-overlord', 'shadow', 0);
  `,

  // ── 151: user_version 150 -> 151 ──────────────────────────────────────────
  // Flows wave 4a (plan `2026-11-20-flows-w4a.md`): an attested gate's evidence on its reported outcome
  // (`flows/outcome.ts#decideOutcome`); NULL for an instruction or skill block, and for every row written before. Writer:
  // `server/src/flows/flowsStore.ts#recordFlowOutcome` alone, which names its columns (166's two as well). ONE NULLABLE COLUMN: an older build
  // opening a file at this `user_version` takes `db.ts` rule 3 (it warns, reads as-is, migrates nothing); its INSERT names
  // its own columns and never this one, so its rows read NULL, and its `SELECT *` read maps the fields it knows and drops
  // the rest. The slot is POSITIONAL: whoever lands later merges main and renumbers this entry, its comment and the counts
  // by position; RE-MEASURE (it must print 150 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE flow_outcomes ADD COLUMN evidence TEXT;
  `,

  // ── 152: user_version 151 -> 152 ──────────────────────────────────────────
  // The Shadow lanes card's `kit-gateway` row (Kit W4, the credential gateway; plan
  // docs/superpowers/plans/2026-12-02-kit-w4-gateway.md, Task 6), seeded `shadow` on 144's and 150's precedent: in shadow the
  // gateway runs every check and records its verdict, and answers no session's call through a service. ONE ROW in an
  // existing table, `INSERT OR IGNORE` so a replay over a row the operator already set never fails: an older build opening a
  // file at this entry's version takes `db.ts` rule 3 and boots, and reads the row as a lane it does not know. The slot is
  // POSITIONAL (the coordinator's yes, 2026-12-02): whoever lands later merges main and renumbers this entry, its comment and
  // the counts by position; RE-MEASURE (it must print 151 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('kit-gateway', 'shadow', 0);
  `,

  // ── 153: user_version 152 -> 153 ──────────────────────────────────────────
  // Kit W5, OAuth passthrough (plan docs/superpowers/plans/2026-12-02-kit-w5-oauth.md, Task 3): one row per remote OAuth
  // service the operator signs in to from the console, holding the facts that are not secret (the registered client's id,
  // the redirect it was registered for, the issuer, the state, the times, the tool catalog). Every secret string (the access
  // and refresh tokens, a client secret) lives in the server's own secret slots, never here. Writer:
  // `server/src/kit/oauthStore.ts` alone, which names its columns. And the Shadow lanes card's `kit-gateway-oauth` row, seeded
  // `shadow` on 152's precedent, `INSERT OR IGNORE`. A NEW TABLE and ONE ROW: an older build opening a file at this entry's
  // version takes `db.ts` rule 3 and boots, never reads the table, and reads the row as a lane it does not know. The slot is
  // POSITIONAL (the coordinator's ruling, 2026-12-03): whoever lands later merges main and renumbers this entry, its comment
  // and the counts by position; RE-MEASURE (it must print 152 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE kit_service_sign_ins (
    service      TEXT PRIMARY KEY,
    client_id    TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    issuer       TEXT NOT NULL,
    state        TEXT NOT NULL CHECK (state IN ('registered', 'signed-in', 'expired')),
    signed_in_at INTEGER,
    expires_at   INTEGER,
    catalog_json TEXT,
    catalog_at   INTEGER,
    dropped      INTEGER NOT NULL DEFAULT 0,
    updated_at   INTEGER NOT NULL
  );
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('kit-gateway-oauth', 'shadow', 0);
  `,

  // ── 154: user_version 153 -> 154 ──────────────────────────────────────────
  // The character's name (delegated rulings design 2026-12-02 section 4.4; plan docs/superpowers/plans/2026-12-03-dr-naming.md,
  // Task 2): `face_names`, one row per named character, keyed by character so a third character is a row, not a column; and
  // `face_settings.nameCardEndedAt`, the one-time "Meet your Overlord" card's end, NULL until its Save or "Not now". Writers:
  // `CoordStore.setFaceName` (a clear deletes the row) and `CoordStore.endNameCard` (written once, its first stamp kept), both
  // behind `POST /api/face`; reader `CoordStore.faceNames`, which drops a row whose character `isCharacter` refuses or whose name
  // `parseCharacterName` refuses. `character` carries NO CHECK, `face_settings.character`'s reason: a word a newer build writes
  // must not stop an older build opening the file. A NEW TABLE and ONE NULLABLE COLUMN: an older build opening a file at this
  // entry's version takes `db.ts` rule 3 and boots, never reads the table, and its `face_settings` read names its own columns.
  // The slot is POSITIONAL (it stays 154: #4136's entry landed after it as 155): whoever lands later merges main
  // and renumbers this entry, its comment and the counts by position; RE-MEASURE (it must print 153 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE face_names (
    character TEXT PRIMARY KEY,
    name      TEXT NOT NULL,
    updatedAt INTEGER NOT NULL,
    actor     TEXT NOT NULL
  );
  ALTER TABLE face_settings ADD COLUMN nameCardEndedAt INTEGER;
  `,

  // ── 155: user_version 154 -> 155 ──────────────────────────────────────────
  // The Overlord's start consent and the start lane's own row (Overlord spec §3.2.1, C84 to C86; plan
  // `docs/superpowers/plans/2026-12-03-overlord-auto-start-pr1.md`, Task 4). `overlord_consent` is an authority table
  // (`overlordAuthorityJournal.ts#OVERLORD_AUTHORITY_TABLES`): its row carries the last `authority-consent` record's values,
  // written only after that record by `overlordConsentStore.ts`, and `tryAgainAt` is the Try again flag, never journalled.
  // `overlord_autostart` holds no authority value: the last boot epoch the lane recorded, the `on` record held after a foreign
  // boot, and the spent marks of the lanes the consent ticked; its one writer is `overlordAutoStartStore.ts`, and PR 2 and PR 3
  // add their columns by their own entries (D-9296). Neither is seeded: an absent consent row reads `unconfirmed`, an absent
  // autostart row "no boot recorded, nothing held, nothing spent". TWO NEW TABLES: an older build opening a file at this
  // `user_version` takes `db.ts` rule 3 and ignores both (Table 11.5). The slot is POSITIONAL: whoever lands later merges main
  // and renumbers this entry, its comment and the counts by position; RE-MEASURE (it must print 154 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE overlord_consent (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    state TEXT NOT NULL CHECK (state IN ('on', 'off')),
    opKey TEXT NOT NULL,
    model TEXT NOT NULL CHECK (model IN ('opus', 'fable')),
    accountPools TEXT NOT NULL,
    lanes TEXT NOT NULL,
    tryAgainAt INTEGER,
    actor TEXT NOT NULL,
    actorKind TEXT NOT NULL,
    actorIssuer TEXT NOT NULL,
    actorStrength TEXT NOT NULL,
    updatedAt INTEGER NOT NULL
  );
  CREATE TABLE overlord_autostart (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    lastBootEpoch INTEGER,
    heldOpKey TEXT,
    lanesSpent TEXT NOT NULL DEFAULT '[]',
    lanesSpentFor TEXT,
    updatedAt INTEGER NOT NULL
  );
  `,

  // ── 156: user_version 155 -> 156 ──────────────────────────────────────────
  // The start lane's counts and its last pass (Overlord spec §3.2.1, C83 and C86; plan
  // `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`, Task 7): the failed-start and the restart-and-rebind
  // times (JSON arrays of ms), the back-off count, the next try, the digest, the stop, the last verdict word with its cause
  // and gate, when the probe was last asked, the attempt the lane started, the binding last seen live and when, and the last
  // Try again consumed. One writer, `overlordAutoStartStore.ts` (D-9296). Every column has a default or allows NULL, so a row
  // PR 1 wrote reads "nothing counted". FIFTEEN ADDED COLUMNS: an older build opening a file at this `user_version` takes
  // `db.ts` rule 3 and never reads them. The slot is POSITIONAL: whoever lands later merges main and renumbers this entry, its
  // comment and the counts by position; RE-MEASURE (it must print 155 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE overlord_autostart ADD COLUMN failedStarts TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE overlord_autostart ADD COLUMN recoveries TEXT NOT NULL DEFAULT '[]';
  ALTER TABLE overlord_autostart ADD COLUMN backoffCount INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE overlord_autostart ADD COLUMN nextTryAt INTEGER;
  ALTER TABLE overlord_autostart ADD COLUMN digest TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN stopped TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN lastOutcome TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN cause TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN gate TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN probeAskedAt INTEGER;
  ALTER TABLE overlord_autostart ADD COLUMN attemptId TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN liveSessionId TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN liveGeneration TEXT;
  ALTER TABLE overlord_autostart ADD COLUMN wentLiveAt INTEGER;
  ALTER TABLE overlord_autostart ADD COLUMN tryAgainConsumedAt INTEGER;
  `,

  // ── 157: user_version 156 -> 157 ──────────────────────────────────────────
  // The name pool (delegated rulings design 2026-12-02 sections 4.2 and 6.2; plan docs/superpowers/plans/2026-12-04-dr-name-pool.md,
  // Task 3): `face_name_pool`, one row per name the Overlord wrote that passed the checks on arrival, with its duplicate key
  // (`folded`, the joined name after NFKC in lower case, unique per character), the ask it answered, the private-name list's
  // generation it was checked under (0: no list was ever uploaded) and when the die showed it (`usedAt`, NULL while unused); and
  // `face_name_pool_asks`, the batch ask's record, which holds counts and server words only, never a name. One writer of both,
  // `CoordStore.writeNamePool` (`coord/namePoolStore.ts`). `character` carries NO CHECK, `face_settings.character`'s reason: the
  // readers drop a row whose character `isCharacter` refuses. TWO NEW TABLES: an older build opening a file at this entry's
  // version takes `db.ts` rule 3 and boots, and never reads them.
  // The slot is POSITIONAL (#4136's entry is 155, #4219's is 156): whoever lands later merges main and renumbers this entry, its
  // comment and the counts by position; RE-MEASURE (it must print 156 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE face_name_pool (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    character      TEXT NOT NULL,
    name           TEXT NOT NULL,
    title          TEXT NOT NULL,
    joined         TEXT NOT NULL,
    folded         TEXT NOT NULL,
    askId          INTEGER NOT NULL,
    listGeneration INTEGER NOT NULL,
    storedAt       INTEGER NOT NULL,
    usedAt         INTEGER
  );
  CREATE UNIQUE INDEX face_name_pool_folded ON face_name_pool (character, folded);
  CREATE TABLE face_name_pool_asks (
    askId     INTEGER PRIMARY KEY AUTOINCREMENT,
    character TEXT NOT NULL,
    askedAt   INTEGER NOT NULL,
    endedAt   INTEGER,
    ended     TEXT,
    stored    INTEGER,
    dropped   INTEGER,
    why       TEXT
  );
  `,

  // ── 158: user_version 157 -> 158 ──────────────────────────────────────────
  // The closed list of what is and is not an ask (collaboration spec 2026-12-01 §4; plan
  // `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md`, Task 3): the class an item was raised with
  // (`operator_items.operatorClass`, one writer: `ledgersStore.ts#raiseItemInTx`) and the class an ask was released with
  // (`asks.releaseClass`, one writer: `CoordStore.declineAsk`), each with its proof beside it, O7's `notInferable` or O8's
  // `reservedBy` (D-9314). A stated class O1 to O8, or `unclassed` for one raised or released in shadow with none (D-9318);
  // NULL is a row from before this entry. No CHECK on any of the four: the delegated rulings' PR 2 adds the word `none`, and a
  // word a newer build writes must not stop an older build opening the file. And the Shadow lanes card's `ask-class` row,
  // seeded `shadow`, `INSERT OR IGNORE` on 152's precedent. FOUR NULLABLE COLUMNS and ONE ROW: an older build opening a file at
  // this entry's version takes `db.ts` rule 3 and boots; its reads name their own columns, and it reads the row as a lane it
  // does not know. The slot is POSITIONAL: 158 was its planning position after runs 4865's and 4875's entries, never a
  // reservation (the coordinator's go, call 3270); it sat at 157 after #4219's entry (the coordinator's land-sync, 49770) and
  // sits at 158 after #4211's (the coordinator's land-sync, 49965). Whoever lands later merges main and renumbers this entry,
  // its comment, the counts and every rewind fixture that undoes it by position, on the actual landing base; RE-MEASURE (it
  // must print 157 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE operator_items ADD COLUMN operatorClass TEXT;
  ALTER TABLE operator_items ADD COLUMN classProof TEXT;
  ALTER TABLE asks ADD COLUMN releaseClass TEXT;
  ALTER TABLE asks ADD COLUMN releaseClassProof TEXT;
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('ask-class', 'shadow', 0);
  `,

  // ── 159: user_version 158 -> 159 ──────────────────────────────────────────
  // The adaptive cap's one row and its Shadow lanes row (collaboration spec 2026-12-01 §5.3; plan
  // `docs/superpowers/plans/2026-12-04-overlord-collab-adaptive-cap.md`, Task 5, which plans slot 159 behind the queue).
  // `adaptive_cap_state` holds the effective cap between 1 and the ceiling it was decided against, its last move and the
  // signals that moved it, and the last lowering and raise for the cooldown and the raise rate. One writer,
  // `CoordStore.setAdaptiveCap`, called by the adaptive cap lane alone; one reader, `CoordStore.adaptiveCapRead`. No seed
  // row: absent reads "at the ceiling, never moved". `move` and `signals` carry NO CHECK, `face_settings.character`'s
  // reason: a word a newer build writes must not stop an older build opening the file (the reader reads it unreadable,
  // which answers the ceiling). `cap-adaptive` = `shadow` adds its switch to the Shadow lanes card. A NEW TABLE and ONE
  // SEED ROW: an older build opening a file at this `user_version` takes `db.ts` rule 3 and boots, never reads the table,
  // and reads the `cap-adaptive` row as no lane it knows. The slot is POSITIONAL: whoever lands later merges main and
  // renumbers this entry, its comment and the counts by position (#4222's entry is 158); RE-MEASURE (it must print 158
  // before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE adaptive_cap_state (
    id          INTEGER PRIMARY KEY CHECK (id = 1),
    effective   INTEGER NOT NULL CHECK (effective >= 1),
    ceiling     INTEGER NOT NULL CHECK (ceiling >= 1),
    movedAt     INTEGER NOT NULL,
    move        TEXT NOT NULL,
    signals     TEXT NOT NULL,
    lastLowerAt INTEGER,
    lastRaiseAt INTEGER
  );
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('cap-adaptive', 'shadow', 0);
  `,

  // ── 160: user_version 159 -> 160 ──────────────────────────────────────────
  // The effect an item was raised with (delegated rulings spec 2026-12-02 §2.2, Table 6b; plan
  // `docs/superpowers/plans/2026-12-04-dr-stated-none-effect.md`, Task 3): `operator_items.effect`, one act kind from the
  // catalogue, `pick-option` beside the stated class `none` (one writer: `ledgersStore.ts#raiseItemInTx`). NULL is a row
  // from before this entry or one raised with no effect stated. No CHECK: a word a newer build writes must not stop an older
  // build opening the file, and the one reader, `readStoredEffect`, reads a word it does not know as `unknown`. ONE NULLABLE
  // COLUMN: an older build opening a file at this entry's version takes `db.ts` rule 3 and boots; its reads name their own
  // columns. Positional slot 160 follows the adaptive cap at 159 (#4244).
  `
  ALTER TABLE operator_items ADD COLUMN effect TEXT;
  `,

  // ── 161: user_version 160 -> 161 ──────────────────────────────────────────
  // The start lane's one `failed` item (Overlord spec §3.2.1, C86; plan
  // `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr3.md`, Task 5, D-9344): the id of the Waiting on you item the
  // lane raised on its stop, or NULL, written in the same transaction as the stop and cleared when the item is settled. One
  // writer, `overlordAutoStartStore.ts`. ONE ADDED COLUMN, NULL allowed, so a row PR 2 wrote reads "no item open": an older
  // build opening a file at this `user_version` takes `db.ts` rule 3 and never reads it. The slot is POSITIONAL and
  // provisional (#4244's entry is 159 and #4285's is 160): whoever lands later merges main and renumbers this entry, its
  // comment and the counts by position; RE-MEASURE (it must print 160 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE overlord_autostart ADD COLUMN failedItemId INTEGER;
  `,

  // ── 162: user_version 161 -> 162 ──────────────────────────────────────────
  // Page memory (Docs interactive pages design 2026-12-04 §6.1; plan docs/superpowers/plans/2026-12-05-docs-interactive-pages.md,
  // M1.2): `docs_page_memory_pages`, one row per page that ever kept a value (its key, a random `handle`, anchor, default ref,
  // revision, epoch, the last batches' answers, totals), and `docs_page_memory`, one row per kept value. One writer of both,
  // `coord/pageMemoryStore.ts`. The pages' scope index serves the project limit; the values' table needs none (its totals are
  // the pages' `bytes`). TWO NEW TABLES: an older build opening a file at this version takes `db.ts` rule 3 and boots, and never
  // names them. The slot is POSITIONAL: whoever lands later merges main and renumbers this entry, its comment and the counts;
  // RE-MEASURE (it must print 161 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE docs_page_memory_pages (
    scope TEXT NOT NULL, view TEXT NOT NULL, section TEXT NOT NULL, path TEXT NOT NULL,
    handle TEXT NOT NULL UNIQUE,
    anchor TEXT, defaultRef TEXT,
    revision INTEGER NOT NULL, epoch INTEGER NOT NULL,
    recentBatches TEXT NOT NULL,
    bytes INTEGER NOT NULL, keys INTEGER NOT NULL,
    savedAt INTEGER,
    PRIMARY KEY (scope, view, section, path)
  );
  CREATE INDEX docs_page_memory_pages_scope ON docs_page_memory_pages (scope);
  CREATE TABLE docs_page_memory (
    scope TEXT NOT NULL, view TEXT NOT NULL, section TEXT NOT NULL, path TEXT NOT NULL, key TEXT NOT NULL,
    value TEXT NOT NULL, bytes INTEGER NOT NULL, rev INTEGER NOT NULL, savedAt INTEGER NOT NULL, savedBy TEXT NOT NULL,
    PRIMARY KEY (scope, view, section, path, key)
  );
  `,

  // ── 163: user_version 162 -> 163 ──────────────────────────────────────────
  // The Shadow lanes card's `overlord-research` row (Overlord W2r PR 3, the rows and the switch; plan
  // docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md, Task 7), seeded `shadow` on 152's precedent: in shadow the
  // research ask door records the question with its verdict and answers `research-shadow`, and nothing leaves.
  // The row is gated (`LANE_ARM_TEXT.rows['overlord-research'].gate`), so Live is refused `lane-gated` until the research lane's
  // last pull request removes the gate text. The lane's name is the research project's (`shared/research.ts#RESEARCH_PROJECT`);
  // a frozen migration cannot import it, so this entry is its one named second home (`research-callers.test.ts`). ONE ROW in an
  // existing table, `INSERT OR IGNORE`: an older build opening a file at this entry's version takes `db.ts` rule 3 and boots, and
  // reads the row as a lane it does not know. Positional slot 163 follows page memory at 162 (#4364).
  `
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('overlord-research', 'shadow', 0);
  `,

  // ── 164: user_version 163 -> 164 ──────────────────────────────────────────
  // The stale arm's activity read, `CoordStore.childStaleActivity`, run per held child on every reclaim pass (#4434):
  // measured on a live file of 53k mails and 53k deliveries, its `mail_deliveries WHERE toId = ?` SCANNED the table
  // (115 ms a child), and its `mail WHERE fromId = ? OR toId = ?` walked all of `mail_by_at` for a child with no mail.
  // Four PARTIAL indexes, one per MAX the read now takes, each `WHERE <column> > 0`, a term only that read states, so no
  // other statement can plan on them. Not plain `toId`/`fromId` indexes: entry 15's measurement stands (an index led by
  // `toId` takes over the outstanding-delivery reads from `mail_deliveries_due`, about 0.01 ms to 14 ms), and a plain
  // `mail(fromId, at)` re-planned 19 of 78 mail statements the suites prepare, `runId = ? AND fromId = ?` among them,
  // onto it. Not `IS NOT NULL`: `mail.at` is NOT NULL, so the planner drops that term and never matches the index; and
  // every range on `deliveredAt` implies it. `stall-store.test.ts` pins the outstanding reads on `mail_deliveries_due`;
  // `child-reclaim-stale.test.ts` pins these four plans. Write cost: one b-tree insert per mail row into each mail index,
  // and one into a delivery index when that row is first stamped delivered or acked. `IF NOT EXISTS`, entry 15's reason.
  // NEW INDEXES only: an older build opening a file at this `user_version` takes `db.ts` rule 3 and boots, and its
  // statements plan as before. The slot is POSITIONAL: whoever lands later merges main and renumbers this entry, its
  // comment and the counts; RE-MEASURE (it must print 163 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE INDEX IF NOT EXISTS mail_activity_from ON mail(fromId, at) WHERE at > 0;
  CREATE INDEX IF NOT EXISTS mail_activity_to ON mail(toId, at) WHERE at > 0;
  CREATE INDEX IF NOT EXISTS mail_deliveries_activity_delivered ON mail_deliveries(toId, deliveredAt) WHERE deliveredAt > 0;
  CREATE INDEX IF NOT EXISTS mail_deliveries_activity_acked ON mail_deliveries(toId, ackedAt) WHERE ackedAt > 0;
  `,

  // ── 165: user_version 164 -> 165 ──────────────────────────────────────────
  // The work state's entries and its Shadow lanes row (collaboration spec 2026-12-01 §3; plan
  // `docs/superpowers/plans/2026-12-05-overlord-collab-work-state.md`, Task 2). `work_state_entries` is append-only: each
  // call of a session adds one row keyed by session, incarnation and run (NULL for no run), carrying only the fields the
  // call set; `tried` and `artifacts` are JSON arrays of what that call added. One writer, `appendWorkStateEntry`; one
  // reader, `workStateEntriesOf` (`server/src/continuity/workStateStore.ts`). `phase` carries NO CHECK,
  // `face_settings.character`'s reason: a word a newer build writes must not stop an older build opening the file (the
  // reader reads an unknown phase as unreadable). No prune in this wave (D-9399). `work-state` = `shadow` adds its switch to
  // the Shadow lanes card. A NEW TABLE and ONE SEED ROW: an older build opening a file at this `user_version` takes `db.ts`
  // rule 3 and boots, never reads the table, and reads the `work-state` row as no lane it knows. The slot is POSITIONAL
  // (after #4435's 164): whoever lands later merges main and renumbers this entry, its comment and the counts by
  // position; RE-MEASURE (it must print 164 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE work_state_entries (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    sessionId   TEXT NOT NULL,
    incarnation TEXT NOT NULL,
    runId       INTEGER,
    at          INTEGER NOT NULL,
    goal        TEXT,
    phase       TEXT,
    reason      TEXT,
    tried       TEXT,
    artifacts   TEXT
  );
  CREATE INDEX work_state_entries_key ON work_state_entries (sessionId, incarnation, runId, id);
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('work-state', 'shadow', 0);
  `,

  // ── 166: user_version 165 -> 166 ──────────────────────────────────────────
  // Kit wave 15, the Flows engine live (plan `docs/superpowers/plans/2026-12-03-kit-flows-engine-live.md`, Decision 6):
  // `flow_outcomes.entry`, the entry the engine decided at report time (`shadow`, `observe <step>`, `measure <gate>`,
  // `held <why>` or `sent <role> <session> mail <id>`), defaulting `shadow` because every row written before was recorded in
  // shadow; `flow_outcomes.clientKey`, the report's key, unique per programme where it is set, so a repeated report answers
  // the first row and sends nothing again (D-9304); and the Shadow lanes card's `flows-engine` row, seeded `shadow`,
  // `INSERT OR IGNORE` on 152's precedent. Writer of the two columns: `server/src/flows/flowsStore.ts#recordFlowOutcome`
  // alone, which names its columns. TWO COLUMNS, ONE PARTIAL INDEX and ONE ROW: an older build opening a file at this
  // `user_version` takes `db.ts` rule 3 and boots; its INSERT names its own columns, so its rows read `shadow` and a NULL
  // key, which the index admits any number of, and it reads the row as a lane it does not know. The slot is POSITIONAL
  // (after the work state's entries at 165): whoever lands later merges main and renumbers this entry, its comment
  // and the counts by position; RE-MEASURE (it must print 165 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE flow_outcomes ADD COLUMN entry TEXT NOT NULL DEFAULT 'shadow';
  ALTER TABLE flow_outcomes ADD COLUMN clientKey TEXT;
  CREATE UNIQUE INDEX flow_outcomes_key_once ON flow_outcomes (program, clientKey) WHERE clientKey IS NOT NULL;
  INSERT OR IGNORE INTO lane_arm_settings (lane, choice, updatedAt) VALUES ('flows-engine', 'shadow', 0);
  `,

  // ── 167: user_version 166 -> 167 ──────────────────────────────────────────
  // The produced clock's tip row and its Shadow lanes row (collaboration 6.1 A; plan
  // `docs/superpowers/plans/2026-12-05-overlord-collab-produced-clock.md`, Task 5). `run_tip_seen` holds, for one run, the
  // last branch tip a stall sweep measured and when it first saw that tip: the tip time's only home. One writer,
  // `runTipStore.ts#noteRunTip`, which also answers the time it holds. No CHECK: a word a newer build writes must not stop an older
  // build opening the file. `stall-produced` = `shadow` adds its switch to the Shadow lanes card. A NEW TABLE and ONE SEED
  // ROW: an older build opening a file at this `user_version` takes `db.ts` rule 3 and boots, never reads the table, and
  // reads the `stall-produced` row as no lane it knows. The slot is POSITIONAL: it follows the Flows engine's entry at 166
  // (#4232); whoever lands later merges main and renumbers this entry, its comment and the counts by position; RE-MEASURE
  // (it must print 166 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  RUN_TIP_SEEN_SQL,

  // ── 168: user_version 167 -> 168 ──────────────────────────────────────────
  // The automatic rollout (Linear automation wave 9; plan docs/superpowers/plans/2026-12-01-linear-automation-w9-auto-rollout.md;
  // D-9221, D-9222, D-9223; decisions P3, P4, P10, P12). THREE OBJECTS in one entry: `linear_rollout`, the switch's one row (`id` 1),
  // which this entry does NOT seed (an absent row, or a null `choice`, reads On): its `choice`, `choiceAt` and `choiceBy` are the
  // operator's switch, the `pilot*` columns name the pilot team once adopted, `summaryItemId` and `summarisedAt` the one summary
  // item, and `completedAt` the one completion, each written once by `planStore.ts` (`setRolloutChoice`, `adoptRolloutPilot`,
  // `recordRolloutSummaryInTx`, `recordRolloutCompleteInTx`); `linear_rollout_shares`, one row per (workspace, team) with the team's
  // open and unmarked counts and a `word` (`measured`, `too-many`, `deferred`, `unmeasured`) plus the read's `attempts` and `retryAt`,
  // whose one writer is `planStore.ts#writeTeamShare`, which never replaces a final row; and `linear_migrations.startedBy`, who
  // started a migration (`rollout`; NULL and `operator` read as the operator's). ONE writer of all three, `coord/planStore.ts`.
  //
  // TWO NEW TABLES AND ONE NULLABLE COLUMN: an older build opening a file at this entry's version takes rule 3 (it warns, reads
  // as-is and migrates nothing); its statements name their columns and never these, so it reads every migration as the operator's.
  // The produced clock took slot 167 first, so this is 168 by position. RE-MEASURE the slot before merge (it must
  // print 167 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE linear_rollout (id INTEGER PRIMARY KEY CHECK (id = 1), choice TEXT, choiceAt INTEGER, choiceBy TEXT,
    pilotWorkspaceId TEXT, pilotTeamKey TEXT, pilotProject TEXT, pilotAdoptedAt INTEGER, summaryItemId INTEGER, summarisedAt INTEGER,
    completedAt INTEGER);
  CREATE TABLE linear_rollout_shares (workspaceId TEXT NOT NULL, teamKey TEXT NOT NULL, open INTEGER, unmarked INTEGER,
    word TEXT NOT NULL, attempts INTEGER NOT NULL, retryAt INTEGER, at INTEGER NOT NULL, PRIMARY KEY (workspaceId, teamKey));
  ALTER TABLE linear_migrations ADD COLUMN startedBy TEXT;
  `,

  // ── 169: user_version 168 -> 169 ──────────────────────────────────────────
  // A project's done-ticket word (D-9537): `project_linking.ticketDone`, what the plan sync sends a done ticket's Linear issue.
  // NULL (and any word but `leave`) reads `close`, the team's completed state, as every build before it sent; `leave` sends no
  // state, for a project whose own automation moves the issue on merge and release. ONE writer, `planStore.ts#setHierarchySettings`.
  // ONE NULLABLE COLUMN: an older build opening a file at this entry's version takes rule 3 (it warns, reads as-is and migrates
  // nothing); its statements name their columns and never this one, so it sends the completed state as before. The slot is
  // POSITIONAL: whoever lands later merges main and renumbers this entry, its comment and the counts by position; RE-MEASURE
  // (it must print 168 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE project_linking ADD COLUMN ticketDone TEXT;
  `,

  // ── 170: user_version 169 -> 170 ──────────────────────────────────────────
  // The renewal seal's window (Overlord wave 358, ticket renewal-checkpointed-entry-column; the residual of wave 357's fix
  // round 1, departure 4, calls 4627 and 4671): `continuity_generations.checkpointedAt`, the wall time the generation last
  // stepped into `checkpointed`. `enteredAt` moves on to `clearing` before the seal reads it, so this column keeps the walk's
  // own entry. ONE writer, `continuityStore.ts#stepGeneration`, in the step's own UPDATE: a step that enters `checkpointed`
  // sets it, any other step keeps it, so a retry in `clearing` keeps the walk's entry and a later walk's entry overwrites it.
  // NULL is a generation that has not entered `checkpointed` since this entry (or never): the seal then keeps wave 357's
  // episode form (`renewalFeed.ts#handoverInRenewal`). ONE NULLABLE COLUMN, no default: an older build opening a file at this
  // entry's version takes `db.ts` rule 3 and boots; its statements name their columns and never this one, so its steps leave
  // the column as it stands, and a newer build's seal then reads an older entry, which only makes the window wider than the
  // walk, never narrower than a note the walk wrote. The slot is POSITIONAL: it follows the done-ticket word's entry at 169
  // (#4683); whoever lands later merges main and renumbers this entry, its comment and the counts by position; RE-MEASURE (it
  // must print 169 before this entry is counted):
  //     git fetch origin main
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  ALTER TABLE continuity_generations ADD COLUMN checkpointedAt INTEGER;
  `,

  // ── 171: user_version 170 -> 171 ──────────────────────────────────────────
  // Temp-root cleanup spec 2026-12-02 §7, the stop's server half: the collector's own latch, ONE ROW. `cause` is the cause
  // in a person's words while the stop stands, NULL otherwise; `at` is when it was last set or cleared (the journal rows
  // before a clear are not counted again), NULL until the first. Its own table, not columns on `collect_lane_settings`
  // (as the spec sketched): that row has one writer, `setCollectLane` (`collect-lane-writers.test.ts`), and the stop is
  // another fact. Writer: `store.ts#writeCollectNewClassStop` alone. A NEW TABLE AND ITS SEED: an older build opening a file
  // at this `user_version` takes `db.ts` rule 3 and never names it. The slot is POSITIONAL (main may be ahead): whoever
  // lands later renumbers; RE-MEASURE before merge (it must print 170 before this entry is counted):
  //     git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'
  `
  CREATE TABLE collect_new_class_stop (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    cause TEXT,
    at    INTEGER
  );
  INSERT INTO collect_new_class_stop (id, cause, at) VALUES (1, NULL, NULL);
  `,
];

/** The version this build writes. `MIGRATIONS.length` and nothing else: a
 *  hand-maintained constant beside a growing array is a pair that goes out of
 *  step, and the failure is silent (a migration that never runs). */
export const COORD_SCHEMA_VERSION = MIGRATIONS.length;
