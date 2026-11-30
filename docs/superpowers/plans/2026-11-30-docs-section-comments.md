# Comments on a document section: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in reader comments on one section of a Markdown document in the console's Docs reader, and the
comment reaches the coordinator of the programme that owns the document, privately, as data, with Queued, Read and
Answered shown apart, as the spec below designs it.

**Architecture:** Four waves. SC1 is the server's identity and ownership: the section line check, the `doc_owners`
record with its three callers, the recipient decider and the destination read. SC2 is the accepted record: one
`coord.db` transaction stores the comment and queues one reference-only system mail through `insertSystemMailTx`, keyed
by the reader's `requestId`, with the reader's own reads and the retention erase. SC3 is the coordinator's side: the
list, read and answer doors behind the box token and ownership, the fenced envelope, the client rows, the reader's
Notify and the skill reference. SC4 is the reader's action in the console, after the session drawer lands.

**Tech Stack:** TypeScript; Fastify (server); `node:sqlite` `coord.db`; React 19 (PWA); `ccd/ccrc-api` (bash); vitest,
and the browser leg under `pwa/browser/*.browser.test.ts`.

**Spec:** `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md`. Read it first: its §1 rulings K1 to K9 are
not reopened, and its §11 threats T1 to T10 are the source of the guards below.

## Global Constraints

- Design wave 77 builds nothing. Every task below belongs to a later build run; this file is that run's plan.
- The two choices under the spec's "Waiting on you" (retention, visibility) are built to their recommended defaults
  unless the operator rules otherwise before SC2 dispatches. A ruling changes only the constants and the visibility rows
  named in SC2.4 and SC3.2.
- Rings: `shared/docComments.ts` and `shared/plainNote.ts` are L0 (import only `shared/` siblings, no `node:*`);
  `server/src/coord/docCommentsPolicy.ts` is L1 (pure: no `fs`, no fastify, no clock read, no registry read);
  `server/src/coord/docCommentsPorts.ts` is L2 (the pinned-read port, declared by this consumer);
  `server/src/coord/docCommentsStore.ts` is L3, the one writer of `doc_owners`, `doc_comments` and `doc_comment_events`;
  `server/src/coord/docCommentsRoutes.ts` (the reader's doors) and `server/src/coord/docCommentsCoordRoutes.ts` (the
  coordinator's doors) are L4; the pinned-read adapter is the docs plugin's, in `server/src/docs/routes.ts`, over
  `DocsReader`, as the artifact tier's tree adapter is; composition in `server/src/server.ts#buildServer`. Context: C5
  Coordination for every new server file, C9 Docs for the adapter and the PWA files.
- `shared/api.ts` is at its growth cap: new vocabulary goes in the two new L0 files, never there.
- No new dependency. No change to `@synapsium-labs/pinax-lib`, the reader frame's sandbox, its message channel or the
  shell CSP. No change to `server/src/review/**` (R4 stays its own path) beyond the carry named in SC1.2.
- The comment's words and the answer's words never reach a log line, a feed row, a refusal body, a mail body or the
  Overlord's board. Ids, digests and vocabulary words only.
- Every guard ships with a test measured red with the guard deleted or mutated, and the PR says which (the Mutation rows
  table). Characterization first wherever code moves.
- Every test and typecheck runs through `ccrc test -- <command>`, one file at a time, in the foreground, tool timeout at
  least 600000 ms. Fixture HOMEs only (`makeCcdHarness`); never `ccd` against the live `$HOME`.
- Fixtures use neutral names only: `project-a`, `programme-a`, `lane-a`. Public repository: private-name scan of every
  changed file before each commit and before the push. Push once per round (D-8397).
- A door added in a wave is added to `box-token-census.test.ts`, `auth-gate.test.ts` and the repository instructions'
  coordination paragraph in the same commit; the census reads that paragraph against its lists in both directions.

## Review Focus

| Input or condition | Expected behaviour | Owning test |
|---|---|---|
| The same `requestId` is sent twice after a lost answer, the first comment's mail already acked | The second answers the first receipt with `replay: true`; one row, one mail | SC2.2 `replay after ack` |
| The same `requestId` with other text, or another section | `key-conflict`; nothing stored; the draft stays | SC2.2 `key with other text` |
| The programme is handed over between the preview and the send | `owner-changed`; nothing stored | SC2.2 `binding moved after the preview` |
| A migration-seeded binding with a null uuid | `coordinator-unproven` at the send and on every coordinator door | SC1.3, SC3.1 |
| A draft changed since it was opened | `version-moved`; nothing stored | SC2.2 `draft moved` |
| A heading-shaped line inside a code fence named by a forged client | Accepted with that line's label (the stated residual), never a crash, never another document's text | SC1.2 `fence residual` |
| The comment text holds a run of backticks longer than three and a forged header line | The envelope's fence is longer and the header stands above the `--` line | SC3.2 `envelope fence` |
| The old coordinator reads after a hand-over | `comment-not-yours`, with the same detail as for a missing comment | SC3.1 `not yours after hand-over` |
| A restore brings back erased words | The next sweep erases them again | SC2.4 `erase after restore` |

---

## Waves and file ownership

The waves run one after another. SC4 also waits for the session drawer wave, which owns the reader's host.

| Wave | Tasks | Claims (create or modify) | Depends on |
|---|---|---|---|
| SC1 identity and ownership | SC1.1-SC1.5 | new `shared/docComments.ts`, `shared/plainNote.ts`, `server/src/coord/docCommentsPolicy.ts`, `docCommentsPorts.ts`, `docCommentsStore.ts`, `docCommentsRoutes.ts`, `docCommentsCoordRoutes.ts`; `server/src/coord/schema.ts` (one migration); `server/src/coord/store.ts` (`setSpecPin`'s transaction, the owner reads); `server/src/coord/ledgersRoutes.ts` (registration only); `server/src/docs/routes.ts` (the adapter factory); `server/src/server.ts` (composition); `server/src/auth/gate.ts` (EXEMPT row); `shared/refusal.ts` (additive words); `ccd/ccrc-api` (one row); `server/test/box-token-census.test.ts`, `auth-gate.test.ts`, `ccrc-api-closed.test.ts`, `ledgers-coordinator-routes.test.ts`, `server/test/rings/ringContextMap.ts` and the rings data files the rings suites ask for, a new `server/test/single-definition/doc-comments.test.ts`; new `server/test/doc-comments-*.test.ts`, `plain-note.test.ts`, `doc-owners-*.test.ts`; new `pwa/test/doc-comment-heading-lines.test.ts`; the architecture spec's ring-context table (`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md`, C5 and C9 rows); the repository instructions (`CLAUDE.md`, the coordination paragraph) | none |
| SC2 the accepted record | SC2.1-SC2.4 | `server/src/coord/docCommentsStore.ts`, `docCommentsPolicy.ts`, `docCommentsRoutes.ts`; `server/src/coord/schema.ts` (one migration); the existing coordination sweep the erase joins (named in SC2.4 after measuring); `shared/docComments.ts`; `shared/refusal.ts`; the census and gate tests; the single-definition area file; new `server/test/doc-comments-send*.test.ts`, `doc-comments-erase.test.ts`, `doc-comments-no-words.test.ts`; `CLAUDE.md` (the coordination paragraph) | SC1 merged |
| SC3 the coordinator's side | SC3.1-SC3.4 | `server/src/coord/docCommentsCoordRoutes.ts`, `docCommentsStore.ts`, `docCommentsRoutes.ts` (Notify); `server/src/coord/envelope.ts` (one exported renderer beside the mail's); `server/src/coord/programmeLifecycleRoutes.ts` (the additive count); `shared/docComments.ts`; `ccd/ccrc-api` (three rows); new `ccd/coordinator-skill/references/doc-comments.md`; the census, gate and client tests; new `server/test/doc-comments-coord*.test.ts`, `ccrc-api-comments.test.ts`; `CLAUDE.md` (the coordination paragraph) | SC2 merged |
| SC4 the reader's action | SC4.1-SC4.4 | `pwa/src/lib/renderTree.ts` (the heading collector), `pwa/src/lib/readerRenderJob.ts` (`ReaderRenderMeta` gains the lines), `pwa/src/lib/api.ts` (five calls), new `pwa/src/docs/comments/**`, one mount each in the reader's header and the session drawer's header (the hosts the drawer wave leaves), `pwa/test/control-census.test.ts`, `pwa/test/tap-targets.test.tsx`, `pwa/design/audit.mjs`, new `pwa/test/docs-comments-*.test.tsx`, new `pwa/browser/docs-comments.browser.test.ts`; the README's Docs section | SC3 merged, and the session drawer wave merged |

## Deviation numbers needed before dispatch

The coordinator has these issued before each wave dispatches and names them in the brief. Each is defined in this
plan's "Deviations found" by the wave that uses it.

| Wave | Count | What each records |
|---|---|---|
| SC1 | 3 | `doc_owners` as a new fact with one writer and three callers; the goals pin door's second write in its own transaction; the section line check standing in for a server parse, with its fence residual |
| SC2 | 3 | the comment record as a store legitimately different from mail, items, the private store and R4 (spec §6); the `doc-comment:<id>` system-mail subject family on the existing `operator` sender; the erase joining an existing sweep |
| SC3 | 3 | a read door that records Read; the `ccrc-doc-comment` envelope beside the mail's; Notify's one-notice-per-incarnation rule instead of a re-mail at hand-over |
| SC4 | 2 | the new reader control against the control census and tap budgets; the client's line correction if SC1.1 measures one |

Eleven in all. A wave that finds no deviation for a row leaves its number unused and says so.

---

## Wave SC1 — identity and ownership

### Task SC1.1: Measure before building

**Files:**
- Create: `pwa/test/doc-comment-heading-lines.test.ts` (characterization: green on `main`)
- Create: a task note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`

**Interfaces:** none produced.

- [ ] **Step 1: Write the characterization:** render, through the worker's own path (`renderTree.ts#parseRendered` over
  the library's render), documents with an ATX heading, a Setext heading of two content lines, front matter, CRLF and a
  lone CR, a heading inside a list item, and two headings with one title. Pin, for each heading element, its tag, id and
  `data-line`, and assert that `data-line`'s first number is the heading's first source line in the file as read.
- [ ] **Step 2: Run** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run test/doc-comment-heading-lines.test.ts`.
  Expected: PASS on `main`. A row that does not hold is not fixed here: it is recorded in the note, and SC4.1 corrects
  the numbers in the client before sending (its deviation row).
- [ ] **Step 3: Measure the live ties, read-only:** how many programmes have `specPath`, how many of those have
  `homeProject`, whether every `homeProject` is a Docs project name (`isDocsProject`, and present in the Docs projects
  list), and how many spec paths two live programmes share. Record the counts in the note. The worker asks the
  coordinator for these through mail if it cannot read the store read-only itself.
- [ ] **Step 4: Commit** `test(docs): heading lines of the library's render, characterized (SC1.1)`.

### Task SC1.2: L0 vocabulary, the text rule and the line check

**Files:**
- Create: `shared/docComments.ts`, `shared/plainNote.ts`
- Modify: `shared/refusal.ts` (additive: `section-not-found`, `version-moved`, `version-unreadable`, `not-markdown`,
  `no-owner`, `owner-ambiguous`, `owner-unmeasured`, `coordinator-unmeasured`, `coordinator-unproven`, `document-owned`,
  each only if absent)
- Test: `server/test/doc-comments-heading.test.ts`, `server/test/plain-note.test.ts`

**Interfaces:**
- Produces:
  - `interface DocSectionLines { line: number; lineEnd: number; level: 1 | 2 | 3 | 4 | 5 | 6 }`;
  - `sourceLines(text: string): string[]` — the parser's line model (`\r\n`, a lone `\r`, `\n`);
  - `headingAtLines(text: string, s: DocSectionLines): { ok: true; label: string } | { ok: false }` — the spec §4 table,
    the label cut to `DOC_COMMENT_LABEL_MAX_CHARS = 200`;
  - `DOC_COMMENT_MAX_CHARS = 2000`, `DOC_COMMENT_ANSWER_MAX_CHARS = 2000`, `DOC_COMMENT_OPEN_PER_PROGRAMME = 50`,
    `DOC_COMMENT_PER_ACTOR_HOUR = 30`, `DOC_COMMENT_REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,64}$/`;
  - `admitNoteText(text: string, maxChars: number): { ok: true; text: string } | { ok: false; why: 'too-long' | 'empty' }`
    in `shared/plainNote.ts`: control characters other than `\n` removed, line endings normalised to `\n`, trimmed, then
    measured in characters. R4's `admitComment` calls it when R4 is built (a carry recorded in the wave-done mail for the
    ledger).

- [ ] **Step 1: Write the failing tests:** ATX at levels 1 to 6; seven `#` refused; `#x` (no space) refused; up to three
  leading spaces accepted, four refused; a closing `#` run dropped from the label; Setext `=` as level 1 and `-` as
  level 2 over one and two content lines; a blank content line refused; `lineEnd` before `line`, a line past the end and
  a level that does not match each refused; CRLF and lone CR give the same lines as LF; the label cut at 200 characters
  at a code point; the fence residual pinned (a `#` line inside a code fence is accepted, as the spec states); the text
  rule strips a NUL, a bell and an escape, keeps newlines, refuses 2001 characters and an all-space text.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-comments-heading.test.ts test/plain-note.test.ts`.
  Expected: FAIL (the modules do not exist).
- [ ] **Step 3: Implement** both files and the refusal words.
- [ ] **Step 4: Run** them, `test/rings`, `test/single-definition`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the section line check and the plain-note rule (SC1.2)`.

### Task SC1.3: L1 the recipient decider

**Files:**
- Create: `server/src/coord/docCommentsPolicy.ts`
- Test: `server/test/doc-comments-recipient.test.ts`

**Interfaces:**
- Consumes: `shared/programmeLifecycle.ts#isEnded`, `#coordinatorLineOf`; the registry reading's type.
- Produces: `recipientOf(owners: readonly OwnerFacts[]): { ok: true; program: string; session: string; uuid: string } |
  { ok: false; word: RecipientRefusal; detail: string }`, where `OwnerFacts` is one row's programme with its stored
  state, placeholder, binding and one registry reading, and `RecipientRefusal` is `no-owner | owner-ambiguous |
  programme-ended | programme-unknown | no-coordinator | coordinator-unmeasured | coordinator-unproven`.

- [ ] **Step 1: Write the failing tests:** one row per line of the spec §5 resolution table; an ended programme's row
  ignored beside a live one; two live rows `owner-ambiguous` naming both; Open, Active, Idle and Paused all deliver; a
  null bound uuid `coordinator-unproven` even when `coordinatorLineOf` reads `led`; an archived row `no-coordinator`; an
  unreadable registry `coordinator-unmeasured`, never folded into `no-coordinator`.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-comments-recipient.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the decider. It reads nothing and decides everything.
- [ ] **Step 4: Run** it and `test/rings`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the section comment's recipient decider (SC1.3)`.

### Task SC1.4: L3 `doc_owners`, its migration and the goals pin's write

**Files:**
- Create: `server/src/coord/docCommentsStore.ts` (the owner half)
- Modify: `server/src/coord/schema.ts` (the next migration slot: `doc_owners (program, project, section, path, at,
  byKind, by)` with an index on `(project, section, path)`, and the backfill from `specPath` with `homeProject`);
  `server/src/coord/store.ts` (`CoordStore#setSpecPin` calls `assignDocInTx` inside its transaction; `ownersOf` read)
- Create: `server/test/single-definition/doc-comments.test.ts` (one writer of the three tables, the migration's SQL
  named as the one exemption)
- Test: `server/test/doc-owners-store.test.ts`, `server/test/ledgers-coordinator-routes.test.ts` (the pin rows)

**Interfaces:**
- Produces: `assignDocInTx(db, row, now): { ok: true } | { ok: false; word: 'document-owned'; by: string }`,
  `releaseDocInTx(db, program, doc): boolean`, `ownersOf(db, doc): readonly OwnerRow[]`.

- [ ] **Step 1: Write the failing tests:** the migration writes one row per programme with both columns and none for a
  null `homeProject`; two programmes pinning one spec both get rows; a pin writes its row in its own transaction and a
  thrown mail-free failure after it rolls both back; a claim of a document another live programme owns answers
  `document-owned`; a claim of one an ended programme owns succeeds; the census finds no second writer and goes red on
  a planted one.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-owners-store.test.ts test/ledgers-coordinator-routes.test.ts test/single-definition/doc-comments.test.ts`.
  Expected: FAIL.
- [ ] **Step 3: Implement** the table, the writer, the pin's call and the read.
- [ ] **Step 4: Run** them, `test/coord-db.test.ts` and `test/programme-lifecycle-migration.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): doc_owners and the goals pin's owner row (SC1.4)`.

### Task SC1.5: L4 the claim door, the destination read and their censuses

**Files:**
- Create: `server/src/coord/docCommentsCoordRoutes.ts` (`POST /api/programmes/:slug/documents`),
  `server/src/coord/docCommentsRoutes.ts` (`GET /api/doc-comments/destination`), `server/src/coord/docCommentsPorts.ts`
  (`DocsPinnedRead`, declared here, unused until SC2)
- Modify: `server/src/server.ts`, `server/src/auth/gate.ts` (EXEMPT row, the claim lanes' reason), `ccd/ccrc-api`
  (`docs.assign`), `CLAUDE.md` (the coordination paragraph: the claim door beside the programme ledgers' coordinator
  routes, the destination read beside the session-gated doors), the architecture spec's ring-context table
- Test: `server/test/doc-owners-routes.test.ts`, `server/test/box-token-census.test.ts` (a lane source for each new
  file and a hand-kept list for each, checked both ways), `server/test/auth-gate.test.ts` (the EXEMPT reason count, the
  new file's scan and count, `FLAG_AWARE` for the destination read), `server/test/ccrc-api-closed.test.ts`

**Interfaces:**
- Produces: `POST /api/programmes/:slug/documents {byId, byUuid, section, path, assign}` answering `{ok: true}`,
  401 without the token, the attribution refusals, `not-your-programme`, `programme-provisional`, `document-owned` (409,
  naming the programme), `bad-request`; `GET /api/doc-comments/destination?project&section&path` answering
  `{ok: true; programme; coordinator}` or one recipient refusal with its words, the account gate's `auth-off` dark.

- [ ] **Step 1: Write the failing tests:** each refusal above, in order; a project other than the programme's
  `homeProject` refused; the destination read answers each recipient refusal and never names a recipient from the query;
  the censuses go red with the door's list entry or its paragraph sentence removed.
- [ ] **Step 2: Run** each test file above, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** both doors, the client row, the gate row, the paragraph sentences and the table rows.
- [ ] **Step 4: Run** them, `test/rings`, `test/single-definition`, `test/anchors.test.ts`, `test/citations.test.ts`.
  Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): claim a document; the comment's destination read (SC1.5)`.

---

## Wave SC2 — the accepted record and its mail

### Task SC2.1: The pinned-read adapter

**Files:**
- Modify: `server/src/docs/routes.ts` (a factory for `DocsPinnedRead` over `DocsReader.show`, through the docs lane, whole
  reads only, at `DOCS_MAX_DOC_BYTES`), `server/src/server.ts` (composition)
- Test: `server/test/doc-comments-pinned-read.test.ts`

**Interfaces:**
- Produces: `DocsPinnedRead.read(project, pin, signal): Promise<{ ok: true; text: string } | { ok: false; word:
  'version-moved' | 'version-unreadable' | 'too-large' | 'not-markdown' }>`. It never throws; `draft-changed` maps to
  `version-moved`, the commit and worktree words and `docs-busy` to `version-unreadable`, a non-`.md` path to
  `not-markdown` before any read, and invalid UTF-8 to `version-unreadable`.

- [ ] **Step 1: Write the failing tests** over a fake `DocsReader`: each mapping; a draft read checks `fp`; a committed
  read passes the listed blob when the server holds one; nothing is cached across pins.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-comments-pinned-read.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the adapter.
- [ ] **Step 4: Run** it and `test/rings`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the pinned whole read for section comments (SC2.1)`.

### Task SC2.2: The record, its mail and the send door

**Files:**
- Modify: `server/src/coord/schema.ts` (the next slot: `doc_comments` and `doc_comment_events` as spec §6, the unique
  indexes), `server/src/coord/docCommentsStore.ts` (`acceptCommentInTx`), `server/src/coord/docCommentsPolicy.ts`
  (`replayVerdict`, `countsVerdict`), `server/src/coord/docCommentsRoutes.ts` (`POST /api/doc-comments`),
  `shared/docComments.ts` (`docCommentSubject`, `docCommentNoticeBody`, the wire types), `shared/refusal.ts` (`owner-changed`,
  `empty`, if absent)
- Test: `server/test/doc-comments-send.test.ts`, `server/test/doc-comments-send-tx.test.ts`

**Interfaces:**
- Consumes: `DocsPinnedRead`, `headingAtLines`, `admitNoteText`, `recipientOf`, `coordinatorReadingOf`,
  `insertSystemMailTx`, the account gate.
- Produces: `POST /api/doc-comments {requestId, project, pin, section, expect, text}` answering
  `{ok: true; comment: DocCommentReceipt; replay?: true}` or one refusal of the spec's Figure 2, in that order.

- [ ] **Step 1: Write the failing tests:** each refusal of Figure 2 in its order, each storing nothing and queuing no
  mail; an accepted send writes one row, one `accepted` event and one system mail from `operator`, kind `status`,
  subject `doc-comment:<id>`, whose body holds neither the text, the path nor the label; a replay after the mail is acked
  answers the first receipt; a replay with other text, pin or lines answers `key-conflict`; the binding moved after the
  preview answers `owner-changed`; a throw inside `insertSystemMailTx` rolls back the row and answers `unavailable`;
  the 51st open comment of a programme and the 31st of an actor in an hour answer `too-many`.
- [ ] **Step 2: Run** both files, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** the tables, the writer, the deciders and the door.
- [ ] **Step 4: Run** them, `test/mail-hardening.test.ts`, `test/mail-deliveries-writer.test.ts`,
  `test/single-definition/doc-comments.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): accept a section comment with one reference-only mail (SC2.2)`.

### Task SC2.3: The reader's reads, the censuses and the no-words scan

**Files:**
- Modify: `server/src/coord/docCommentsRoutes.ts` (`GET /api/doc-comments`, with and without a document),
  `server/test/box-token-census.test.ts`, `server/test/auth-gate.test.ts` (`FLAG_AWARE`), `CLAUDE.md`
- Test: `server/test/doc-comments-reads.test.ts`, new `server/test/doc-comments-no-words.test.ts`

**Interfaces:**
- Produces: `GET /api/doc-comments?project&section&path` and `GET /api/doc-comments?before&limit` answering
  `{ok: true; comments: DocCommentRow[]}`, each row with its state (`queued`, `read`, `answered`, derived from the
  stamps), the text and the answer (null once erased), who it was sent to and who leads the programme now.

- [ ] **Step 1: Write the failing tests:** the three states derived from the stamps; an erased row shows no words; dark
  answers `auth-off`; the no-words scan reads the new server files' `console.warn`, refusal and mail calls and goes red on
  a planted `text` in one.
- [ ] **Step 2: Run** each file, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** the reads, the census entries and the paragraph sentence.
- [ ] **Step 4: Run** them and the census and gate suites. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the reader's section comment reads (SC2.3)`.

### Task SC2.4: The erase

**Files:**
- Modify: `server/src/coord/docCommentsStore.ts` (`eraseDueInTx`), `server/src/coord/docCommentsPolicy.ts` (`eraseDue`),
  `shared/docComments.ts` (`DOC_COMMENT_RETENTION_MS = 7776000000`, ninety days, the spec's recommended default), and the
  existing coordination sweep it joins: the implementer names it after reading `server/src/index.ts`'s schedulers, and a
  new timer needs a recorded reason
- Test: `server/test/doc-comments-erase.test.ts`

**Interfaces:**
- Produces: `eraseDue(row, programme, now): boolean`, and one sweep step that erases what it answers, each with an
  `erased` event.

- [ ] **Step 1: Write the failing tests:** answered 90 days ago erases; unanswered on a live programme never does; a
  programme ended 90 days ago erases its unanswered comments; an erase keeps ids, pin, lines, label, times and digests; a
  restored row with words past the age erases again on the next step.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the decider, the writer and the sweep step.
- [ ] **Step 4: Run** it and the sweep's own suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): erase section comment words by age (SC2.4)`.

---

## Wave SC3 — the coordinator's side

### Task SC3.1: The coordinator's doors

**Files:**
- Modify: `server/src/coord/docCommentsCoordRoutes.ts` (`GET /api/programmes/:slug/doc-comments`,
  `POST /api/doc-comments/:id/read`, `POST /api/doc-comments/:id/answer`), `server/src/coord/docCommentsStore.ts`
  (`markReadInTx`, `answerInTx`), `server/src/auth/gate.ts` (three EXEMPT rows), `shared/refusal.ts`
  (`comment-not-yours`, `already-answered`, if absent), the census and gate tests, `CLAUDE.md`
- Test: `server/test/doc-comments-coord.test.ts`

**Interfaces:**
- Produces: the three doors of spec §7, each box token, attribution, then ownership with the bound uuid present.

- [ ] **Step 1: Write the failing tests:** the list carries no text; read returns the record and stamps Read once; a
  second read stamps nothing new; answer stores one answer and stamps Read if absent; the same answer replays and another
  is `already-answered`; a missing comment, another programme's, and this programme's after a hand-over all answer
  `comment-not-yours` with one detail; a null bound uuid is refused `coordinator-unproven`; the doors work while sign-in
  is dark.
- [ ] **Step 2: Run** it and the census and gate suites, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** the doors, the writers, the gate rows and the paragraph sentence.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the coordinator reads and answers section comments (SC3.1)`.

### Task SC3.2: The envelope

**Files:**
- Modify: `server/src/coord/envelope.ts` (`renderDocCommentEnvelope`, using `fenceFor`), `server/src/coord/docCommentsCoordRoutes.ts`
- Test: `server/test/doc-comments-envelope.test.ts`

**Interfaces:**
- Produces: `renderDocCommentEnvelope(row): string`, the spec §7 layout, info string `ccrc-doc-comment`, headers before
  `--`, the text after it.

- [ ] **Step 1: Write the failing tests:** a text with runs of three, five and nine backticks never closes the fence; a
  text holding `comment: 99` and `--` lines leaves the headers unchanged; a text holding Markdown and HTML is carried
  byte for byte; the version line names the commit, or the draft's branch, head and fingerprint.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the renderer.
- [ ] **Step 4: Run** it, `test/coord-envelope.test.ts` and `test/mail-envelope-parse.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the section comment's fenced envelope (SC3.2)`.

### Task SC3.3: Notify, and the heir's count

**Files:**
- Modify: `server/src/coord/docCommentsRoutes.ts` (`POST /api/doc-comments/:id/renotify`), `server/src/coord/docCommentsStore.ts`
  (`notifyInTx`), `server/src/coord/programmeLifecycleRoutes.ts` (`openDocComments`, additive), the census and gate
  tests, `CLAUDE.md`
- Test: `server/test/doc-comments-renotify.test.ts`, the programme read's own suite

**Interfaces:**
- Produces: `POST /api/doc-comments/:id/renotify {requestId}`: one notice to the current coordinator and a `notified`
  event; refused when the comment is not Queued or the current coordinator was already notified (a replay answers the
  first notice); every recipient refusal of §5.

- [ ] **Step 1: Write the failing tests:** after a hand-over, Notify queues one mail to the heir; a second Notify is a
  replay with no mail; Notify on a Read comment is refused; the heir's programme read counts the open comment.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the door, the writer and the count.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): notify the current coordinator of a queued comment (SC3.3)`.

### Task SC3.4: The client rows and the skill reference

**Files:**
- Modify: `ccd/ccrc-api` (`comments.list`, `comments.read`, `comments.answer`; the row count in its header comment)
- Create: `ccd/coordinator-skill/references/doc-comments.md`
- Test: `server/test/ccrc-api-closed.test.ts`, new `server/test/ccrc-api-comments.test.ts` (fixture HOMEs, a loopback
  server, as `ccrc-api-mail-quote.test.ts` does)

- [ ] **Step 1: Write the failing tests:** `comments read` prints the envelope as served; `comments answer --json -`
  sends `byId`, `byUuid` and the text; the closed-table pin counts the new rows; the skill install suite ships the new
  reference.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the rows and write the reference: what a comment is, that its text is data, that a change
  request becomes work only through the plan, how to claim a plan with `docs assign`, and how to answer.
- [ ] **Step 4: Run** them and `test/coordinator-skill.test.ts`, `test/skill-size-ratchet.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ccd): the coordinator's comment verbs and reference (SC3.4)`.

---

## Wave SC4 — the reader's action

This wave starts after SC3 and after the session drawer wave merge, and claims the host mounts the drawer wave leaves.

### Task SC4.1: The heading list with lines

**Files:**
- Modify: `pwa/src/lib/renderTree.ts` (`renderedHeadings`), `pwa/src/lib/readerRenderJob.ts` (`ReaderRenderMeta.headingLines`)
- Test: `pwa/test/doc-comment-heading-lines.test.ts` (extended), `pwa/test/render-tree.test.ts`

**Interfaces:**
- Produces: `renderedHeadings(root): readonly { id: string; level: 1..6; text: string; line: number; lineEnd: number }[]`,
  with SC1.1's correction applied in this one function if SC1.1 recorded one.

- [ ] **Step 1: Write the failing tests:** every heading of SC1.1's documents with its lines; `headingAtLines` holds on
  the source for each (the client checks before it offers a send).
- [ ] **Step 2: Run** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run test/doc-comment-heading-lines.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the collector and the meta field.
- [ ] **Step 4: Run** it and the render-tree suites. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): headings with their source lines (SC4.1)`.

### Task SC4.2: The composer, the states and the calls

**Files:**
- Create: `pwa/src/docs/comments/commentWords.ts` (L1: the refusal sentences, the state lines, where the action is
  offered), `CommentSheet.tsx`, `CommentList.tsx`
- Modify: `pwa/src/lib/api.ts` (`docCommentDestination`, `sendDocComment`, `docComments`, `renotifyDocComment`)
- Test: `pwa/test/docs-comments-words.test.ts`, `pwa/test/docs-comments-sheet.test.tsx`

- [ ] **Step 1: Write the failing tests:** the composer opens on the section `onHash` last reported; the picker adds
  "line N" for a repeated title; the destination is named before Send; each refusal shows its sentence and keeps the text
  (kept in `sessionStorage` per document pin and lines, cleared on accept); a retry reuses the `requestId`; the three
  states read as spec §3; a comment and an answer holding `**x**`, `<b>` and a backtick fence render literally; the
  action is absent for parts, HTML, raw views and the docs-folder pages, and disabled dark.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the words, the sheet, the list and the calls, text nodes only.
- [ ] **Step 4: Run** them and `test/contrast.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the section comment composer and its states (SC4.2)`.

### Task SC4.3: The mounts and the control census

**Files:**
- Modify: the reader header and the session drawer header (one mount each), `pwa/test/control-census.test.ts`,
  `pwa/test/tap-targets.test.tsx`, `pwa/design/audit.mjs`
- Test: those suites

- [ ] **Step 1: Write the failing tests:** the census and tap rows for the new control. A control that cannot be placed
  without changing an existing entry, floor row or budget is a stop-and-ask.
- [ ] **Step 2: Run** each. Expected: FAIL.
- [ ] **Step 3: Implement** the two mounts.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): comment on a section from the reader and the drawer (SC4.3)`.

### Task SC4.4: The real browser

**Files:**
- Create: `pwa/browser/docs-comments.browser.test.ts`
- Modify: the README's Docs section

- [ ] **Step 1: Write the browser test:** open a Markdown document, scroll to a section, Comment, see the destination,
  send, see Queued; a fake server answering `owner-changed` keeps the text; the drawer offers the same action. A fast PR
  run does not run the browser leg: run it locally through `ccrc test`, and the merge queue runs it.
- [ ] **Step 2: Run** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-comments.browser.test.ts`
  (the package's `test:browser` config). Expected: PASS against SC4.3's build.
- [ ] **Step 3: Commit** `test(docs): section comments in a real browser (SC4.4)`.

---

## Mutation rows

Each row is measured red and then restored from a saved copy, with the failing count recorded in the run's Results.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| SC1-M1 | `shared/docComments.ts` | the level not compared | `doc-comments-heading` |
| SC1-M2 | `shared/docComments.ts` | four leading spaces accepted | `doc-comments-heading` |
| SC1-M3 | `shared/plainNote.ts` | control characters kept | `plain-note` |
| SC1-M4 | `docCommentsPolicy.ts` | a null bound uuid delivered | `doc-comments-recipient` |
| SC1-M5 | `docCommentsPolicy.ts` | an unreadable registry folded into `no-coordinator` | `doc-comments-recipient` |
| SC1-M6 | `docCommentsStore.ts` | a claim over a live owner accepted | `doc-owners-store` |
| SC1-M7 | `docCommentsCoordRoutes.ts` | the ownership check skipped | `doc-owners-routes` |
| SC2-M1 | `docCommentsRoutes.ts` | the account gate skipped | `doc-comments-send` dark rows |
| SC2-M2 | `docCommentsStore.ts` | the text written into the mail body | `doc-comments-send` |
| SC2-M3 | `docCommentsPolicy.ts` | a key with other text answered as a replay | `doc-comments-send` |
| SC2-M4 | `docCommentsRoutes.ts` | the binding not re-read inside the transaction | `doc-comments-send-tx` |
| SC2-M5 | `docCommentsPolicy.ts` | an open comment of a live programme erased | `doc-comments-erase` |
| SC3-M1 | `docCommentsCoordRoutes.ts` | another programme's comment readable | `doc-comments-coord` |
| SC3-M2 | `envelope.ts` | a fixed three-backtick fence | `doc-comments-envelope` |
| SC3-M3 | `docCommentsStore.ts` | Notify mails the same incarnation twice | `doc-comments-renotify` |
| SC4-M1 | `CommentList.tsx` | a comment rendered through the Markdown component | `docs-comments-sheet` literal rows |
| SC4-M2 | `CommentSheet.tsx` | the text cleared on a refusal | `docs-comments-sheet` |

## Deviations found

None defined in this design wave. The build waves define the numbers issued for them (the table above).
