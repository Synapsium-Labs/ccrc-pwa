// The private store's migrations (context C11; Overlord W1 private store plan, Task 2). L1 data: index `v` is the migration
// from schema `v` to `v + 1`, applied by the shared opener (`../sqliteFile.ts`) in one transaction with its `user_version`.
// No vocabulary sits in a `CHECK` (slug `no-vocabulary-in-check`), so a later word needs no table rebuild, and the store's
// readers revive an unknown word as `unknown`. Message ids are issued above the privacy journal's highest, never by
// SQLite (slug `ids-issued-not-autoincremented`). Migration 1 carries the send key and its partial unique index (open
// question 17), because the dedupe is PR B's but its column ships with the table.
export const OPERATOR_MODEL_MIGRATIONS: readonly string[] = [
  `CREATE TABLE operator_messages (
    id          INTEGER PRIMARY KEY,
    at          INTEGER NOT NULL,
    sessionId   TEXT NOT NULL,
    term        INTEGER NOT NULL,
    actor       TEXT NOT NULL,
    sha256      TEXT NOT NULL,
    sendKey     TEXT,
    text        TEXT NOT NULL,
    cut         INTEGER NOT NULL CHECK (cut IN (0, 1)),
    state       TEXT NOT NULL,
    queuedAt    INTEGER,
    deliveredAt INTEGER,
    pickedUpAt  INTEGER,
    settledAt   INTEGER,
    settledBy   TEXT,
    spentAt     INTEGER,
    CHECK ((settledAt IS NULL) = (settledBy IS NULL))
  );
  CREATE INDEX operator_messages_unsettled ON operator_messages (state, id);
  CREATE INDEX operator_messages_at ON operator_messages (at);
  CREATE UNIQUE INDEX operator_messages_send_key ON operator_messages (sessionId, sendKey) WHERE sendKey IS NOT NULL;
  CREATE TABLE read_ledger (
    id             INTEGER PRIMARY KEY,
    at             INTEGER NOT NULL,
    door           TEXT NOT NULL,
    caller         TEXT NOT NULL,
    scope          TEXT NOT NULL,
    count          INTEGER NOT NULL CHECK (count >= 0),
    outcome        TEXT NOT NULL,
    generation     INTEGER,
    generationRead TEXT NOT NULL,
    turnState      TEXT,
    CHECK ((generationRead = 'measured') = (generation IS NOT NULL)),
    CHECK ((caller = 'operator') = (turnState IS NULL)),
    CHECK ((caller = 'operator') = (generationRead = 'not-a-session'))
  );
  CREATE INDEX read_ledger_door_at ON read_ledger (door, at);`,
  // Migration 2 (Overlord W2, private names B, Task 4): the operator's uploaded private-name list, as keyed hashes only. One
  // list row (`id = 1`): when it was uploaded, how many rows the operator sent, and its generation, which each upload raises
  // (the reader's cache key). The entries are what `entriesOf` made under the server's key, in their order, the canary at
  // `pos` 0. No name is ever stored. One writer, `OperatorModelStore.replacePrivateNames`.
  `CREATE TABLE private_name_list (
    id         INTEGER PRIMARY KEY CHECK (id = 1),
    uploadedAt INTEGER NOT NULL,
    rows       INTEGER NOT NULL CHECK (rows >= 0),
    generation INTEGER NOT NULL CHECK (generation >= 1)
  );
  CREATE TABLE private_name_entries (
    pos  INTEGER PRIMARY KEY CHECK (pos >= 0),
    h    TEXT NOT NULL,
    f    TEXT NOT NULL,
    n    INTEGER NOT NULL CHECK (n >= 1),
    mode TEXT NOT NULL
  );`,
  // Migration 3 (Overlord W1, the chat, Task 2, question 4): the chat's off-the-record toggle (spec §9.4 rule 9). A message sent
  // under it is still recorded and answered, but no feed learns from it. A row written before the column reads 0, which is right:
  // no toggle existed. One writer, `recordMessage`'s insert (`single-definition/writers-map.test.ts`).
  'ALTER TABLE operator_messages ADD COLUMN offRecord INTEGER NOT NULL DEFAULT 0 CHECK (offRecord IN (0, 1));',
  // Migration 4 (Overlord W1, the chat, PR B, Task 5; operator item 327): the Overlord's replies, one row a main-thread turn of the
  // designated session that ended with text, recorded when the turn ends. A table of its own, never among the operator's
  // messages (slug `replies-are-their-own-table`). Ids come from the privacy journal's one issued-id sequence, shared with the
  // messages, with its existing record kind (slug `reply-ids-ride-the-one-id-sequence`, call 1888), never from SQLite.
  // One key a turn: the session and its last assistant entry, so a resent report is a replay. One writer, `recordReply`.
  `CREATE TABLE overlord_replies (
    id         INTEGER PRIMARY KEY,
    at         INTEGER NOT NULL,
    turnAt     INTEGER NOT NULL,
    sessionId  TEXT NOT NULL,
    term       INTEGER NOT NULL,
    entryUuid  TEXT NOT NULL,
    sha256     TEXT NOT NULL,
    text       TEXT NOT NULL,
    cut        INTEGER NOT NULL CHECK (cut IN (0, 1)),
    inReplyTo  INTEGER,
    offRecord  INTEGER NOT NULL CHECK (offRecord IN (0, 1))
  );
  CREATE UNIQUE INDEX overlord_replies_entry ON overlord_replies (sessionId, entryUuid);
  CREATE INDEX overlord_replies_at ON overlord_replies (at);`,
  // Migration 5 (Overlord W2r PR 3, the rows; spec §3.9 C95; plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md,
  // Task 2): the research lane's rows and the egress doors' count. A question's state moves only through `RESEARCH_MOVES` (L0);
  // no word sits in a `CHECK`. `fields`, `seeds` and `verdicts` are JSON, every text part masked; a verdict names a check's word,
  // a seed's index and its reason, never a name. One question an operation key per generation (ruling 6): a retried ask answers
  // the first id. Question ids appear on ledger lines; deletion never reissues them within this database. Pages and records
  // get their writers in PRs 4 and 5. `egress_refusals` holds no text: when and which door, and
  // whether the ask was throttled (a throttled ask does not count). One writer for every table, `researchStore.ts`, called from
  // `OperatorModelStore`; kept under the response rows' setting (pages seven days), and wiped by `wipeResearchInTx`.
  `CREATE TABLE research_questions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    at         INTEGER NOT NULL,
    generation INTEGER,
    opKey      TEXT,
    mode       TEXT NOT NULL,
    ask        TEXT NOT NULL,
    fields     TEXT NOT NULL,
    seeds      TEXT NOT NULL,
    verdicts   TEXT NOT NULL,
    state      TEXT NOT NULL,
    cause      TEXT,
    settledAt  INTEGER,
    fetches    INTEGER NOT NULL DEFAULT 0,
    searches   INTEGER
  );
  CREATE INDEX research_questions_at ON research_questions (at);
  CREATE UNIQUE INDEX research_questions_op_key ON research_questions (generation, opKey) WHERE opKey IS NOT NULL;
  CREATE TABLE research_pages (
    id         INTEGER PRIMARY KEY,
    questionId INTEGER NOT NULL,
    at         INTEGER NOT NULL,
    url        TEXT NOT NULL,
    host       TEXT NOT NULL,
    status     TEXT NOT NULL,
    reason     TEXT,
    sha256     TEXT,
    text       TEXT,
    cut        INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX research_pages_question ON research_pages (questionId);
  CREATE INDEX research_pages_at ON research_pages (at);
  CREATE TABLE research_records (
    id         INTEGER PRIMARY KEY,
    questionId INTEGER NOT NULL,
    at         INTEGER NOT NULL,
    attempt    INTEGER NOT NULL,
    record     TEXT NOT NULL,
    verdict    TEXT NOT NULL
  );
  CREATE INDEX research_records_question ON research_records (questionId);
  CREATE TABLE egress_refusals (
    id        INTEGER PRIMARY KEY,
    at        INTEGER NOT NULL,
    door      TEXT NOT NULL,
    throttled INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX egress_refusals_at ON egress_refusals (at);`,
];

/** The research lane's tables, in migration 5's order: the wipe form deletes every one (`researchStore.ts#wipeResearchInTx`),
 *  and a census holds this list equal to the tables the migration creates. */
export const RESEARCH_TABLES = ['research_questions', 'research_pages', 'research_records', 'egress_refusals'] as const;

/** Derived, never hand-edited beside the array. */
export const OPERATOR_MODEL_SCHEMA_VERSION = OPERATOR_MODEL_MIGRATIONS.length;
