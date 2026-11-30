# Comments on a document section: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in reader comments on one section of a Markdown document in the console's Docs reader. The comment
reaches the coordinator of the programme that owns the document, privately and as data. Queued, Read and Answered are
shown apart, as the spec below designs.

**Architecture:** Four waves.
- **SC1, identity and ownership.** The shared text rule and section line check, and the owner decider over the two
  existing ties (an open run's branch on a branch view, and the programme's pinned spec), with the coordinator proven
  by a fresh registry reading. It also adds the destination read, and measures what the later waves rely on.
- **SC2, the accepted record.** The pinned whole read, which admits a draft only when it is committed. One `coord.db`
  table whose states are times. The send door stores a row and queues one record-only notice through
  `insertSystemMailTx` in one transaction, keyed by `requestId` alone. It also adds the console's list and the erase
  lane.
- **SC3, the coordinator's side.** The list, read and answer doors behind the box token and ownership, the fenced
  envelope, one answer push, the reader's Notify, the client rows and the skill reference.
- **SC4, the reader's action.** It ships in the console once the session drawer lands.

**Tech Stack:** TypeScript; Fastify (server); `node:sqlite` `coord.db`; React 19 (PWA); `ccd/ccrc-api` (bash); vitest,
and the browser leg under `pwa/browser/*.browser.test.ts`.

**Spec:** `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md`. Read it first. Its §1 rulings K1 to K9
and §12 rulings S1 to S10 are not reopened. Its §10 lists every door and refusal word by wave, and its §11 threats T1 to
T11 are the source of the guards below.

## Global Constraints

- Design wave 77 builds nothing. Every task below belongs to a later build run; this file is that run's plan.
- The three choices under the spec's "Waiting on you" (coverage, retention, visibility) are built to their recommended
  defaults unless the operator rules otherwise before the wave that carries them dispatches:
  - coverage is SC1.3;
  - retention is SC2.5;
  - visibility is the doors of SC2.3 and SC3.1.
- Nothing new is stored for ownership: no table, no migration and no claim door. The goals pin door is not touched.
- Rings:
  - `shared/docComments.ts` and `shared/plainNote.ts` are L0. They import only `shared/` siblings and no `node:*`.
  - `server/src/coord/docCommentsPolicy.ts` is L1: pure, with no `fs`, no fastify, no clock read and no registry read.
  - `server/src/coord/docCommentsPorts.ts` is L2: the pinned-read port, declared by this consumer.
  - `server/src/coord/docCommentsStore.ts` is L3, the one writer of `doc_comments`.
  - `server/src/coord/docCommentsRoutes.ts` (the reader's doors), `docCommentsCoordRoutes.ts` (the coordinator's doors)
    and `docCommentsEraseLane.ts` are L4.
  - The pinned-read adapter is the docs plugin's, in `server/src/docs/routes.ts`, over `DocsReader`, as the artifact
    tier's tree adapter is. Composition is in `server/src/server.ts#buildServer`.
  - Context: C5 Coordination for the new server files, C9 Docs for the adapter and the PWA files. The ring-context table
    already covers them by directory.
- `shared/api.ts` is at its growth cap: new vocabulary goes in the two new L0 files and in `shared/refusal.ts`'s new
  `DOC_COMMENT_REFUSALS` map, never there.
- No new dependency. No change to `@synapsium-labs/pinax-lib`, the reader frame's sandbox, its message channel or the
  shell CSP. No change to `server/src/review/**`: R4 stays its own path, and its carry (`admitComment` calls
  `admitNoteText`) is recorded for the R4 wave.
- The words of a comment, an answer, a heading label or a path never reach a log line, a feed row, a refusal body, a
  notice, a push or the Overlord's board. Only ids, digests and vocabulary words do.
- Each refusal word is added in the wave whose door first sends it, with its status, in `DOC_COMMENT_REFUSALS` (the
  spec's §10 table). None goes into `GENERIC_REFUSALS`, and `no-owner` is not reused.
- Every guard ships with a test measured red with the guard deleted or mutated, and the PR says which (the Mutation rows
  table). Characterization comes first wherever code moves.
- Every test and typecheck runs through `ccrc test -- <command>`, one file at a time, in the foreground, with a tool
  timeout of at least 600000 ms. Use fixture HOMEs only (`makeCcdHarness`); never run `ccd` against the live `$HOME`.
- Fixtures use neutral names only: `project-a`, `programme-a`, `lane-a`. This repository is public: scan every changed
  file for private names before each commit and before the push. Push once per round (D-8397).
- A door is added, in the same commit, to every census entry the spec's §10 names for it:
  - its hand-kept list in `box-token-census.test.ts`;
  - `auth-gate.test.ts` (the file scan and its count, `FLAG_AWARE`, and the EXEMPT reason count for a box-token door);
  - `MASKED_GET_ROUTES` for a read;
  - the repository instructions' coordination paragraph, the README's auth paragraph and `auth/gate.ts`'s count prose,
    wherever the census reads them.
- Promise: the spec's delta is none. Each build PR states its own delta in its body. SC4's PR ships the first
  behaviour a reader sees, so it writes the delta if the review judge asks for one.

## Review Focus

| Input or condition | Expected behaviour | Owning test |
|---|---|---|
| The same `requestId` is sent twice after a lost answer, after a re-sign-in, with the first notice already acked | The second answers the first receipt with `replay: true`; one row, one notice | SC2.3 `replay after re-sign-in` |
| The same `requestId` with other text, another section or another project | `key-conflict`; nothing stored; the draft stays | SC2.3 `key with other comment` |
| The programme is handed over between the preview and the send | `owner-changed`; nothing stored | SC2.3 `binding moved after the preview` |
| A seeded binding with no stored uuid, its session present with a readable uuid | Delivered, with the registry's uuid recorded | SC1.3, SC2.3 |
| A draft view whose bytes differ from the head commit | `draft-uncommitted`; nothing stored | SC2.2 |
| A branch with two open runs, or a spec pinned by two programmes | `owner-ambiguous`; nothing sent | SC1.3 |
| A heading inside a quote or a list item | Neither offered nor accepted | SC1.2, SC4.1 |
| A comment, a label or a path holding a run of backticks longer than three, or a forged header line | The envelope's fence is longer than any run in it, and every header stays above `--` | SC3.2 |
| The old coordinator reads after a hand-over | `comment-not-yours`, with the same detail as for a missing comment | SC3.1 |
| A new comment's notice | Recorded, never pushed; the answer pushes once | SC2.4, SC3.3 |
| A restore brings back erased words | The next erase pass erases them again | SC2.5 |

---

## Waves and file ownership

The waves run one after another. SC4 also waits for the session drawer wave, which owns the reader's host.

| Wave | Tasks | Claims (create or modify) | Depends on |
|---|---|---|---|
| SC1 identity and ownership | SC1.1-SC1.4 | new `shared/docComments.ts`, `shared/plainNote.ts`, `server/src/coord/docCommentsPolicy.ts`, `docCommentsStore.ts` (the read half), `docCommentsRoutes.ts`; `shared/refusal.ts` (SC1's words); `server/src/server.ts` (composition, `MASKED_GET_ROUTES`); `server/test/box-token-census.test.ts`, `auth-gate.test.ts`, `secret-mask.test.ts`; new `server/test/doc-comments-heading.test.ts`, `plain-note.test.ts`, `doc-comments-owner.test.ts`, `doc-comments-destination.test.ts`; new `pwa/test/doc-comment-heading-lines.test.ts`, new `pwa/browser/docs-explicit-place.browser.test.ts`; a task note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`; `CLAUDE.md` and `README.md` where the census asks | none |
| SC2 the accepted record | SC2.1-SC2.5 | `server/src/coord/docCommentsPorts.ts` (new), `docCommentsStore.ts`, `docCommentsPolicy.ts`, `docCommentsRoutes.ts`, new `docCommentsEraseLane.ts`; `server/src/coord/schema.ts` (one migration); `server/src/docs/routes.ts` (the adapter factory); `server/src/server.ts`; `server/src/watch.ts` (one record-only predicate, the erase sweep call); `server/src/laneSchedule.ts` (one row); `shared/docComments.ts`; `shared/refusal.ts` (SC2's words); the census, gate and mask tests; new `server/test/single-definition/doc-comments.test.ts`; new `server/test/doc-comments-pinned-read.test.ts`, `doc-comments-send.test.ts`, `doc-comments-send-tx.test.ts`, `doc-comments-reads.test.ts`, `doc-comments-push.test.ts`, `doc-comments-erase.test.ts`, `doc-comments-no-words.test.ts`; `CLAUDE.md` | SC1 merged |
| SC3 the coordinator's side | SC3.1-SC3.5 | new `server/src/coord/docCommentsCoordRoutes.ts`; `docCommentsStore.ts`, `docCommentsRoutes.ts` (Notify); `server/src/coord/envelope.ts` (one exported renderer beside the mail's); `server/src/auth/gate.ts` (three EXEMPT rows, the count prose); `server/src/server.ts` (composition, the push port, `MASKED_GET_ROUTES`); `shared/docComments.ts`; `shared/refusal.ts` (SC3's words); `ccd/ccrc-api` (three rows, the header's row count); new `ccd/coordinator-skill/references/doc-comments.md`; the census, gate, mask and client tests (`ccrc-api-closed.test.ts`, `ccrc-api.test.ts`'s pinned length); new `server/test/doc-comments-coord.test.ts`, `doc-comments-envelope.test.ts`, `doc-comments-answer-push.test.ts`, `doc-comments-renotify.test.ts`, `ccrc-api-comments.test.ts`; `CLAUDE.md`, `README.md` (the auth paragraph's derived counts) | SC2 merged |
| SC4 the reader's action | SC4.1-SC4.4 | `pwa/src/lib/renderTree.ts` (`renderedHeadings`), `pwa/src/lib/readerRenderJob.ts` (a `headings` job), `pwa/src/lib/api.ts` (four calls), new `pwa/src/docs/comments/**`, one mount each in the reader's header and the session drawer's header (the hosts the drawer wave leaves), `pwa/test/control-census.test.ts`, `pwa/test/tap-targets.test.tsx`, `pwa/design/audit.mjs`, new `pwa/test/docs-comments-*.test.ts(x)`, new `pwa/browser/docs-comments.browser.test.ts`; the README's Docs section | SC3 merged, and the session drawer wave merged |

## Deviation numbers needed before dispatch

The coordinator has these issued before each wave dispatches and names them in the brief. Each is defined in this
plan's "Deviations found" by the wave that uses it. A wave that finds no deviation for a row leaves its number unused
and says so.

| Wave | Count | What each records |
|---|---|---|
| SC1 | 2 | the line check standing in for a server parse, with its fence residual; a dispatched run's branch as ownership evidence for a branch view |
| SC2 | 3 | the comment record as a store legitimately different from mail, items, relayed requests, the private store and R4 (spec §6); the record-only `doc-comment:` notice on the existing `operator` sender; the erase as a new `LANE_SCHEDULE` row, no existing sweep erasing such rows |
| SC3 | 2 | a read door that records Read; the `ccrc-doc-comment` envelope, with document text below its separator |
| SC4 | 2 | the new reader control against the control census and tap budgets; the lazy headings job, and the client's line correction if SC1.1 measures one |

Nine in all.

---

## Wave SC1 — identity and ownership

### Task SC1.1: Measure before building

**Files:**
- Create: `pwa/test/doc-comment-heading-lines.test.ts` (characterization: green on `main`)
- Create: `pwa/browser/docs-explicit-place.browser.test.ts` (characterization: green on `main`)
- Create: a task note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`

**Interfaces:** none produced.

- [ ] **Step 1: Write the line characterization.** Render documents through the worker's own path
  (`renderTree.ts#parseRendered` over the library's render). Use these cases: an ATX heading; a Setext heading of two
  content lines; front matter; CRLF; a lone CR; a heading inside a quote; a heading inside a list item; two headings
  with one title. For each heading element, pin its tag, id and `data-line`. Assert that `data-line`'s first number is
  the heading's first source line in the file as read. For the quote and list cases, assert that it names the
  container's line.
- [ ] **Step 2: Write the browser characterization.** In a real browser, open a Markdown document, scroll past three
  headings, then click one in the contents. Record which `onHash` calls the host saw, and what the explicit place holds
  after each act.
- [ ] **Step 3: Run** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run test/doc-comment-heading-lines.test.ts`.
  Then run `cd pwa && ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/docs-explicit-place.browser.test.ts`.
  Expected: PASS on `main` for both. A row that does not hold is not fixed here: it is recorded in the note, and SC4.1
  corrects it in the one client function (its deviation row).
- [ ] **Step 4: Measure the live facts, read-only.**
  - how many programmes have `specPath`, and how many of those have `homeProject`;
  - whether every `homeProject` and every open run's `project` is a Docs project name;
  - how many spec paths two live programmes share;
  - how many open runs share a branch;
  - the format of `runs.branch` beside the pin's branch on a branch view;
  - how many bindings store no uuid.

  Record the counts in the note. The worker asks the coordinator for them by mail if it cannot read the store
  read-only itself.
- [ ] **Step 5: Commit** `test(docs): heading lines and the explicit place, characterized (SC1.1)`.

### Task SC1.2: L0 vocabulary, the text rule and the line check

**Files:**
- Create: `shared/docComments.ts`, `shared/plainNote.ts`
- Test: `server/test/doc-comments-heading.test.ts`, `server/test/plain-note.test.ts`

**Interfaces:**
- Produces:
  - `interface DocSectionLines { line: number; lineEnd: number; level: 1 | 2 | 3 | 4 | 5 | 6 }`;
  - `sourceLines(text: string): string[]`: the parser's line model (`\r\n`, a lone `\r`, `\n`);
  - `headingAtLines(text: string, s: DocSectionLines): { ok: true; label: string } | { ok: false }`: the spec's §4
    table. The label passes `shared/unprintable.ts#stripLine` and is cut to `DOC_COMMENT_LABEL_MAX_CHARS = 200` at a code
    point;
  - `DOC_COMMENT_MAX_CHARS = 2000`, `DOC_COMMENT_ANSWER_MAX_CHARS = 2000`, `DOC_COMMENT_OPEN_PER_PROGRAMME = 50`,
    `DOC_COMMENT_PER_HOUR = 30`, `DOC_COMMENT_REQUEST_ID_RE = /^[A-Za-z0-9_-]{16,64}$/`;
  - `admitNoteText(text: string, maxChars: number): { ok: true; text: string } | { ok: false; why: 'too-long' | 'empty' }`
    in `shared/plainNote.ts`: `stripMultiline`, then trim, then measure in characters. R4's `admitComment` calls it when
    R4 is built.

- [ ] **Step 1: Write the failing tests.**
  - ATX headings at levels 1 to 6 pass.
  - Refused: seven `#`; `#x` (no space); four leading spaces (three pass); a heading in a quote (`> ## x`); a heading
    in a list item (`- ## x`).
  - A closing `#` run is dropped from the label.
  - Setext: `=` passes as level 1 and `-` as level 2, over one and two content lines; a blank content line is refused.
  - Refused: `lineEnd` before `line`, a line past the end, and a level that does not match.
  - CRLF and a lone CR give the same lines as LF.
  - The label loses an escape, a C1 control and a bidi override, and is cut at 200 characters at a code point.
  - The fence residual is pinned: a `#` line inside a code fence is accepted, as the spec states.
  - The text rule removes a NUL, an escape, a C1 control, U+202E and U+200B. It keeps a tab and a newline. It refuses
    2001 characters, and an all-space text as `empty`.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-comments-heading.test.ts`, then
  `test/plain-note.test.ts`. Expected: FAIL (the modules do not exist).
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Run** them, then `test/rings` and `test/single-definition`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the section line check and the plain-note rule (SC1.2)`.

### Task SC1.3: The owner decider and its facts

**Files:**
- Create: `server/src/coord/docCommentsPolicy.ts` (`ownerOf`, `recipientOf`), `server/src/coord/docCommentsStore.ts`
  (the read half: `ownerFactsOf`)
- Modify: `shared/refusal.ts` (`DOC_COMMENT_REFUSALS` with SC1's words: `not-markdown` 400, `document-unowned` 409,
  `owner-ambiguous` 409, `owner-unmeasured` 503, `coordinator-unmeasured` 503; joined to `RouteRefusal` and
  `REFUSAL_STATUS`)
- Test: `server/test/doc-comments-owner.test.ts`

**Interfaces:**
- Consumes: `shared/programmeLifecycle.ts#isEnded`, `#coordinatorLineOf`, `CoordinatorRegistryReading`.
- Produces:
  - `ownerFactsOf(db, doc: { project; section; path; branch: string | null }): { ok: true; runTies; specTies } | { ok: false }`.
    It reads the open runs whose `project` and `branch` equal the document's, and the programmes whose `specPath` equals
    `docRepoPath('specs', path)` and whose `homeProject` equals `project`. Each comes with its stored state,
    placeholder and binding.
  - `ownerOf(facts): { ok: true; program } | { ok: false; word: 'document-unowned' | 'owner-ambiguous' }`. The run tie
    wins on a branch view.
  - `recipientOf(owner, reading): { ok: true; session; uuid } | { ok: false; word }`. The rows of the spec's §5 table.
  - `branchOfPin(pin): string | null`. A draft's `branch`, or a committed `servedRef` with exactly one qualified prefix
    removed.

- [ ] **Step 1: Write the failing tests.**
  - One row per line of the spec's §5 table.
  - The run tie wins over the spec tie on a branch view. The default view answers only the spec tie.
  - Two open runs on one branch, and two programmes pinning one spec, answer `owner-ambiguous` naming both.
  - A terminal run is no tie.
  - `specPath` is compared byte for byte: a `./` segment, a trailing space and another case each match nothing.
  - A `homeProject` other than the document's is no tie.
  - Open, Active, Idle and Paused programmes all deliver.
  - A binding with no stored uuid, its session present with a readable uuid, delivers with that uuid.
  - A stored uuid other than the registry's answers `no-coordinator`.
  - An unreadable registry, or a present session with no readable uuid, answers `coordinator-unmeasured`, never folded
    into `no-coordinator`.
  - `branchOfPin` removes `refs/heads/` or `refs/remotes/origin/` once, and nothing else.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-comments-owner.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the read and the deciders. The deciders read nothing; the read decides nothing.
- [ ] **Step 4: Run** it, `test/rings` and `test/refusal-status.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): who owns a document, from the run tie and the spec tie (SC1.3)`.

### Task SC1.4: The destination read and its censuses

**Files:**
- Create: `server/src/coord/docCommentsRoutes.ts` (`GET /api/doc-comments/destination`)
- Modify: `server/src/server.ts` (composition; `MASKED_GET_ROUTES`), `server/test/box-token-census.test.ts` (a lane
  source and a hand-kept list for the file, checked both ways), `server/test/auth-gate.test.ts` (the file's scan and
  count, `FLAG_AWARE`), `server/test/secret-mask.test.ts`; `CLAUDE.md` and `README.md` where the census asks
- Test: `server/test/doc-comments-destination.test.ts`

**Interfaces:**
- Produces: `GET /api/doc-comments/destination?project&section&path[&branch]`. It answers
  `{ok: true; programme; coordinator}`, or one refusal of SC1.3 with its words, `not-markdown` or `bad-request` from the
  path check (`isDocsProject`, `isDocsSection`, `isDocsRelPath`, `.md`), and the account gate's `auth-off` dark.

- [ ] **Step 1: Write the failing tests.**
  - Each refusal comes in its order.
  - A path outside the section grammar, and one not ending in `.md`, are refused before any read.
  - The answer never names a recipient taken from the query.
  - Dark answers `auth-off`.
  - The census and mask suites go red with the door's list entry, its mask entry or its paragraph sentence removed.
- [ ] **Step 2: Run** each test file above, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** the door, its composition and the census entries.
- [ ] **Step 4: Run** them, then `test/rings`, `test/single-definition`, `test/anchors.test.ts` and
  `test/citations.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): a document's comment destination (SC1.4)`.

---

## Wave SC2 — the accepted record and its notice

### Task SC2.1: The record's table and its one writer

**Files:**
- Modify: `server/src/coord/schema.ts` (the next slot: `doc_comments` with the columns of the spec's §6, a unique index
  on `requestId`), `server/src/coord/docCommentsStore.ts` (`acceptCommentInTx`, `replayOf`, `countsOf`)
- Create: `server/test/single-definition/doc-comments.test.ts` (the one writer of the table, the migration's SQL named as
  its one exemption)
- Test: `server/test/doc-comments-send-tx.test.ts` (store rows), `server/test/coord-db.test.ts`

**Interfaces:**
- Produces: `acceptCommentInTx(db, row, mail: () => { mailId: number })`: one insert and its mail id, in the caller's
  transaction. `replayOf(db, requestId)` and `countsOf(db, program, since)` are its reads.

- [ ] **Step 1: Write the failing tests.**
  - A second row with one `requestId` fails at the index.
  - A throw inside the mail callback leaves no row.
  - The census finds no second writer, and goes red on a planted one.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the table and the writer.
- [ ] **Step 4: Run** them and `test/programme-lifecycle-migration.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the doc_comments table and its one writer (SC2.1)`.

### Task SC2.2: The pinned whole read

**Files:**
- Create: `server/src/coord/docCommentsPorts.ts` (`DocsPinnedRead`)
- Modify: `server/src/docs/routes.ts` (a factory for `DocsPinnedRead` over `DocsReader.show`, through the docs lane,
  whole reads only, at `DOCS_MAX_DOC_BYTES`), `server/src/server.ts` (composition)
- Test: `server/test/doc-comments-pinned-read.test.ts`

**Interfaces:**
- Produces: `DocsPinnedRead.read(project, pin, signal): Promise<{ ok: true; text: string; committed: DocPin } | { ok: false;
  word: 'draft-uncommitted' | 'version-moved' | 'version-unreadable' | 'too-large' }>`.
  - It never throws.
  - A committed pin reads once.
  - A draft pin reads at its pin, then at its `head`. It answers `draft-uncommitted` when the two sha256 differ, and
    otherwise a committed pin at `head`.
  - `draft-changed` maps to `version-moved`. The commit words, the worktree words, `docs-busy` and invalid UTF-8 map to
    `version-unreadable`.

- [ ] **Step 1: Write the failing tests** over a fake `DocsReader`. Cover each mapping; a draft equal to its head; a draft
  that differs; a committed read that passes the listed blob when the server holds one; and nothing cached across pins.
- [ ] **Step 2: Run** `cd server && ccrc test -- ./node_modules/.bin/vitest run test/doc-comments-pinned-read.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the port and the adapter.
- [ ] **Step 4: Run** it and `test/rings`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the committed whole read for section comments (SC2.2)`.

### Task SC2.3: The send door and the console's reads

**Files:**
- Modify: `server/src/coord/docCommentsRoutes.ts` (`POST /api/doc-comments`, `GET /api/doc-comments`),
  `server/src/coord/docCommentsPolicy.ts` (`replayVerdict`, `countsVerdict`), `shared/docComments.ts`
  (`docCommentSubject`, `docCommentNoticeBody`, the wire types), `shared/refusal.ts` (SC2's words:
  `section-not-found`, `draft-uncommitted`, `version-moved`, `owner-changed` 409; `version-unreadable` 503;
  `too-long`, `empty` 400), `server/src/server.ts` (`MASKED_GET_ROUTES`), the census, gate and mask tests, `CLAUDE.md`
- Test: `server/test/doc-comments-send.test.ts`, `server/test/doc-comments-reads.test.ts`

**Interfaces:**
- Consumes: `DocsPinnedRead`, `headingAtLines`, `admitNoteText`, `ownerFactsOf`, `ownerOf`, `recipientOf`,
  `coordinatorReadingOf`, `insertSystemMailTx`, the account gate.
- Produces:
  - `POST /api/doc-comments {requestId, project, pin, section, expect, text}`. It answers
    `{ok: true; comment: DocCommentReceipt; replay?: true}`, or one refusal of the spec's Figure 1, in that order. The
    order of work is the spec's §6.
  - `GET /api/doc-comments[?project&section&path][&before&limit]`. It answers `{ok: true; comments: DocCommentRow[]}`,
    every comment of this console, each with its state from its times, its words and answer (null once erased), and
    who it was sent to beside who leads the programme now.

- [ ] **Step 1: Write the failing tests.**
  - Each refusal of Figure 1 comes in its order, storing nothing and queuing no mail.
  - An accepted send writes one row and one system mail from `operator` (kind `status`, subject `doc-comment:<id>`).
    The mail body holds neither the words, the path nor the label.
  - A replay after a re-sign-in (another actor text) answers the first receipt. So does a replay after the document
    moved, and an erased row's key.
  - A replay with other text, pin, lines or project answers `key-conflict`.
  - A binding moved after the preview answers `owner-changed`.
  - A throw inside `insertSystemMailTx` rolls the row back and answers `unavailable`.
  - The 51st open comment of a programme, and the 31st comment of this console in an hour, answer `too-many`.
  - The list shows every comment whatever the sign-in, and the three states from the times.
  - Dark, both doors answer `auth-off`.
- [ ] **Step 2: Run** each file, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** the deciders and the doors.
- [ ] **Step 4: Run** them, then `test/mail-hardening.test.ts`, `test/mail-deliveries-writer.test.ts`, the census, gate
  and mask suites, and `test/refusal-status.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): accept a section comment with one reference-only notice (SC2.3)`.

### Task SC2.4: The notice is record-only, and no words leak

**Files:**
- Modify: `shared/docComments.ts` (`isDocCommentMail`), `server/src/watch.ts` (the predicate joins `pushNewMail`'s
  record-only list)
- Test: `server/test/doc-comments-push.test.ts`, new `server/test/doc-comments-no-words.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - A `doc-comment:` notice from `operator` is recorded and never pushed.
  - Any other `operator` mail still pushes.
  - The no-words scan reads the new server files' `console.warn`, refusal, mail and push calls, and goes red on a
    planted `text`, `label` or `path` in one.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the predicate.
- [ ] **Step 4: Run** them and the watcher's push suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): a comment's notice is record-only (SC2.4)`.

### Task SC2.5: The erase lane

**Files:**
- Create: `server/src/coord/docCommentsEraseLane.ts`
- Modify: `server/src/coord/docCommentsStore.ts` (`eraseDueInTx`), `server/src/coord/docCommentsPolicy.ts` (`eraseDue`),
  `shared/docComments.ts` (`DOC_COMMENT_RETENTION_MS = 7776000000`, ninety days, the spec's recommended default),
  `server/src/laneSchedule.ts` (one hourly row, as `sequenceRetention`), `server/src/watch.ts` (the sweep call, never
  awaited, as `sweepSequenceRetention`)
- Test: `server/test/doc-comments-erase.test.ts`, `server/test/lane-schedule.test.ts`

**Interfaces:**
- Produces:
  - `eraseDue(row, programme, now): boolean`;
  - one lane pass that erases what it answers, clearing the words, the answer and both digests and stamping
    `erasedAt`.

- [ ] **Step 1: Write the failing tests.**
  - A comment answered 90 days ago is erased.
  - An unanswered comment on a live programme never is.
  - A programme ended 90 days ago has its unanswered comments erased.
  - An erase keeps the ids, the pin, the lines, the label and the times, and drops both digests.
  - A restored row with words past the age is erased again on the next pass.
  - An unreadable store erases nothing and logs one line.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the decider, the writer, the lane and its row.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): erase section comment words by age (SC2.5)`.

---

## Wave SC3 — the coordinator's side

### Task SC3.1: The coordinator's doors

**Files:**
- Create: `server/src/coord/docCommentsCoordRoutes.ts` (`GET /api/programmes/:slug/doc-comments`,
  `POST /api/doc-comments/:id/read`, `POST /api/doc-comments/:id/answer`)
- Modify: `server/src/coord/docCommentsStore.ts` (`markReadInTx`, `answerInTx`), `server/src/auth/gate.ts` (three EXEMPT
  rows and the derived count prose), `server/src/server.ts` (composition, `MASKED_GET_ROUTES` for the list),
  `shared/refusal.ts` (SC3's words: `comment-not-yours` 404, `already-answered` 409), the census, gate and mask tests,
  `CLAUDE.md`, `README.md` (the auth paragraph's derived lane counts)
- Test: `server/test/doc-comments-coord.test.ts`

**Interfaces:**
- Produces: the three doors of the spec's §7. Each takes the box token, then attribution, then ownership at the time of
  the call. `byId` is the bound session; `byUuid` equals the stored uuid when one is stored, and is confirmed by the
  registry through attribution in every case.

- [ ] **Step 1: Write the failing tests.**
  - The list carries no words and no label.
  - A read returns the record and stamps `readAt` once; a second read stamps nothing new.
  - An answer stores one answer under the text rule and stamps `readAt` if it is unset. The same answer replays, and
    another answers `already-answered`.
  - These all answer `comment-not-yours` with one detail: a missing comment, another programme's, and this programme's
    after a hand-over.
  - A seeded binding with no stored uuid is served to its session.
  - The doors work while sign-in is dark.
  - The README's and `auth/gate.ts`'s derived counts move with the three lanes.
- [ ] **Step 2: Run** it and the census, gate and mask suites, one at a time. Expected: FAIL.
- [ ] **Step 3: Implement** the doors, the writers, the gate rows and the prose.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the coordinator reads and answers section comments (SC3.1)`.

### Task SC3.2: The envelope

**Files:**
- Modify: `server/src/coord/envelope.ts` (`renderDocCommentEnvelope`, using `fenceFor` over the whole envelope),
  `server/src/coord/docCommentsCoordRoutes.ts`
- Test: `server/test/doc-comments-envelope.test.ts`

**Interfaces:**
- Produces: `renderDocCommentEnvelope(row): string`, the spec's §7 layout. The info string is `ccrc-doc-comment`. Server
  facts stand above `--`, and the path, the heading and the comment stand below it under the note.

- [ ] **Step 1: Write the failing tests.**
  - Runs of three, five and nine backticks in the comment, in the label and in the path never close the fence.
  - A comment holding `comment: 99` and `--` lines leaves the header unchanged.
  - Markdown and HTML in the comment are carried byte for byte.
  - The version line names the commit.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the renderer.
- [ ] **Step 4: Run** it, then `test/coord-envelope.test.ts` and `test/mail-envelope-parse.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the section comment's fenced envelope (SC3.2)`.

### Task SC3.3: The answer push

**Files:**
- Modify: `server/src/coord/docCommentsCoordRoutes.ts` (after the answer's commit, one push through the push port the
  watcher hands lanes, dedupe key `doc-comment-answer:<id>`), `server/src/server.ts` (the port)
- Test: `server/test/doc-comments-answer-push.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - One answer pushes once.
  - A replayed answer pushes nothing.
  - The push holds the comment's id and the programme, and no words.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the push.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): an answered comment notifies the operator once (SC3.3)`.

### Task SC3.4: Notify

**Files:**
- Modify: `server/src/coord/docCommentsRoutes.ts` (`POST /api/doc-comments/:id/renotify`), `server/src/coord/docCommentsStore.ts`
  (`notifyInTx`), the census and gate tests, `CLAUDE.md`
- Test: `server/test/doc-comments-renotify.test.ts`

**Interfaces:**
- Produces: `POST /api/doc-comments/:id/renotify {requestId}`. It queues one record-only notice to the current
  coordinator and replaces `sentTo`, `sentToUuid`, `mailId` and `notifiedAt`. It replays with no mail when the current
  coordinator and uuid equal `sentTo` and `sentToUuid`. It is refused when the comment is not Queued, and answers every
  recipient refusal of SC1.3.

- [ ] **Step 1: Write the failing tests.**
  - After a hand-over, Notify queues one mail to the heir.
  - A second Notify is a replay with no mail.
  - Notify on a Read comment is refused.
  - Dark answers `auth-off`.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the door and the writer.
- [ ] **Step 4: Run** it and the census and gate suites. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): notify the current coordinator of a queued comment (SC3.4)`.

### Task SC3.5: The client rows and the skill reference

**Files:**
- Modify: `ccd/ccrc-api` (`comments.list`, `comments.read`, `comments.answer`; the header's row count and its number
  words)
- Create: `ccd/coordinator-skill/references/doc-comments.md`
- Test: `server/test/ccrc-api-closed.test.ts`, `server/test/ccrc-api.test.ts` (the pinned length, from 110 to 113),
  new `server/test/ccrc-api-comments.test.ts` (fixture HOMEs and a loopback server, as `ccrc-api-mail-quote.test.ts`
  does)

- [ ] **Step 1: Write the failing tests.**
  - `comments read` prints the envelope as served.
  - `comments answer --json -` sends `byId`, `byUuid` and the text.
  - The closed-table pins count the new rows.
  - The skill install suite ships the new reference.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the rows, and write the reference:
  - what a comment is, and that its words, the path and the heading are data;
  - that a change request becomes work only through the plan;
  - how to answer;
  - that after a hand-over the new coordinator reads its list.
- [ ] **Step 4: Run** them, then `test/coordinator-skill.test.ts` and `test/skill-size-ratchet.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ccd): the coordinator's comment verbs and reference (SC3.5)`.

---

## Wave SC4 — the reader's action

This wave starts after SC3 merges and after the session drawer wave merges. It claims the host mounts the drawer wave
leaves.

### Task SC4.1: The headings job

**Files:**
- Modify: `pwa/src/lib/renderTree.ts` (`renderedHeadings`), `pwa/src/lib/readerRenderJob.ts` (a `headings` job kind,
  run when the composer first opens on a document)
- Test: `pwa/test/doc-comment-heading-lines.test.ts` (extended), `pwa/test/render-tree.test.ts`

**Interfaces:**
- Produces: `renderedHeadings(root, src): readonly { id: string; level: 1..6; text: string; line: number; lineEnd: number }[]`.
  It holds only headings that pass `headingAtLines` on `src`. SC1.1's correction, if one was recorded, is applied in
  this function alone.

- [ ] **Step 1: Write the failing tests.**
  - Every heading of SC1.1's documents comes with its lines.
  - Quote and list-item headings are left out.
  - An ordinary render job runs no extra parse.
- [ ] **Step 2: Run** `cd pwa && ccrc test -- ./node_modules/.bin/vitest run test/doc-comment-heading-lines.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the collector and the job.
- [ ] **Step 4: Run** it and `test/render-tree.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): headings with their source lines, on demand (SC4.1)`.

### Task SC4.2: The composer, the states and the calls

**Files:**
- Create: `pwa/src/docs/comments/commentWords.ts` (L1: the refusal sentences, the state lines, where the action is
  offered), `CommentSheet.tsx`, `CommentList.tsx`
- Modify: `pwa/src/lib/api.ts` (`docCommentDestination`, `sendDocComment`, `docComments`, `renotifyDocComment`)
- Test: `pwa/test/docs-comments-words.test.ts`, `pwa/test/docs-comments-sheet.test.tsx`

**Interfaces:**
- Consumes: SC1.4's destination read, SC2.3's send and list, SC3.4's Notify, SC4.1's headings, and the explicit place
  (`pwa/src/docs/explicitPlace.ts`).
- Produces:
  - `commentOffer(doc): { offered: true } | { offered: false; why: string }`, the spec's §3 table;
  - `CommentSheet` with the props `{ project; pin; headings; place; onClose }`;
  - `CommentList` with the props `{ comments; onNotify }`.

- [ ] **Step 1: Write the failing tests.**
  - The destination is asked before the composer opens. With no owner it says why, and opens nothing.
  - The composer opens on the explicit place's heading when there is one. Otherwise it opens on no section, with Send
    off.
  - The picker adds "line N" for a repeated title.
  - Each refusal shows its sentence and keeps the text. The text is kept in `sessionStorage` per document pin and lines,
    and cleared on accept.
  - A retry reuses the `requestId`.
  - The three states read as the spec's §3.
  - A comment, a label and an answer holding `**x**`, `<b>` and a backtick fence render literally.
  - The action is absent for parts, HTML, raw views and the docs-folder pages, and disabled dark.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the words, the sheet, the list and the calls, with text nodes only.
- [ ] **Step 4: Run** them and `test/contrast.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the section comment composer and its states (SC4.2)`.

### Task SC4.3: The mounts and the control census

**Files:**
- Modify: the reader header and the session drawer header (one mount each), `pwa/test/control-census.test.ts`,
  `pwa/test/tap-targets.test.tsx`, `pwa/design/audit.mjs`
- Test: those suites

**Interfaces:**
- Consumes: `commentOffer`, `CommentSheet`, `CommentList`.
- Produces: one **Comment** control in each header, and "Comments from this console" in Page details.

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

**Interfaces:**
- Consumes: the whole of SC4; a fake server for the refusals.
- Produces: nothing new.

- [ ] **Step 1: Write the browser test.**
  - Open a Markdown document, jump to a section, and open Comment. See the destination, send, and see Queued.
  - A fake server answering `owner-changed` keeps the text.
  - A document with no owner shows why, and opens no composer.
  - The drawer offers the same action.

  A fast PR run does not run the browser leg: run it locally through `ccrc test`. The merge queue runs it.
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
| SC1-M3 | `shared/docComments.ts` | the label not passed through `stripLine` | `doc-comments-heading` |
| SC1-M4 | `shared/plainNote.ts` | a bespoke control strip in place of `stripMultiline` | `plain-note` bidi and zero-width rows |
| SC1-M5 | `docCommentsPolicy.ts` | the spec tie wins on a branch view | `doc-comments-owner` |
| SC1-M6 | `docCommentsPolicy.ts` | `specPath` normalised before comparing | `doc-comments-owner` |
| SC1-M7 | `docCommentsPolicy.ts` | an unreadable registry folded into `no-coordinator` | `doc-comments-owner` |
| SC1-M8 | `docCommentsRoutes.ts` | the path check skipped | `doc-comments-destination` |
| SC2-M1 | `docCommentsRoutes.ts` | the account gate skipped | `doc-comments-send` dark rows |
| SC2-M2 | `docCommentsStore.ts` | the words written into the notice | `doc-comments-send` |
| SC2-M3 | `docCommentsPolicy.ts` | a key with other text answered as a replay | `doc-comments-send` |
| SC2-M4 | `docCommentsPolicy.ts` | the key scoped to the actor | `doc-comments-send` replay after re-sign-in |
| SC2-M5 | `docCommentsRoutes.ts` | the binding not re-read inside the transaction | `doc-comments-send-tx` |
| SC2-M6 | `docs/routes.ts` adapter | a draft accepted without the head comparison | `doc-comments-pinned-read` |
| SC2-M7 | `watch.ts` | the record-only predicate removed | `doc-comments-push` |
| SC2-M8 | `docCommentsPolicy.ts` | an open comment of a live programme erased | `doc-comments-erase` |
| SC2-M9 | `docCommentsStore.ts` | the digests kept at the erase | `doc-comments-erase` |
| SC3-M1 | `docCommentsCoordRoutes.ts` | another programme's comment readable | `doc-comments-coord` |
| SC3-M2 | `envelope.ts` | the fence computed over the comment alone | `doc-comments-envelope` label and path rows |
| SC3-M3 | `docCommentsStore.ts` | Notify mails the same incarnation twice | `doc-comments-renotify` |
| SC3-M4 | `docCommentsCoordRoutes.ts` | the answer push without its dedupe key | `doc-comments-answer-push` |
| SC4-M1 | `CommentList.tsx` | a comment rendered through the Markdown component | `docs-comments-sheet` literal rows |
| SC4-M2 | `CommentSheet.tsx` | the text cleared on a refusal | `docs-comments-sheet` |
| SC4-M3 | `CommentSheet.tsx` | a default section taken without an explicit place | `docs-comments-sheet` |

## Deviations found

None defined in this design wave. The build waves define the numbers issued for them (the table above).
