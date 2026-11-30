# Comments on a document section: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in reader comments on one section of a Markdown document in the console's Docs reader. The comment
reaches the coordinator of the programme that owns the document, privately and as data. Queued, Read and Answered are
shown apart, as the spec below designs.

**Architecture:** Four waves.
- **SC1, identity and ownership:**
  - the shared text rule and line check;
  - the owner decider over the run tie and the spec tie;
  - the coordinator proven by a fresh registry reading;
  - the destination read;
  - the measurements the later waves rely on.
- **SC2, the accepted record:**
  - the committed whole read;
  - one `coord.db` table whose states are times;
  - the send door, which stores a row and queues one record-only notice through `insertSystemMailTx` in one
    transaction;
  - the console's list and the erase lane.
- **SC3, the coordinator's side:**
  - the list, read and answer doors;
  - the fenced envelope;
  - one answer notice;
  - Notify, the client rows and the reference page.
- **SC4, the action in the Docs page's reader.** It ships as soon as SC3 is on `main`. The session drawer's mount is a
  Later task.

**Tech Stack:** TypeScript; Fastify; `node:sqlite` `coord.db`; React 19; `ccd/ccrc-api` (bash); vitest, and the
browser leg under `pwa/browser/*.browser.test.ts`.

**Spec:** `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md`. Read it first. Its rulings K1 to K9
and S1 to S11 are not reopened. It is the one home of each fact this plan builds:
- ownership, ambiguity and coverage: §5;
- the record, the transaction and the notice: §6;
- the coordinator's doors, the envelope and the hand-over: §7;
- the bounds, retention and visibility: §9;
- every door's census entries and every refusal word with its status and wave: §10;
- the threats: §11.

## Global Constraints

- Design wave 77 builds nothing. Every task below belongs to a later build run.
- **The operator's three choices** (coverage, retention, visibility) are built to the spec's defaults unless the
  operator rules otherwise before the wave that carries each one: SC1.3, SC2.5, and the doors of SC2.3 and SC3.1.
- **Rings and context.** The context is C5, except the adapter and the PWA files, which are C9. The ring-context table
  covers them by directory.

  | Ring | Files |
  |---|---|
  | L0 | `shared/docComments.ts`, `shared/plainNote.ts`, importing only `shared/` |
  | L1 | `server/src/coord/docCommentsPolicy.ts`: no I/O, no clock, no registry read |
  | L2 | `server/src/coord/docCommentsPorts.ts`, declared by its consumer |
  | L3 | `server/src/coord/docCommentsStore.ts`, the one writer of `doc_comments` |
  | L4 | `server/src/coord/docCommentsRoutes.ts` (reader), `docCommentsCoordRoutes.ts` (coordinator), `docCommentsEraseLane.ts` |

  The pinned-read adapter is the docs plugin's (`server/src/docs/routes.ts`), as the artifact tier's tree adapter
  is. Composition is in `server/src/server.ts#buildServer`.
- Every new route file answers refusals through `server/src/refuse.ts#refuseRoute`.
- **Refusal words.** Each word joins `DOC_COMMENT_REFUSALS` in the wave the spec's §10 table gives, with its status
  there. None enters `GENERIC_REFUSALS`, and `no-owner` is not reused.
- **Census entries.** A door joins every census entry the spec's §10 names for it in the commit that adds it. The
  repository instructions' coordination paragraph, the README's auth paragraph and `auth/gate.ts`'s count prose follow
  wherever `box-token-census.test.ts` reads them.
- **Nothing is stored for ownership:** no table, no migration, no claim door. The goals pin door is untouched.
- No new dependency, and no change to `@synapsium-labs/pinax-lib`, the frame's sandbox or channel, or
  `server/src/review/**`. R4's `admitComment` calls `admitNoteText` when R4 is built (a carry).
- **No words leak.** The words of a comment, an answer, a label or a path never reach a log line, a feed row, a
  refusal body, a notice, a push or the Overlord's board.
- **Tests.**
  - Each guard ships with a test measured red with the guard mutated (the Mutation rows), and the PR says which.
  - Every test and typecheck runs through `ccrc test -- <command>`, one file at a time, in the foreground, with a
    timeout of at least 600000 ms.
  - Fixture HOMEs only. Fixtures use only `project-a`, `programme-a` and `lane-a`.
- **Public repository.** Scan every changed file for private names before each commit and before the push. Push once
  per round (D-8397).
- **Promise.** The spec's delta is none. Each build PR states its own; SC4's, which ships the first visible behaviour,
  writes one if the review judge asks.

## Review Focus

| Input or condition | Expected behaviour | Owning test |
|---|---|---|
| The same `requestId` after a lost answer, after a re-sign-in, with the notice acked | The first receipt with `replay: true`; one row, one notice | SC2.3 |
| A retry of a draft-origin send | Compared against the committed pin derived from the draft; the first receipt | SC2.3 |
| The same `requestId` with other text, section or project | `key-conflict`; nothing stored | SC2.3 |
| The binding moves between the slow reads and the transaction | `owner-changed`; nothing stored | SC2.3 |
| A run bound in place on the pin's branch | No run tie; `document-unowned` unless the spec tie answers | SC1.3 |
| One ended and one live programme pinning one spec; a placeholder; two open runs of one programme | The live one; the placeholder's word; that one programme | SC1.3 |
| A plans document whose path equals a pinned spec's | No spec tie | SC1.3 |
| A branch equal to the project's resolved default | The run tie is skipped | SC1.3 |
| An ended programme's comment at the coordinator doors | `comment-not-yours`; the console still lists it | SC3.1 |
| An answer, then its replay | One operator notice | SC3.3 |
| A restore brings back erased words | Erased again on the next pass | SC2.5 |

---

## Waves and file ownership

| Wave | Tasks | Claims (create or modify) | Depends on |
|---|---|---|---|
| SC1 | SC1.1-SC1.4 | new `shared/docComments.ts`, `shared/plainNote.ts`, `server/src/coord/docCommentsPolicy.ts`, `docCommentsStore.ts` (reads), `docCommentsRoutes.ts`; `shared/refusal.ts`; `server/src/server.ts`; `server/test/box-token-census.test.ts`, `auth-gate.test.ts`, `secret-mask.test.ts`; new `server/test/doc-comments-heading.test.ts`, `plain-note.test.ts`, `doc-comments-owner.test.ts`, `doc-comments-destination.test.ts`; new `pwa/test/doc-comment-heading-lines.test.ts`, `pwa/browser/docs-explicit-place.browser.test.ts`; a note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`; `CLAUDE.md`, `README.md` where the census asks | none |
| SC2 | SC2.1-SC2.5 | new `server/src/coord/docCommentsPorts.ts`, `docCommentsEraseLane.ts`; `docCommentsStore.ts`, `docCommentsPolicy.ts`, `docCommentsRoutes.ts`; `server/src/coord/schema.ts`; `server/src/docs/routes.ts`; `server/src/server.ts`; `server/src/watch.ts`; `server/src/laneSchedule.ts`; `shared/docComments.ts`, `shared/refusal.ts`; the census, gate and mask tests; new `server/test/single-definition/doc-comments.test.ts`, `doc-comments-pinned-read.test.ts`, `doc-comments-send.test.ts`, `doc-comments-send-tx.test.ts`, `doc-comments-push.test.ts`, `doc-comments-erase.test.ts`, `doc-comments-no-words.test.ts`; `CLAUDE.md` | SC1 merged |
| SC3 | SC3.1-SC3.5 | new `server/src/coord/docCommentsCoordRoutes.ts`; `docCommentsStore.ts`, `docCommentsRoutes.ts`; `server/src/coord/envelope.ts`; `server/src/auth/gate.ts`; `server/src/server.ts`; `shared/docComments.ts`, `shared/refusal.ts`; `ccd/ccrc-api`; new `ccd/coordinator-skill/references/doc-comments.md`; the census, gate and mask tests; `server/test/overlord-other-lanes-census.test.ts`; `ccrc-api-closed.test.ts`, `ccrc-api.test.ts`; new `server/test/doc-comments-coord.test.ts`, `doc-comments-envelope.test.ts`, `doc-comments-answer-notice.test.ts`, `doc-comments-renotify.test.ts`, `ccrc-api-comments.test.ts`; `CLAUDE.md`, `README.md` | SC2 merged |
| SC4 | SC4.1-SC4.4 | `pwa/src/lib/renderTree.ts`, `pwa/src/lib/readerRenderJob.ts`, `pwa/src/lib/api.ts`; new `pwa/src/docs/comments/**`; `pwa/src/docs/DocsHead.tsx` (the page reader's one mount); `pwa/test/control-census.test.ts`, `tap-targets.test.tsx`; `pwa/design/audit.mjs`; new `pwa/test/docs-comments-*.test.ts(x)`, `pwa/browser/docs-comments.browser.test.ts`; the README's Docs section | SC3 merged |

## Deviation numbers

Before a wave's block is issued, the wave tells the coordinator how many rows it will define, so every issued number
is defined. The expected rows are:

| Wave | Rows | What each records |
|---|---|---|
| SC1 | 2 | the line check in place of a server parse, with its fence residual; a minted run branch as ownership evidence |
| SC2 | 3 | the comment record as a store legitimately different from the five owners in the spec's §13; the record-only `doc-comment:` notice; the erase as a new `LANE_SCHEDULE` row |
| SC3 | 2 | a read door that records Read; the second envelope renderer, with document text below its separator |
| SC4 | 2 | the new control against the census and tap budgets; the lazy headings job, with SC1.1's correction if one was recorded |

---

## Wave SC1 — identity and ownership

### Task SC1.1: Measure before building

**Files:**
- Create: `pwa/test/doc-comment-heading-lines.test.ts` and `pwa/browser/docs-explicit-place.browser.test.ts`
  (characterizations, green on `main`)
- Create: the note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`

**Interfaces:** none produced.

- [ ] **Step 1: Pin the library's numbering.** Render through `renderTree.ts#parseRendered` and pin each heading's tag,
  id and `data-line` for these cases:
  - ATX;
  - two-line Setext;
  - front matter;
  - CRLF and a lone CR;
  - a heading inside a quote and inside a list item (the container's line);
  - a repeated title.
- [ ] **Step 2: Measure the explicit place in a real browser.** Scroll past three headings, then click one in the
  contents. Record each `onHash` the host saw, and the explicit place after each act.
- [ ] **Step 3: Run** both through `ccrc test` from `pwa`, the browser file with `--config vitest.browser.config.ts`.
  Expected: PASS on `main`. A row that does not hold is recorded in the note, and SC4.1 corrects it.
- [ ] **Step 4: Measure the live facts, read-only, or ask the coordinator by mail.**
  - how many programmes have `specPath`, and how many of those have `homeProject`;
  - whether every `homeProject` and every open run's `project` is a Docs project name;
  - shared pins;
  - branches shared by open runs of different programmes;
  - the `runs.branch` format beside the pin's branch;
  - how many bindings store no uuid.

  Record them in the note.
- [ ] **Step 5: Commit** `test(docs): heading lines and the explicit place, characterized (SC1.1)`.

### Task SC1.2: L0 vocabulary, the text rule and the line check

**Files:**
- Create: `shared/docComments.ts`, `shared/plainNote.ts`
- Test: `server/test/doc-comments-heading.test.ts`, `server/test/plain-note.test.ts`

**Interfaces:**
- Produces:
  - `DocSectionLines { line; lineEnd; level }`;
  - `sourceLines(text)`;
  - `headingAtLines(text, s): { ok: true; label } | { ok: false }`, the spec's §4 table, the label through
    `stripLine` and cut to 200;
  - the bounds of the spec's §9 as constants;
  - `DOC_COMMENT_REQUEST_ID_RE`;
  - `admitNoteText(text, maxChars): { ok: true; text } | { ok: false; why: 'too-long' | 'empty' }`, which is
    `stripMultiline`, then a trim, then the bound.

- [ ] **Step 1: Write the failing tests.**
  - ATX levels 1 to 6 pass.
  - Refused: seven `#`; `#x`; four leading spaces; `> ## x`; `- ## x`.
  - A closing `#` run is dropped.
  - Setext: `=` and `-`, over one and two lines; a blank line refused.
  - Refused: an end before the start, a line past the end, a wrong level.
  - CRLF and a lone CR give the same lines as LF.
  - The label loses an escape, a C1 control and U+202E.
  - The fence residual is pinned.
  - The text rule removes NUL, an escape, C1, U+202E and U+200B, keeps a tab and `\n`, and refuses 2001 characters and
    all spaces.
- [ ] **Step 2: Run** each file through `ccrc test` from `server`. Expected: FAIL.
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Run** them, `test/rings` and `test/single-definition`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the section line check and the plain-note rule (SC1.2)`.

### Task SC1.3: The owner decider and its facts

**Files:**
- Create: `server/src/coord/docCommentsPolicy.ts` (`branchOfPin`, `ownerOf`, `recipientOf`),
  `server/src/coord/docCommentsStore.ts` (the read `ownerFactsOf`)
- Modify: `shared/refusal.ts` (SC1's words, spec §10)
- Test: `server/test/doc-comments-owner.test.ts`

**Interfaces:**
- Consumes: `lifecycleOf`, `coordinatorLineOf`, `CoordinatorRegistryReading` (`shared/programmeLifecycle.ts`).
- Produces:
  - `branchOfPin(pin)`;
  - `ownerFactsOf(db, {project, section, path, branch, defaultBranch})`, which reads the run tie's open, not-in-place
    runs and the spec tie's programmes with their state, placeholder, run facts and binding;
  - `ownerOf(facts)`, the spec's §5 rule;
  - `recipientOf(owner, reading)`, the spec's §5 coordinator table.

- [ ] **Step 1: Write the failing tests:** one row per line of the spec's §5 tables, and these:
  - a run with `inPlace = 1` on the pin's branch: no run tie;
  - one ended and one live programme pinning one spec: the live one;
  - only a placeholder: `programme-provisional`;
  - only an ended programme: `programme-ended`;
  - two open runs of one programme on one branch: that programme;
  - runs of two live programmes: `owner-ambiguous`;
  - a terminal run: no tie;
  - a `plans` document whose path equals a pinned spec's: no spec tie;
  - a branch equal to `defaultBranch`: the run tie skipped;
  - `specPath` compared byte for byte (`./`, a trailing space and another case each match nothing);
  - another `homeProject`: no tie;
  - Open, Active, Idle and Paused all deliver;
  - no stored uuid with a readable registry uuid: delivered with it;
  - a stored uuid other than the registry's: `no-coordinator`;
  - an unreadable registry, or no readable uuid: `coordinator-unmeasured`;
  - `branchOfPin` removes one qualified prefix only.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the read and the deciders.
- [ ] **Step 4: Run** it, `test/rings` and `test/refusal-status.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): who owns a document, from the run tie and the spec tie (SC1.3)`.

### Task SC1.4: The destination read

**Files:**
- Create: `server/src/coord/docCommentsRoutes.ts`
- Modify: `server/src/server.ts`; the census, gate and mask tests (spec §10's SC1 row); `CLAUDE.md`, `README.md` where
  the census asks
- Test: `server/test/doc-comments-destination.test.ts`

**Interfaces:**
- Consumes: `ownerFactsOf`, `ownerOf`, `recipientOf`, and `coordinatorReadingOf`, injected as `(s) =>
  coordinatorReadingOf(io, cfg, s)` the way `server.ts` already does. Also the docs tree answer's `ref.default.name`, as
  the resolved default.
- Produces: `GET /api/doc-comments/destination?project&section&path&branch`, which answers `{ok: true; programme;
  coordinator}` or a refusal of the spec's Figure 1 up to the coordinator.

- [ ] **Step 1: Write the failing tests.**
  - The refusals come in order.
  - The path check runs before any read.
  - No recipient is taken from the query.
  - Dark answers `auth-off`.
  - The census and mask suites go red without the door's entries.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the door, its composition and its census entries.
- [ ] **Step 4: Run** them, `test/rings`, `test/single-definition`, `test/anchors.test.ts` and `test/citations.test.ts`.
  Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): a document's comment destination (SC1.4)`.

---

## Wave SC2 — the accepted record and its notice

### Task SC2.1: The table and its one writer

**Files:**
- Modify: `server/src/coord/schema.ts`, the next slot when the build lands (145 at this writing): `doc_comments`, spec
  §6, a unique index on `requestId`, no `SELECT *`. Also `server/src/coord/docCommentsStore.ts`: `acceptCommentInTx`,
  `replayOf` and `countsOf`.
- Create: `server/test/single-definition/doc-comments.test.ts`
- Test: `server/test/doc-comments-send-tx.test.ts`, `server/test/coord-db.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - A second `requestId` fails at the index.
  - A throw in the mail callback leaves no row.
  - The one-writer census goes red on a planted writer.
  - An older schema reading the newer database ignores the table.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the table and the writer.
- [ ] **Step 4: Run** them and `test/programme-lifecycle-migration.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the doc_comments table and its one writer (SC2.1)`.

### Task SC2.2: The committed whole read

**Files:**
- Create: `server/src/coord/docCommentsPorts.ts` (`DocsPinnedRead`)
- Modify: `server/src/docs/routes.ts` (its factory over `DocsReader.show`, whole, at `DOCS_MAX_DOC_BYTES`),
  `server/src/server.ts`
- Test: `server/test/doc-comments-pinned-read.test.ts`

**Interfaces:**
- Produces: `DocsPinnedRead.read(project, pin, signal)`. It answers `{ok: true; text; committed}` or `{ok: false;
  word}`, with the word from `draft-uncommitted`, `version-moved`, `version-unreadable` and `too-large`. It never
  throws.
  - A committed pin reads once.
  - A draft reads at its pin, then at `head` through a committed pin with served ref `refs/heads/<branch>`.
  - `draft-changed` and `worktree-moved` answer `version-moved`.

- [ ] **Step 1: Write the failing tests** over a fake `DocsReader`:
  - each mapping;
  - a draft equal to its head, and one that differs;
  - the derived pin's served ref;
  - nothing cached across pins.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the port and the adapter.
- [ ] **Step 4: Run** it and `test/rings`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the committed whole read for section comments (SC2.2)`.

### Task SC2.3: The send door and the console's list

**Files:**
- Modify: `server/src/coord/docCommentsRoutes.ts`, `server/src/coord/docCommentsPolicy.ts` (`replayVerdict`, which
  derives a draft request's committed pin; `ownerChanged`; `countsVerdict`), `shared/docComments.ts`
  (`docCommentSubject`, `docCommentNoticeBody`, the wire types), `shared/refusal.ts` (SC2's words), the census, gate and
  mask tests, `CLAUDE.md`
- Test: `server/test/doc-comments-send.test.ts`, `server/test/doc-comments-send-tx.test.ts`

**Interfaces:**
- Consumes: `DocsPinnedRead`, `headingAtLines`, `admitNoteText`, the SC1 deciders, `coordinatorReadingOf`,
  `insertSystemMailTx`, the account gate.
- Produces:
  - `POST /api/doc-comments {requestId, project, pin, section, expect, text}`, in the order of the spec's Figure 1;
  - `GET /api/doc-comments[?project&section&path][&before&limit]`, every comment of this console, with its state from
    its times, its words and answer (null once erased), and `sentTo` beside the current coordinator.

- [ ] **Step 1: Write the failing tests.**
  - Each refusal of Figure 1, in order, storing nothing and queuing no mail.
  - An accept writes one row and one mail from `operator`, kind `status`, subject `doc-comment:<id>`, whose body holds
    no words, path or label.
  - These answer the first receipt: a replay after a re-sign-in; a replay of a draft-origin send; a replay after the
    document moved; an erased key.
  - Other text, pin, lines or project answer `key-conflict`.
  - A binding moved after the preview answers `owner-changed`.
  - A binding moved between the slow reads and the transaction (through a test hook on the reading) answers
    `owner-changed`.
  - A throw inside `insertSystemMailTx` answers `unavailable`, with no row.
  - The 51st open comment per programme and the 31st per hour answer `too-many`.
  - The list shows every comment whatever the sign-in.
  - Dark, both doors answer `auth-off`.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the deciders and the doors.
- [ ] **Step 4: Run** them, `test/mail-hardening.test.ts`, `test/mail-deliveries-writer.test.ts`, the census, gate and
  mask suites, and `test/refusal-status.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): accept a section comment with one reference-only notice (SC2.3)`.

### Task SC2.4: The notice is record-only, and no words leak

**Files:**
- Modify: `shared/docComments.ts` (`isDocCommentMail`), `server/src/watch.ts` (`pushNewMail`'s record-only list)
- Test: `server/test/doc-comments-push.test.ts`, `server/test/doc-comments-no-words.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - A `doc-comment:` notice is recorded and never pushed.
  - Another `operator` mail still pushes.
  - The scan of the new files' log, refusal, mail and push calls goes red on a planted `text`, `label` or `path`.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the predicate.
- [ ] **Step 4: Run** them and the watcher's push suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): a comment's notice is record-only (SC2.4)`.

### Task SC2.5: The erase lane

**Files:**
- Create: `server/src/coord/docCommentsEraseLane.ts`
- Modify: `docCommentsStore.ts` (`eraseDueInTx`), `docCommentsPolicy.ts` (`eraseDue`), `shared/docComments.ts`
  (`DOC_COMMENT_RETENTION_MS`, 90 days), `server/src/laneSchedule.ts` (one hourly row), `server/src/watch.ts` (the call,
  never awaited, as `sweepSequenceRetention`)
- Test: `server/test/doc-comments-erase.test.ts`, `server/test/lane-schedule.test.ts`

**Interfaces:**
- Produces: `eraseDue(row, programme, now)`, clocked on `answeredAt`, or on `programs.planEndAt` for an unanswered
  comment, and one lane pass.

- [ ] **Step 1: Write the failing tests.**
  - Answered 90 days ago: erased.
  - Unanswered on a live programme: never erased.
  - Ended 90 days ago and unanswered: erased.
  - A reopen clears `planEndAt`, and the pending erase stops.
  - An erase keeps the ids, pin, lines, label and times, and drops both digests.
  - A restored row past the age is erased again.
  - An unreadable store erases nothing and logs one line.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the decider, the writer, the lane and its row.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): erase section comment words by age (SC2.5)`.

---

## Wave SC3 — the coordinator's side

### Task SC3.1: The coordinator's doors

**Files:**
- Create: `server/src/coord/docCommentsCoordRoutes.ts`
- Modify:
  - `docCommentsStore.ts` (`markReadInTx`, `answerInTx`);
  - `server/src/auth/gate.ts` (three EXEMPT rows, the count prose);
  - `server/src/server.ts`;
  - `shared/refusal.ts` (SC3's words);
  - the census, gate and mask tests;
  - `server/test/overlord-other-lanes-census.test.ts` (two `NOT_REFUSED` rows,
    `['programme-ownership', 'attribution, then claimsProgramme']`, for the read and the answer);
  - `CLAUDE.md`, `README.md` (the derived lane counts).

  `coord-routes-single-file.test.ts` covers only the coordination prefixes, which these paths are not, so it needs no
  row (checked at `fd0d3866de`).
- Test: `server/test/doc-comments-coord.test.ts`

**Interfaces:**
- Consumes: `CoordStore#claimsProgramme`, after attribution.
- Produces: the three doors of the spec's §7.

- [ ] **Step 1: Write the failing tests.**
  - The list carries no words or label.
  - A read stamps `readAt` once.
  - An answer stamps `readAt` if it is unset. The same answer replays; another is `already-answered`.
  - Each answers `comment-not-yours` with one detail: a missing comment, another programme's comment, the old
    coordinator after a hand-over, and an ended programme's comment.
  - An erased comment reads with no words.
  - A seeded binding with no stored uuid is served.
  - The doors work dark.
  - The other-lanes census goes red without its two rows.
- [ ] **Step 2: Run** it and each census suite. Expected: FAIL.
- [ ] **Step 3: Implement** the doors, writers, gate rows and prose.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the coordinator reads and answers section comments (SC3.1)`.

### Task SC3.2: The envelope

**Files:**
- Modify: `server/src/coord/envelope.ts` (`renderDocCommentEnvelope`, `fenceFor` over the whole envelope),
  `docCommentsCoordRoutes.ts`
- Test: `server/test/doc-comments-envelope.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - Runs of three, five and nine backticks in the comment, the label and the path never close the fence.
  - A comment holding `comment: 99` and `--` leaves the header unchanged.
  - Markdown and HTML are carried byte for byte.
  - The version line names the commit.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the renderer.
- [ ] **Step 4: Run** it, `test/coord-envelope.test.ts` and `test/mail-envelope-parse.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): the section comment's fenced envelope (SC3.2)`.

### Task SC3.3: The answer notice

**Files:**
- Modify: `docCommentsCoordRoutes.ts` (after the answer's commit, one notice through `server/src/notice.ts#NoticeSink`,
  handed to the file as `coordCallsRoute.ts` is handed it), `server/src/server.ts`
- Test: `server/test/doc-comments-answer-notice.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - A first answer raises one notice holding the id and the programme, and no words.
  - A replayed answer writes nothing and raises nothing.

  No dedupe key is set: the answer's transaction is what stops a second notice.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the notice.
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): an answered comment notifies the operator once (SC3.3)`.

### Task SC3.4: Notify

**Files:**
- Modify: `docCommentsRoutes.ts` (`POST /api/doc-comments/:id/renotify`), `docCommentsStore.ts` (`notifyInTx`),
  `shared/refusal.ts` (`not-queued`), the census and gate tests, `CLAUDE.md`
- Test: `server/test/doc-comments-renotify.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - After a hand-over, one record-only mail goes to the heir.
  - A second Notify is a replay with no mail.
  - A Read comment answers `not-queued`, and an unknown id `not-found`.
  - Every recipient refusal of SC1.3 applies.
  - Dark answers `auth-off`.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** the door and the writer.
- [ ] **Step 4: Run** it and the census and gate suites. Expected: PASS.
- [ ] **Step 5: Commit** `feat(coord): notify the current coordinator of a queued comment (SC3.4)`.

### Task SC3.5: The client rows and the reference page

**Files:**
- Modify: `ccd/ccrc-api` (`comments.list`, `comments.read`, `comments.answer`; the header's count and number words)
- Create: `ccd/coordinator-skill/references/doc-comments.md`, with the content given in the spec's §7
- Test: `server/test/ccrc-api-closed.test.ts`, `server/test/ccrc-api.test.ts` (the pinned length, 110 to 113), and a
  new `server/test/ccrc-api-comments.test.ts` (fixture HOMEs and a loopback server, as `ccrc-api-mail-quote.test.ts`)

- [ ] **Step 1: Write the failing tests.**
  - `comments read` prints the envelope as served.
  - `comments answer --json -` sends `byId`, `byUuid` and the text.
  - The pins count the new rows.
  - The skill install suite ships the page.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** the rows and write the page.
- [ ] **Step 4: Run** them, `test/coordinator-skill.test.ts` and `test/skill-size-ratchet.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ccd): the coordinator's comment verbs and reference (SC3.5)`.

---

## Wave SC4 — the action in the Docs page's reader

This wave starts once SC3 is on `main`. It does not wait for the session drawer.

### Task SC4.1: The headings job

**Files:**
- Modify: `pwa/src/lib/renderTree.ts` (`renderedHeadings`), `pwa/src/lib/readerRenderJob.ts` (a `headings` job)
- Test: `pwa/test/doc-comment-heading-lines.test.ts`, `pwa/test/render-tree.test.ts`

**Interfaces:**
- Produces: `renderedHeadings(root, src)`, which holds only headings that pass `headingAtLines` on `src`, with SC1.1's
  correction if one was recorded. The job runs when the composer first opens.

- [ ] **Step 1: Write the failing tests.**
  - Every heading of SC1.1's documents comes with its lines.
  - Quote and list-item headings are left out.
  - An ordinary render runs no extra parse.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** the collector and the job.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): headings with their source lines, on demand (SC4.1)`.

### Task SC4.2: The composer, the states and the calls

**Files:**
- Create: `pwa/src/docs/comments/commentWords.ts` (L1), `CommentSheet.tsx`, `CommentList.tsx`
- Modify: `pwa/src/lib/api.ts` (`docCommentDestination`, `sendDocComment`, `docComments`, `renotifyDocComment`)
- Test: `pwa/test/docs-comments-words.test.ts`, `pwa/test/docs-comments-sheet.test.tsx`

**Interfaces:**
- Consumes: SC1.4, SC2.3, SC3.4, SC4.1, and `pwa/src/docs/explicitPlace.ts`.
- Produces:
  - `commentOffer(doc)`, the spec's §3 table;
  - `CommentSheet {project; pin; headings; place; onClose}`;
  - `CommentList {comments; onNotify}`.

- [ ] **Step 1: Write the failing tests.**
  - The destination is asked first; with no owner, the action says why and opens nothing.
  - The composer opens on the explicit place's heading, or on no section with Send off.
  - A repeated title shows "line N".
  - A refusal keeps the text (in `sessionStorage` per pin and lines, cleared on accept).
  - A retry reuses the `requestId`.
  - The three states display.
  - `**x**`, `<b>` and a backtick fence render literally.
  - Parts, HTML, raw views and docs-folder pages offer nothing; dark disables the action.
- [ ] **Step 2: Run** each file. Expected: FAIL.
- [ ] **Step 3: Implement** with text nodes only.
- [ ] **Step 4: Run** them and `test/contrast.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): the section comment composer and its states (SC4.2)`.

### Task SC4.3: The page reader's mount

**Files:**
- Modify: `pwa/src/docs/DocsHead.tsx` (one **Comment** control, and "Comments from this console" in Page details),
  `pwa/test/control-census.test.ts`, `pwa/test/tap-targets.test.tsx`, `pwa/design/audit.mjs`

**Interfaces:**
- Consumes: `commentOffer`, `CommentSheet`, `CommentList`.
- Produces: the mount.

- [ ] **Step 1: Write the failing census and tap rows.** A control that cannot be placed without changing an existing
  entry, floor row or budget is a stop-and-ask.
- [ ] **Step 2: Run** each. Expected: FAIL.
- [ ] **Step 3: Implement** the mount.
- [ ] **Step 4: Run** them. Expected: PASS.
- [ ] **Step 5: Commit** `feat(docs): comment on a section from the page reader (SC4.3)`.

### Task SC4.4: The real browser

**Files:**
- Create: `pwa/browser/docs-comments.browser.test.ts`
- Modify: the README's Docs section

**Interfaces:** consumes the whole of SC4; produces nothing new.

- [ ] **Step 1: Write the test.**
  - Jump to a section, open Comment, see the destination, send, and see Queued.
  - `owner-changed` from a fake server keeps the text.
  - No owner says why.

  The fast PR run skips the browser leg, so run this test locally; the merge queue runs it.
- [ ] **Step 2: Run** it through `ccrc test` with `--config vitest.browser.config.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `test(docs): section comments in a real browser (SC4.4)`.

---

## Mutation rows

Each row is measured red and then restored from a saved copy, with the failing count recorded in the run's Results.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| SC1-M1 | `shared/docComments.ts` | the level not compared | `doc-comments-heading` |
| SC1-M2 | `shared/docComments.ts` | the label not passed through `stripLine` | `doc-comments-heading` |
| SC1-M3 | `shared/plainNote.ts` | a bespoke strip in place of `stripMultiline` | `plain-note` |
| SC1-M4 | `docCommentsPolicy.ts` | in-place runs counted in the run tie | `doc-comments-owner` |
| SC1-M5 | `docCommentsPolicy.ts` | ambiguity counted over runs, or over non-live programmes | `doc-comments-owner` |
| SC1-M6 | `docCommentsPolicy.ts` | the spec tie for any section | `doc-comments-owner` |
| SC1-M7 | `docCommentsPolicy.ts` | an unreadable registry folded into `no-coordinator` | `doc-comments-owner` |
| SC1-M8 | `docCommentsRoutes.ts` | the path check skipped | `doc-comments-destination` |
| SC2-M1 | `docCommentsRoutes.ts` | the account gate skipped | `doc-comments-send` |
| SC2-M2 | `shared/docComments.ts#docCommentNoticeBody` | the words in the notice body | `doc-comments-send` |
| SC2-M3 | `docCommentsPolicy.ts` | a replay compared against the draft pin as sent | `doc-comments-send` |
| SC2-M4 | `docCommentsPolicy.ts` | the key scoped to the actor | `doc-comments-send` |
| SC2-M5 | `docCommentsRoutes.ts` | the binding not re-read inside the transaction | `doc-comments-send-tx` (the binding moved between the reads and the transaction) |
| SC2-M6 | `server/src/docs/routes.ts` | a draft accepted without the head comparison | `doc-comments-pinned-read` |
| SC2-M7 | `watch.ts` | the record-only predicate removed | `doc-comments-push` |
| SC2-M8 | `docCommentsPolicy.ts` | an open comment of a live programme erased | `doc-comments-erase` |
| SC2-M9 | `docCommentsStore.ts` | the digests kept at the erase | `doc-comments-erase` |
| SC3-M1 | `docCommentsCoordRoutes.ts` | another programme's comment readable | `doc-comments-coord` |
| SC3-M2 | `envelope.ts` | the fence computed over the comment alone | `doc-comments-envelope` |
| SC3-M3 | `docCommentsCoordRoutes.ts` | a replayed answer raises a notice | `doc-comments-answer-notice` |
| SC3-M4 | `docCommentsStore.ts` | Notify mails one incarnation twice | `doc-comments-renotify` |
| SC4-M1 | `CommentList.tsx` | a comment rendered through the Markdown component | `docs-comments-sheet` |
| SC4-M2 | `CommentSheet.tsx` | the text cleared on a refusal | `docs-comments-sheet` |
| SC4-M3 | `CommentSheet.tsx` | a default section without an explicit place | `docs-comments-sheet` |

## Later

- **The session drawer's mount.** One small task for whichever of this plan's SC4 and the session drawer wave lands
  second. It adds one **Comment** control to the drawer's header in `pwa/src/docs/DocsDrawer.tsx`, its control-census
  and tap rows, and one browser case. The drawer plan's Later names the same task.
- The spec's Later list.

## Deviations found

None are defined in this design wave. Each build wave defines the numbers issued for it.
