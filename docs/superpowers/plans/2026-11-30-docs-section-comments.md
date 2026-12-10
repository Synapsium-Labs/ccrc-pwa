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
- **SC4, the action in the Docs page's reader.** It ships as soon as SC3 is on `main`. The session drawer hosts the same
  reader head, so the control appears there too once both features are on `main`, with no gate; whichever build wave
  lands second adds the drawer's cases.
- **SC5, whole on every width** (native Docs reader wave 87): the desk row's Page details entry, so a reader opened at 600 px
  or wider has Comment and Print; Back closes an open composer first; the text is kept while it is typed; and SC4's review
  carries.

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

- Design wave 77 built nothing. SC1's tasks were built by build wave 79, SC2's by build wave 81 and SC3's by build wave 83,
  and all three are ticked; SC4 belongs to a later build run.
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
  wherever `box-token-census.test.ts` and `auth-gate.test.ts` read them. A reader door is a read, not a coordination
  write: like the Docs doors it joins neither `SESSION_ONLY_ALL` nor `ALL_LANES`, so the repository instructions owe it no
  sentence (SC1's destination read needed none).
- **The three guards every wave's `coord/` files meet** (spec §10, review 4481's F1 as ruled): the kebab-word census
  (`server/test/mail-routes.test.ts`, which admits comments' words through `shared/docComments.ts#isDocCommentWord`,
  derived from `DOC_COMMENT_REFUSALS`); the fastify allowlist (`server/test/rings/fastify-l4.data.ts`, one row per route
  file); and the handle holders (`server/test/single-definition/core-vocab.test.ts#HANDLE_HOLDERS`, where
  `docCommentsStore.ts` is the only comments file). Every transaction goes through a store method; no route file and no
  lane holds the handle, so no departure and no deviation row is recorded. Each wave claims the three files and runs them.
- **The project's default branch** is the `default.name` of the project's row in the Docs index, the server's own read
  (`server/src/docs/routes.ts#readIndex`, injected into the doors from `server.ts`), never the client's. A failed read
  answers `owner-unmeasured`.
- **Growth.** `server.ts`, `watch.ts`, `schema.ts` and `pwa/src/lib/api.ts` carry a ceiling of 40 net code lines per
  change (`growth-check`); a waiver needs a deviation number, so a wave that would pass it asks for one first.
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
| The Docs index unreadable, or no default for the project | `owner-unmeasured`, before the store is read | SC1.4 |
| A query key the door does not take (a recipient, a programme) | `bad-request`, before any read | SC1.4 |
| The same `requestId` with the same place and pin but other text | `key-conflict`: the replay compares the text digest | SC2.3 |
| An ended programme's comment at the coordinator doors | `comment-not-yours`; the console still lists it | SC3.1 |
| An answer, then its replay | One operator notice | SC3.3 |
| A restore brings back erased words | Erased again on the next pass | SC2.5 |
| A leaf at 600 px or wider (the Docs page, a Docs tab, the session drawer) | Page details last in the desk row at every stage, an icon that never folds; its panel holds Print and Comment | SC5.2 |
| The desk row at its last stage, by the keyboard | The row's actions, then Page details, then the truth line, then Open in browser | SC5.2 |
| Back with the composer open, a place entry or the drawer entry under it | The composer closes and nothing else moves; the next Back does what it did before | SC5.3 |
| Text typed, no section picked, the composer closed and opened again on the same version | The text comes back; on another version it does not | SC5.4 |
| An unknown outcome, then a refusal of a later send, then an edit; or an unknown outcome, a close and a reopen | The second-comment warning still stands | SC5.1 |

---

## Waves and file ownership

| Wave | Tasks | Claims (create or modify) | Depends on |
|---|---|---|---|
| SC1 | SC1.1-SC1.4 | new `shared/docComments.ts`, `shared/plainNote.ts`, `server/src/coord/docCommentsPolicy.ts`, `docCommentsStore.ts` (reads), `docCommentsRoutes.ts`; `shared/refusal.ts`; `server/src/server.ts`; `server/src/docs/routes.ts` (`readIndex`); `server/src/auth/gate.ts` (the route count); `server/test/box-token-census.test.ts`, `auth-gate.test.ts`, `secret-mask.test.ts`; the three guards: `server/test/mail-routes.test.ts`, `server/test/rings/fastify-l4.data.ts`, `server/test/single-definition/core-vocab.test.ts`; new `server/test/doc-comments-heading.test.ts`, `plain-note.test.ts`, `doc-comments-owner.test.ts`, `doc-comments-destination.test.ts`; new `pwa/test/doc-comment-heading-lines.test.ts`, `pwa/browser/docs-explicit-place.browser.test.ts`; a note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`; `CLAUDE.md`, `README.md` where the census asks (SC1's read: neither) | none |
| SC2 | SC2.1-SC2.5 | new `server/src/coord/docCommentsPorts.ts`, `docCommentsEraseLane.ts`; `docCommentsStore.ts`, `docCommentsPolicy.ts`, `docCommentsRoutes.ts`; `server/src/coord/schema.ts`; `server/src/docs/routes.ts`; `server/src/server.ts`; `server/src/watch.ts`; `server/src/laneSchedule.ts`; `shared/docComments.ts`, `shared/refusal.ts`; the census, gate and mask tests; the three guards (`mail-routes.test.ts`, `rings/fastify-l4.data.ts`, `single-definition/core-vocab.test.ts`); the four migration and lane guards: `server/test/coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts`, `lane-schedule.test.ts`; new `server/test/single-definition/doc-comments.test.ts`, `doc-comments-pinned-read.test.ts`, `doc-comments-send.test.ts`, `doc-comments-send-tx.test.ts`, `doc-comments-push.test.ts`, `doc-comments-erase.test.ts`, `doc-comments-no-words.test.ts` | SC1 merged |
| SC3 | SC3.1-SC3.5 | new `server/src/coord/docCommentsCoordRoutes.ts`; `docCommentsStore.ts`, `docCommentsRoutes.ts`; `server/src/coord/envelope.ts`; `server/src/auth/gate.ts`; `server/src/server.ts`; `shared/docComments.ts`, `shared/refusal.ts`; `ccd/ccrc-api`; new `ccd/coordinator-skill/references/doc-comments.md`; the census, gate and mask tests; the three guards (`mail-routes.test.ts`, `rings/fastify-l4.data.ts`, `single-definition/core-vocab.test.ts`); `server/test/routeRegistrations.ts` (the lane source, or declared in the census file); `server/test/overlord-other-lanes-census.test.ts`; `ccrc-api-closed.test.ts`, `ccrc-api.test.ts`; new `server/test/doc-comments-coord.test.ts`, `doc-comments-envelope.test.ts`, `doc-comments-answer-notice.test.ts`, `doc-comments-renotify.test.ts`, `ccrc-api-comments.test.ts`; `CLAUDE.md`, `README.md` | SC2 merged |
| SC4 | SC4.1-SC4.4 | `pwa/src/lib/renderTree.ts`, `pwa/src/lib/readerRenderJob.ts`, `pwa/src/lib/markdownRunner.ts`, `pwa/src/lib/api.ts`; `pwa/src/lib/passkey.ts` and new `pwa/src/lib/base64url.ts` (the encoder's one pure home, fix round 1); new `pwa/src/docs/comments/**` (`CommentList.tsx`, `CommentSheet.tsx`, `DocComments.tsx`, `commentWire.ts`, `commentWords.ts`); `pwa/src/docs/DocsHead.tsx` (the page reader's one mount, in Page details); `pwa/src/docs/ReaderFrame.tsx`, `pwa/src/docs/print/printWords.ts`, `pwa/src/docs/docs.css`, `pwa/src/screens/DocsScreen.tsx`; new `shared/docHeadingLines.ts` and `shared/docComments.ts` (the line check's move, and `branchOfPin` from `server/src/coord/docCommentsPolicy.ts`), with `server/src/coord/docCommentsRoutes.ts` and `server/test/doc-comments-owner.test.ts` following it; `pwa/test/control-census.test.ts`, `tap-targets.test.tsx`, `markdown-purity.test.ts`; `pwa/test/render-tree.test.ts`, `reader-render-job.test.ts`, `markdown-runner.test.ts`, `doc-comment-heading-lines.test.ts`; the head tests it leaves unchanged (`docs-desk-head.test.tsx`, `docs-compact-head.test.tsx`, `docs-one-bar.test.tsx`, `docs-screen.test.tsx`) and `pwa/browser/docsHeadBudgets.ts`; new `pwa/test/docs-comments-sheet.test.tsx`, `docs-comments-words.test.ts`, `pwa/browser/docs-comments.browser.test.ts`; this plan, the spec and the notes `sc3-coordinator-side.md` and `sc4-reader-action.md`; the README's Docs section | SC3 merged |
| SC5 | SC5.0-SC5.4 | `pwa/src/docs/comments/**`; `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docs.css`, `pwa/src/docs/docsHeadWords.ts`; `pwa/src/lib/historyPlaces.ts`, `pwa/src/lib/popstate.ts`, `pwa/src/lib/router.ts`, `pwa/src/session/drawerEntry.ts`; `pwa/src/lib/api.ts` (one comment); `pwa/design/audit.mjs` if a rule sets a colour; `pwa/test/docs-comments-sheet.test.tsx`, `docs-comments-words.test.ts`, `markdown-purity.test.ts`, `control-census.test.ts`, `tap-targets.test.tsx`, the head tests (`docs-desk-head`, `docs-compact-head`, `docs-one-bar`, `docs-screen`, `docs-compact-css`, `docs-print`, `docs-layout-row`), `reader-places.test.ts`, `drawer-entry.test.ts`, `router-push-here.test.ts`, new `docs-composer-back.test.tsx`; `pwa/browser/docs-compact-head.browser.test.ts`, `docs-comments.browser.test.ts`, `docs-drawer.browser.test.ts`, `docs-print.browser.test.ts`; `server/test/box-token-census.test.ts` (one case, SC5.0a); `pwa/src/docs/useReaderMode.ts` and `pwa/src/docs/reader/readerModeWords.ts` (one comment each); this plan, the spec, the parity plan's D-9180 line (`docs/superpowers/plans/2026-11-18-native-docs-parity.md`) and the parity spec's sentence on the desk's Page details (`docs/superpowers/specs/2026-11-18-native-docs-parity-design.md`), the notes `sc4-reader-action.md` and new `sc5-desk-and-draft.md` and `x6-f1-fu-instructions-sentences.md`; the README's Docs section. No change under `server/src` or `shared/` | SC4 merged |

## Deviation numbers

Before a wave's block is issued, the wave tells the coordinator how many rows it will define, so every issued number
is defined. The expected rows are:

| Wave | Rows | What each records |
|---|---|---|
| SC1 | 2 | the line check in place of a server parse, with its fence residual; a minted run branch as ownership evidence |
| SC2 | 3 | the comment record as a store legitimately different from the five owners in the spec's §13; the record-only `doc-comment:` notice; the erase as a new `LANE_SCHEDULE` row |
| SC3 | 2 | a read door that records Read; the second envelope renderer, with document text below its separator |
| SC4 | 2 | the new control against the census and tap budgets; the lazy headings job (SC1.1 recorded no numbering correction) |
| SC5 | 5 of the 6 issued (D-9262 to D-9266; the sixth is unused) | the desk row's Page details and the four standing rules it moves (with the Docs tab's words at 1280); the composer's history entry and the pop rule that closes it; the draft kept while typing, per version; the destination's re-ask; and what the desk entry costs at the row's last stage |
| Wave 91 (review carries) | 2 of the 3 issued (D-9281 and D-9282; the third is unused) | the draft across a commit move; the coarse pointer's fifth row stage. Items 5 and 6 amend D-9262, and review 4679's M4 amends D-9264, with no number of their own |

---

## Wave SC1 — identity and ownership

### Task SC1.1: Measure before building

**Files:**
- Create: `pwa/test/doc-comment-heading-lines.test.ts` and `pwa/browser/docs-explicit-place.browser.test.ts`
  (characterizations, green on `main`)
- Create: the note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`

**Interfaces:** none produced.

- [x] **Step 1: Pin the library's numbering.** Render through `renderTree.ts#parseRendered` and pin each heading's tag,
  id and `data-line` for these cases:
  - ATX;
  - two-line Setext;
  - front matter;
  - CRLF and a lone CR;
  - a heading inside a quote and inside a list item, also lower in a quote and in a later item;
  - a repeated title.

  Measured: every heading carries its own source line, front matter, CRLF and a lone CR included, and so does a heading
  inside a quote or a list item (not its container's line, as the spec first read it). No client correction is needed;
  the line check refuses a quote's or an item's heading by its source line.
- [x] **Step 2: Measure the explicit place in a real browser.** Scroll past three headings, then click one in the
  contents. Record each `onHash` the host saw, and the explicit place after each act. Measured: scrolling writes no
  place; the click writes exactly one. The callback itself is read through its effects on the history.
- [x] **Step 3: Run** both through `ccrc test` from `pwa`, the browser file with `--config vitest.browser.config.ts`.
  Expected: PASS on `main`. A row that does not hold is recorded in the note, and SC4.1 corrects it.
- [x] **Step 4: Measure the live facts, read-only, or ask the coordinator by mail.** Measured what a session can reach;
  the all-programmes pin count and the bindings with no uuid could not be measured from a session (the note says why).
  - how many programmes have `specPath`, and how many of those have `homeProject`;
  - whether every `homeProject` and every open run's `project` is a Docs project name;
  - shared pins;
  - branches shared by open runs of different programmes;
  - the `runs.branch` format beside the pin's branch;
  - how many bindings store no uuid.

  Record them in the note.
- [x] **Step 5: Commit** `test(docs): heading lines and the explicit place, characterized (SC1.1)`.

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
  - `admitNoteText(text, maxChars): { ok: true; text } | { ok: false; why: NoteTextRefusal }`, which is
    `stripMultiline`, then a trim, then the bound in code points (`NOTE_TEXT_REFUSALS` is the list, for the wire-totality
    ring);
  - `isDocCommentWord(w)`, the kebab-word census's guard, derived from `DOC_COMMENT_REFUSALS` (`shared/refusal.ts`).

- [x] **Step 1: Write the failing tests.**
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
- [x] **Step 2: Run** each file through `ccrc test` from `server`. Expected: FAIL.
- [x] **Step 3: Implement** both files.
- [x] **Step 4: Run** them, `test/rings` and `test/single-definition`. Expected: PASS.
- [x] **Step 5: Commit** `feat(docs): the section line check and the plain-note rule (SC1.2)`.

### Task SC1.3: The owner decider and its facts

**Files:**
- Create: `server/src/coord/docCommentsPolicy.ts` (`tiesOf`, `branchOfPin`, `ownerOf`, `recipientOf`,
  `defaultBranchOf`), `server/src/coord/docCommentsStore.ts` (the read `ownerFactsOf`)
- Modify: `shared/refusal.ts` (SC1's words, spec §10); the three guards (`mail-routes.test.ts`: `isDocCommentWord` in
  the scan's chain; `single-definition/core-vocab.test.ts`: `docCommentsStore.ts` in `HANDLE_HOLDERS`)
- Test: `server/test/doc-comments-owner.test.ts`

**Interfaces:**
- Consumes: `lifecycleOf`, `coordinatorLineOf`, `CoordinatorRegistryReading`, `runFactsOf`
  (`server/src/coord/programmeLifecycleStore.ts`).
- Produces:
  - `tiesOf(query)`: the one home of the default-branch skip and of the specs-only spec tie;
  - `branchOfPin(pin)`;
  - `ownerFactsOf(db, {project, section, path, branch, defaultBranch})`: the one home, in its SQL, of the run tie's
    open-run filter, its not-in-place filter (`inPlace IS NOT 1`: the column is 1 for an in-place run and NULL for every
    other, never 0) and its distinct programmes, and of the spec tie's byte-for-byte match; with each named programme's
    state, placeholder, run facts and binding; a read that throws is `{ok: false}`;
  - `ownerOf(facts)`, the spec's §5 rule: the one home of live and of the order of the non-live words;
  - `recipientOf(owner, reading)`, the spec's §5 coordinator table, over `coordinatorLineOf`: the one home of the uuid rule;
  - `defaultBranchOf(indexRead, project)`, the Docs index row's `default.name`, or unmeasured.

- [x] **Step 1: Write the failing tests:** one row per line of the spec's §5 tables, and these:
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
  - `branchOfPin` removes one qualified prefix only;
  - `defaultBranchOf`: a failed read, no row, two rows, a row not `ready` or with no default is unmeasured.
- [x] **Step 2: Run** it. Expected: FAIL.
- [x] **Step 3: Implement** the read and the deciders, and the two guard rows.
- [x] **Step 4: Run** it, `test/rings`, `test/refusal-status.test.ts`, `test/mail-routes.test.ts` and
  `test/single-definition`. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): who owns a document, from the run tie and the spec tie (SC1.3)`.

### Task SC1.4: The destination read

**Files:**
- Create: `server/src/coord/docCommentsRoutes.ts`
- Modify: `server/src/server.ts` (the composition and `MASKED_GET_ROUTES`); `server/src/docs/routes.ts` (`readIndex`,
  the projects route's own flight, lane and belief, exported for a reader outside the plugin, and `readPrimaryIndex`, the
  composition's arm over the primary node, after review 4506); `server/src/auth/gate.ts`
  (its docstring's route count); `docCommentsPolicy.ts` (`parseDestinationQuery`); the census, gate and mask tests (spec
  §10's SC1 row); `server/test/rings/fastify-l4.data.ts` (one row). `CLAUDE.md` and `README.md` need nothing: the read
  joins neither the session-only writes nor the lanes.
- Test: `server/test/doc-comments-destination.test.ts`, `server/test/docs-read-index.test.ts` (the index read's arms,
  after review 4506)

**Interfaces:**
- Consumes: `ownerFactsOf`, `ownerOf`, `recipientOf`, `defaultBranchOf`, and `coordinatorReadingOf`, injected as `(s) =>
  coordinatorReadingOf(io, cfg, s)` the way `server.ts` already does. The resolved default is the project's Docs index
  row's `default.name`, through `readPrimaryIndex` (`readIndex` over the docs composition's primary reader and lanes),
  injected as `docsIndex()`.
- Produces: `GET /api/doc-comments/destination?project&section&path&branch`, which answers `{ok: true; programme;
  coordinator}` or a refusal of the spec's Figure 1 up to the coordinator. `branch` is optional (none: no run tie); any
  other key, or a repeated one, is `bad-request`.

- [x] **Step 1: Write the failing tests.**
  - The refusals come in order.
  - The path check runs before any read.
  - No recipient is taken from the query.
  - A Docs index that could not be read, or has no default, answers `owner-unmeasured` before the store is read.
  - Dark answers `auth-off`.
  - The gate and mask suites, and the census test's new reader-doors group, go red without the door's entries.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** the door, its composition and its census entries.
- [x] **Step 4: Run** them, `test/rings`, `test/single-definition`, `test/anchors.test.ts`, `test/citations.test.ts`,
  `test/auth-gate.test.ts`, `test/box-token-census.test.ts`, `test/secret-mask.test.ts` and the tests' typecheck.
  Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): a document's comment destination (SC1.4)`.

---

## Wave SC2 — the accepted record and its notice

### Task SC2.1: The table and its one writer

**Files:**
- Modify: `server/src/coord/schema.ts`, the next slot at build time (no number is written here: the slots move as other
  waves land): `doc_comments`, spec §6, a unique index on `requestId`, no `SELECT *`. Also
  `server/src/coord/docCommentsStore.ts`: `acceptComment`, `replayOf` and `countsOf`.
- Modify, the four guards a migration and a lane row trip: `server/test/coord-db.test.ts` (its pinned schema version),
  `server/test/limit-samples-store.test.ts` (the slot arithmetic and its hand-kept DROP list),
  `server/test/run-close-switch.test.ts` (its hand-kept rewind must DROP the new table), and, for SC2.5's row,
  `server/test/lane-schedule.test.ts`.
- Create: `server/test/single-definition/doc-comments.test.ts`
- Test: `server/test/doc-comments-send-tx.test.ts`, `server/test/coord-db.test.ts`

- [x] **Step 1: Write the failing tests.**
  - A second `requestId` fails at the index.
  - A throw in the mail callback leaves no row.
  - The one-writer census goes red on a planted writer.
  - An older schema reading the newer database ignores the table.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** the table and the writer.
- [x] **Step 4: Run** them, `test/programme-lifecycle-migration.test.ts`, the four guards above and the three guards
  (`mail-routes`, `rings`, `single-definition`). Expected: PASS. Every transaction is a store method; the doors and the
  lane never hold the handle.
- [x] **Step 5: Commit** `feat(coord): the doc_comments table and its one writer (SC2.1)`.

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
  - A committed pin reads once, and its show is believed only when its commit is contained in the ref the pin names
    (`docs/policy.ts#pinnedRefWordOf`, added by SC2's review round): not contained answers `version-moved`, unmeasured
    answers `version-unreadable`. A draft's head read is a committed show and is held to the same check.
  - A draft reads at its pin, then at `head` through a committed pin with served ref `refs/heads/<branch>`.
  - `draft-changed` and `worktree-moved` answer `version-moved`.

- [x] **Step 1: Write the failing tests** over a fake `DocsReader`:
  - each mapping;
  - a draft equal to its head, and one that differs;
  - the derived pin's served ref;
  - nothing cached across pins;
  - the containment answer: `contains` believed, `not-contained` and unmeasured refused, at a committed pin and a draft's head.
- [x] **Step 2: Run** it. Expected: FAIL.
- [x] **Step 3: Implement** the port and the adapter.
- [x] **Step 4: Run** it and `test/rings`. Expected: PASS.
- [x] **Step 5: Commit** `feat(docs): the committed whole read for section comments (SC2.2)`.

### Task SC2.3: The send door and the console's list

**Files:**
- Modify: `server/src/coord/docCommentsRoutes.ts`, `server/src/coord/docCommentsPolicy.ts` (`replayVerdict`, which
  derives a draft request's committed pin; `ownerChanged`; `countsVerdict`), `shared/docComments.ts`
  (`docCommentSubject`, `docCommentNoticeBody`, the wire types), `shared/refusal.ts` (SC2's words), the census, gate and
  mask tests. The repository-instructions paragraph about the reader doors follows in its own PR after SC3.
- Test: `server/test/doc-comments-send.test.ts`, `server/test/doc-comments-send-tx.test.ts`

**Interfaces:**
- Consumes: `DocsPinnedRead`, `headingAtLines`, `admitNoteText`, the SC1 deciders, `coordinatorReadingOf`,
  `insertSystemMailTx`, the account gate.
- Produces:
  - `POST /api/doc-comments {requestId, project, pin, section, expect, text}`, in the order of the spec's Figure 1;
  - `GET /api/doc-comments[?project&section&path][&before&limit]`, every comment of this console, with its state from
    its times, its words and answer (null once erased), and `sentTo` beside the current coordinator.

- [x] **Step 1: Write the failing tests.**
  - Each refusal of Figure 1, in order, storing nothing and queuing no mail.
  - An accept writes one row and one mail from `operator`, kind `status`, subject `doc-comment:<id>`, whose body holds
    no words, path or label.
  - These answer the first receipt: a replay after a re-sign-in; a replay of a draft-origin send; a replay after the
    document moved; an erased key.
  - Other text (compared by its digest), pin, lines or project answer `key-conflict`.
  - A binding moved after the preview answers `owner-changed`.
  - The bare branch a send derives from its pin (`branchOfPin`) equals the branch the destination read answered for, so
    the `owner-changed` re-check compares the same owner query the preview asked.
  - A binding moved between the slow reads and the transaction (through a test hook on the reading) answers
    `owner-changed`.
  - A throw inside `insertSystemMailTx` answers `unavailable`, with no row.
  - The 51st open comment per programme and the 31st per hour answer `too-many`.
  - The list shows every comment whatever the sign-in.
  - Dark, both doors answer `auth-off`.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** the deciders and the doors.
- [x] **Step 4: Run** them, `test/mail-hardening.test.ts`, `test/mail-deliveries-writer.test.ts`, the census, gate and
  mask suites, the three guards, and `test/refusal-status.test.ts`. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): accept a section comment with one reference-only notice (SC2.3)`.

### Task SC2.4: The notice is record-only, and no words leak

**Files:**
- Modify: `shared/docComments.ts` (`isDocCommentMail`), `server/src/watch.ts` (`pushNewMail`'s record-only list)
- Test: `server/test/doc-comments-push.test.ts`, `server/test/doc-comments-no-words.test.ts`

- [x] **Step 1: Write the failing tests.**
  - A `doc-comment:` notice is recorded and never pushed.
  - Another `operator` mail still pushes.
  - The scan of the new files' log, refusal, mail and push calls goes red on a planted `text`, `label` or `path`.

  The notice names `ccrc-api comments read`, a verb SC3 adds: until SC3 lands a coordinator can list nothing and read
  nothing, and the console shows the comment as Queued.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** the predicate.
- [x] **Step 4: Run** them and the watcher's push suite. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): a comment's notice is record-only (SC2.4)` (one commit with SC2.5, which shares
  `watch.ts`).

### Task SC2.5: The erase lane

**Files:**
- Create: `server/src/coord/docCommentsEraseLane.ts`
- Modify: `docCommentsStore.ts` (`eraseDueInTx`), `docCommentsPolicy.ts` (`eraseDue`), `shared/docComments.ts`
  (`DOC_COMMENT_RETENTION_MS`, 90 days), `server/src/laneSchedule.ts` (one hourly row), `server/src/watch.ts` (the call,
  never awaited, as `sweepSequenceRetention`)
- Test: `server/test/doc-comments-erase.test.ts`, `server/test/lane-schedule.test.ts`

**Interfaces:**
- Produces: `eraseDue(row, now)`, clocked on `answeredAt`, or on the row's ended programme's `planEndAt` for an
  unanswered comment, and one lane pass through `CoordStore.eraseDocComments(now)`.

- [x] **Step 1: Write the failing tests.**
  - Answered 90 days ago: erased.
  - Unanswered on a live programme: never erased.
  - Ended 90 days ago and unanswered: erased.
  - Ended with no `planEndAt` (an older end the migration kept): never erased by age.
  - A reopen clears `planEndAt`, and the pending erase stops.
  - An erase keeps the ids, pin, lines, label and times, and drops both digests.
  - A restored row past the age is erased again.
  - An unreadable store erases nothing and logs one line.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** the decider, the writer, the lane and its row. The lane declares a consumer-side port, as
  `sequenceRetentionLane.ts` does, and reaches the store's method through it, never a handle of its own.
- [x] **Step 4: Run** them, `test/lane-schedule.test.ts` and the three guards. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): erase section comment words by age (SC2.5)` (with SC2.4).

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
  - `CLAUDE.md`, `README.md` (the derived lane counts). As built (build wave 83, the coordinator's ruling): `README.md`
    only. `CLAUDE.md` is not changed beside other files, because the review judge refuses instructions changed beside
    other files, and no test needed the sentence; the sentences for every comment door land in a pull request of their own
    after SC3;
  - the three guards: `isDocCommentWord` also admits the envelope's info string `ccrc-doc-comment` (`mail-routes.test.ts`);
    one `rings/fastify-l4.data.ts` row for `docCommentsCoordRoutes.ts`; no `HANDLE_HOLDERS` row, because the doors reach
    the store only through its methods;
  - the lane source: `server/test/routeRegistrations.ts`, or declared in the census file. As built: declared in
    `box-token-census.test.ts` (`DOC_COMMENT_COORD_LANES`, in `ALL_LANES` and `MACHINE_LANES`), and the doors register
    from `server.ts#buildServer`, so `coord/routes.ts` does not change.

  `coord-routes-single-file.test.ts` covers only the coordination prefixes, which these paths are not, so it needs no
  row.
- Test: `server/test/doc-comments-coord.test.ts`

**Interfaces:**
- Consumes: `CoordStore#claimsProgramme`, after attribution.
- Produces: the three doors of the spec's §7.

- [x] **Step 1: Write the failing tests.**
  - The list carries no words or label.
  - A read stamps `readAt` once.
  - An answer stamps `readAt` if it is unset. The same answer replays; another is `already-answered`.
  - Each answers `comment-not-yours` with one detail: a missing comment, another programme's comment, the old
    coordinator after a hand-over, and an ended programme's comment; the list door answers it for a slug the caller does
    not lead.
  - An erased comment reads with no words.
  - A seeded binding with no stored uuid is served.
  - The doors work dark.
  - The other-lanes census goes red without its two rows.
- [x] **Step 2: Run** it and each census suite. Expected: FAIL.
- [x] **Step 3: Implement** the doors, writers, gate rows and prose.
- [x] **Step 4: Run** them, `test/rings`, `test/mail-routes.test.ts` and `test/single-definition`. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): the coordinator reads and answers section comments (SC3.1)`.

### Task SC3.2: The envelope

**Files:**
- Modify: `server/src/coord/envelope.ts` (`renderDocCommentEnvelope`, `fenceFor` over the whole envelope),
  `docCommentsCoordRoutes.ts`
- Test: `server/test/doc-comments-envelope.test.ts`

- [x] **Step 1: Write the failing tests.** (As built: written after the renderer, which landed with SC3.1's doors, so
  measured red by SC3-M2 instead; the task note says so.)
  - Runs of three, five and nine backticks in the comment, the label and the path never close the fence.
  - A comment holding `comment: 99` and `--` leaves the header unchanged.
  - Markdown and HTML are carried byte for byte.
  - The version line names the commit.
- [x] **Step 2: Run** it. Expected: FAIL.
- [x] **Step 3: Implement** the renderer.
- [x] **Step 4: Run** it, `test/coord-envelope.test.ts` and `test/mail-envelope-parse.test.ts`. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): the section comment's fenced envelope (SC3.2)`.

### Task SC3.3: The answer notice

**Files:**
- Modify: `docCommentsCoordRoutes.ts` (after the answer's commit, one notice through `server/src/notice.ts#NoticeSink`
  in mode `push`, the spec's Figure 2 push, handed to the file as `coordCallsRoute.ts` is handed it), `server/src/server.ts`
- Test: `server/test/doc-comments-answer-notice.test.ts`

- [x] **Step 1: Write the failing tests.** (As built: written after the notice, which landed with SC3.1's answer door, so
  measured red by SC3-M3 instead; the task note says so.)
  - A first answer raises one notice holding the id and the programme, and no words.
  - A replayed answer writes nothing and raises nothing.

  No dedupe key is set: the answer's transaction is what stops a second notice.
- [x] **Step 2: Run** it. Expected: FAIL.
- [x] **Step 3: Implement** the notice.
- [x] **Step 4: Run** it. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): an answered comment notifies the operator once (SC3.3)`.

### Task SC3.4: Notify

**Files:**
- Modify: `docCommentsRoutes.ts` (`POST /api/doc-comments/:id/renotify`), `docCommentsStore.ts` (`notifyInTx`),
  `shared/refusal.ts` (`not-queued`), the census and gate tests, `CLAUDE.md` (as built: not changed, SC3.1's ruling). Also
  `docCommentsPolicy.ts` (`queuedVerdict`, `renotifyVerdict`) and `docCommentsStore.ts` (`notifyFactsOf`, `programmeFactsOf`,
  over which the destination read's own `ownerOf` and `recipientOf` decide the recipient words)
- Test: `server/test/doc-comments-renotify.test.ts`

- [x] **Step 1: Write the failing tests.**
  - After a hand-over, one record-only mail goes to the heir.
  - A second Notify is a replay with no mail.
  - A Read comment answers `not-queued`, and an unknown id `not-found`.
  - Every recipient refusal of SC1.3 applies.
  - Dark answers `auth-off`.
- [x] **Step 2: Run** it. Expected: FAIL.
- [x] **Step 3: Implement** the door and the writer.
- [x] **Step 4: Run** it and the census and gate suites. Expected: PASS.
- [x] **Step 5: Commit** `feat(coord): notify the current coordinator of a queued comment (SC3.4)`.

### Task SC3.5: The client rows and the reference page

**Files:**
- Modify: `ccd/ccrc-api` (`comments.list`, `comments.read`, `comments.answer`; the header's count and number words)
- Create: `ccd/coordinator-skill/references/doc-comments.md`, with the content given in the spec's §7. It names only the
  `ccrc-api comments …` verbs, never an `/api/…` path: `coordinator-skill.test.ts` requires every path a reference page
  writes to be registered in the coordination route files. `comments.answer` follows the client's append-last pair rule
  (`ccrc-api-closed.test.ts`), and if the rows gate on a capability, the cap-reader count (pinned at 8) moves with them.
- Test: `server/test/ccrc-api-closed.test.ts`, `server/test/ccrc-api.test.ts` (the pinned length, 110 to 113), and a
  new `server/test/ccrc-api-comments.test.ts` (fixture HOMEs and a loopback server, as `ccrc-api-mail-quote.test.ts`)

- [x] **Step 1: Write the failing tests.**
  - `comments read` prints the envelope as served.
  - `comments answer --json -` sends `byId`, `byUuid` and the text.
  - The pins count the new rows.
  - The skill install suite ships the page.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** the rows and write the page.
- [x] **Step 4: Run** them, `test/coordinator-skill.test.ts` and `test/skill-size-ratchet.test.ts`. Expected: PASS.
- [x] **Step 5: Commit** `feat(ccd): the coordinator's comment verbs and reference (SC3.5)`.

---

## Wave SC4 — the action in the Docs page's reader

This wave starts once SC3 is on `main`. It does not wait for the session drawer, and puts no gate on it: the drawer
hosts the same `DocsHead`, so the control appears there once both are on `main`, and whichever wave lands second adds the
drawer's cases.

### Task SC4.1: The headings job

**Files:**
- Modify: `pwa/src/lib/renderTree.ts` (`renderedHeadings`), `pwa/src/lib/readerRenderJob.ts` (a `headings` job)
- Test: `pwa/test/doc-comment-heading-lines.test.ts`, `pwa/test/render-tree.test.ts`

**Interfaces:**
- Produces: `renderedHeadings(root, src)`, which holds only headings that pass `headingAtLines` on `src`. SC1.1 recorded
  no numbering correction: every heading's `data-line` is its own line, a quote's or a list item's included, and
  `headingAtLines` is what leaves those out. The job runs when the composer first opens.

- [x] **Step 1: Write the failing tests.**
  - Every heading of SC1.1's documents comes with its lines.
  - Quote and list-item headings are left out.
  - An ordinary render runs no extra parse.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement** the collector and the job.
- [x] **Step 4: Run** them. Expected: PASS.
- [x] **Step 5: Commit** `feat(docs): headings with their source lines, on demand (SC4.1)`.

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

- [x] **Step 1: Write the failing tests.**
  - The destination is asked first; with no owner, the action says why and opens nothing.
  - The composer opens on the explicit place's heading, or on no section with Send off.
  - A repeated title shows "line N".
  - A refusal keeps the text (in `sessionStorage` per pin and lines, cleared on accept), through
    `pwa/src/lib/storage.ts`, which `rings/pwa-one-owner.test.ts` holds as the one owner of that storage.
  - A retry reuses the `requestId`.
  - The three states display.
  - A Queued comment of an ended programme reads "sent to A; the programme has ended" (spec §7), with no tap on Notify.
  - `**x**`, `<b>` and a backtick fence render literally.
  - Parts, HTML, raw views and docs-folder pages offer nothing; dark disables the action.
- [x] **Step 2: Run** each file. Expected: FAIL.
- [x] **Step 3: Implement** with text nodes only.
- [x] **Step 4: Run** them and `test/contrast.test.ts`. Expected: PASS.
- [x] **Step 5: Commit** `feat(docs): the section comment composer and its states (SC4.2)`.

### Task SC4.3: The page reader's mount

**Files:**
- Modify: `pwa/src/docs/DocsHead.tsx`: one **Comment** control and "Comments from this console", both in Page details
  only, as Print is. The head's action row, its tests and its budgets do not move. Also `pwa/test/control-census.test.ts`,
  `pwa/test/tap-targets.test.tsx`, `pwa/design/audit.mjs`.
- Run unchanged: the head tests that pin the action row (`docs-desk-head.test.tsx`, `docs-compact-head.test.tsx`,
  `docs-one-bar.test.tsx`, `docs-screen.test.tsx`) and the browser head suites measured against
  `pwa/browser/docsHeadBudgets.ts`.

**Interfaces:**
- Consumes: `commentOffer`, `CommentSheet`, `CommentList`.
- Produces: the mount.

- [x] **Step 1: Write the failing census and tap rows.** A control that cannot be placed without changing an existing
  entry, floor row, budget, or a head test's action list is a stop-and-ask.
- [x] **Step 2: Run** each. Expected: FAIL.
- [x] **Step 3: Implement** the mount.
- [x] **Step 4: Run** them, the four head tests above and the head browser suites. Expected: PASS, the head tests
  unchanged.
- [x] **Step 5: Commit** `feat(docs): comment on a section from the page reader (SC4.3)`.

### Task SC4.4: The real browser

**Files:**
- Create: `pwa/browser/docs-comments.browser.test.ts`
- Modify: the README's Docs section

**Interfaces:** consumes the whole of SC4; produces nothing new.

- [x] **Step 1: Write the test.**
  - Jump to a section, open Comment, see the destination, send, and see Queued.
  - `owner-changed` from a fake server keeps the text.
  - No owner says why.

  The fast PR run skips the browser leg, so run this test locally; the merge queue runs it.
- [x] **Step 2: Run** it through `ccrc test` with `--config vitest.browser.config.ts`. Expected: PASS.
- [x] **Step 3: Commit** `test(docs): section comments in a real browser (SC4.4)`.

---

## Wave SC5 — whole on every width (native Docs reader wave 87)

SC4 left three limits (D-9237's last sentence, D-9249, and the review's F1 and F2 of the unknown outcome). This wave closes
them: a reader opened at 600 px or wider (the Docs page, a Docs tab and the session drawer, which draw the desk head) gets Page
details, so Comment and Print are there; Back closes an open composer before it leaves anything; the text is kept while it is
typed; and the second-comment warning cannot be lost. The app side only: no door, no server source and nothing in `shared/`
changes. Task SC5.0 carries the review's smaller items; SC5.2 and SC5.3 wait for the coordinator's ruling on the design below.

### Task SC5.0: Carries, each a commit of its own

**Files:** `server/test/box-token-census.test.ts` (one case and its describe's comment); new note
`docs/superpowers/programs/native-docs-reader/x6-f1-fu-instructions-sentences.md`; `pwa/src/docs/comments/CommentSheet.tsx`,
`DocComments.tsx`; `pwa/src/lib/api.ts` (one comment); `pwa/test/docs-comments-sheet.test.tsx`, `markdown-purity.test.ts`;
`pwa/browser/docs-comments.browser.test.ts`.

- [x] **a. The comment doors' census pin.** One case in the reader doors' describe: the repository instructions' box-token
  bullet names every comment door (the reader's four and the coordinator's three) by its backticked verb and path, in both
  directions, and keeps the sentence that holds a comment's words inside the read door's envelope. Measured red by removing one
  door's name from the bullet (restored before the commit; the instructions file is not changed by this wave). The note records
  the sentences of wave 86 and the code under each.
- [x] **b. The unknown outcome lives until a send is accepted** (see SC5.1).
- [x] **c. Words and pins.** The sheet's stale comment on a moved pin (the composer sends the pin it opened on); `lib/api.ts`'s
  stale "one place base64url is spoken" (`lib/base64url.ts` is that place); a case that holds the destination asking across a
  moved pin, red with the asking line deleted; the purity pin fails on an entry of the walk's refused list it does not name, and
  the heading-lines importer check matches a specifier with an extension.
- [x] **d. A failed destination re-ask under an open composer** leaves a way on: the composer offers **Check again**, which asks
  the destination once more (an `owner-changed` re-ask fails the same way), and a moved pin re-asks only when the destination's
  own query moved (its project, path and `branchOfPin`), since the pin's commit is not part of it. Red: a failed re-ask, then
  Check again, then Send on.
- [x] **e. Escape in the compact row's Page details** through the real head, in the browser file: the composer closes and Page
  details stays open (the jsdom stand-in parent held it alone).

### Task SC5.1: The unknown outcome, kept (review 4659 F1 and F2)

**Files:** `pwa/src/docs/comments/CommentSheet.tsx`, `commentWords.ts`; `pwa/test/docs-comments-sheet.test.tsx`,
`docs-comments-words.test.ts`; the README's sentence on the unknown outcome.

- [x] **Step 1: Write the failing tests.** An unknown outcome, an edit, a refusal of the edited send, another edit: the warning
  shows and the send takes a new id. An unknown outcome, a close and a reopen on that section, an edit: the warning shows.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement.** The record of what the unknown send carried (text and section) is cleared only by an accepted send;
  a refusal answered for a later send leaves it. It is saved in the draft's value beside the text and read back when the
  composer opens. The README's sentence says the warning holds across a refusal and a reopen.
- [x] **Step 4: Run** them, `docs-comments-words` and the census and tap files. Expected: PASS.
- [x] **Step 5: Commit** `fix(docs): the second-comment warning outlives a refusal and a reopen (SC5.1)`.

### Task SC5.2: Page details on the desk row (waits for the coordinator's ruling)

**Files:** `pwa/src/docs/DocsHead.tsx`, `pwa/src/docs/docs.css` (and `docsHeadWords.ts` if a stage boundary moves);
`pwa/test/docs-desk-head.test.tsx`, `control-census.test.ts`, `tap-targets.test.tsx` and the other head tests where they pin
the desk row; `pwa/browser/docs-compact-head.browser.test.ts`, `docs-drawer.browser.test.ts`, `docs-print.browser.test.ts` or
`docs-comments.browser.test.ts` (Print from the desk entry).

**Interfaces:**
- Produces: one Page details owner in `DocsHead.tsx` (`usePageDetails`, the open state, the panel's id, the button's ref and the
  Escape handling, and `PageDetailsPanel`, the `div.docs-more-panel` region whose tail is Comment with its list and the artifact
  list). `PhoneHead` and the desk head (`HeadRowAndLine`) both mount it; neither keeps a copy.
- The desk row's entry: a `.docs-more` button, the last child of the row's actions on a leaf, an icon with no words at every
  stage (it never folds), sized as the row's other icons (the icon's own width under a mouse, a tap under a coarse pointer), named
  "Page details". The desk panel follows the row, before the truth line, hidden while closed, and holds Print, Layout, Comment
  with its list and the artifact list (the row's links and the truth line are not repeated). Escape in the button or the panel
  closes it and puts the focus back on the button; a navigation closes it (`pageHeadKey`).
- The four standing rules it moves, as the coordinator ruled for this wave: the page's name keeps the room it has today at every
  width, and where the icon costs room the stage boundary moves, not the name (at the last stage, where no boundary is left to
  move, D-9266 says what the icon costs); on a Docs tab at 1280 the action words may fold one stage earlier only where Chrome
  shows no room; at the last stage the keyboard goes through the row's actions, Page details, the open panel's controls, the
  truth line, then Open in browser; and the desk head's no-Page-details pins and the control-list count are pinned again, each
  in the commit that changes the behaviour. No number in `pwa/browser/docsHeadBudgets.ts` moves (a stop and ask).

- [x] **Step 1: Write the failing tests.** The desk head's jsdom file: Page details is the row's last control on a leaf, opens
  the panel with Print and Comment, closes on Escape with the focus back; none on a listing or an outside folder. The census and
  tap rows for the desk control. The compact head's browser file: the control list (ten names), Page details present at 600,
  768 and 1280, the last stage's keyboard order, and, measured in Chrome, the Docs tab rows at 1280 and the 900 to 1480 sweep.
  The drawer's browser file: at a desk width the drawer's head draws Page details and its Comment. Print reached from the desk
  entry, in a real browser.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement** the owner, the desk entry and its rule, then measure the sweep and the Docs tab rows in Chrome and
  move a stage boundary where the name would lose room.
- [x] **Step 4: Run** the head's four jsdom files, the census and tap files, and the compact head, drawer, print, reader layouts
  and reader-mode head browser files. Expected: PASS, every budget number unchanged.
- [x] **Step 5: Commit** `feat(docs): Page details on the desk row, with Print and Comment (SC5.2)`.

### Task SC5.3: Back closes the composer first (waits for the coordinator's ruling; repays D-9249)

**Files:** `pwa/src/lib/historyPlaces.ts`, `pwa/src/lib/popstate.ts`, `pwa/src/lib/router.ts` (its writer's comment),
`pwa/src/session/drawerEntry.ts` (the token reader takes a key), `pwa/src/docs/comments/DocComments.tsx`;
`pwa/test/reader-places.test.ts`, `drawer-entry.test.ts`, `router-push-here.test.ts`, `docs-comments-sheet.test.tsx`;
`pwa/browser/docs-comments.browser.test.ts`, `docs-drawer.browser.test.ts`.

**Interfaces:**
- What the composer adds to history: ONE entry per opening, at the current address, written by the drawer's own writer
  (`router.ts#pushHereWith`) under its own key, `docComment`, holding a token minted for the opening. It carries no place, so the
  reader's place entries keep their meaning, and in the drawer it stands above the drawer's entry and keeps its token, so the
  drawer's in-memory addresses keep theirs.
- The decision: `historyPlaces.ts#decidePop` takes one more input, the open composer's entry (its index and the index it was
  opened over), and one rule before every other: a pop that lands below the composer's entry closes the composer; when it lands
  on the entry the composer was opened over it is consumed (no place moves and no subscriber runs, so the page, its place and
  the drawer stay); a landing further down keeps the decision it would have had without the composer. An entry carrying a
  composer token with no composer open is stale, as a place of an ended visit is (rule 5).
- The act: `popstate.ts` holds one composer host slot (as it holds the reader place host) and closes the composer on the
  decider's word. A close by Escape or the sheet's Close steps back off the composer's own entry when it is on top (an accepted
  send does not close the composer: it stays open with the receipt, and its Close is that close), as the drawer's close does (`drawerEntryOnClose`, read from the token, never from the push returning), and that landing
  is consumed. A refused push opens the composer with no entry: Back then does what it did in SC4.

- [x] **Step 1: Write the failing tests.** The decider's rows (a composer over the base entry, over a place entry, over the
  drawer's entry; a landing two below; a dead composer entry by Forward). In jsdom through the mount: Back with the composer
  open closes it and leaves Page details, the place and the address. In Chrome: on the page with a jump's place entry under the
  composer, and in the drawer, Back closes the composer only, and the next Back moves the place or closes the drawer as before.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement** the rule, the host slot and the composer's entry.
- [x] **Step 4: Run** them, `reader-places`, `drawer-entry`, `router-push-here`, the reader-mode places files and the drawer's
  jsdom files. Expected: PASS.
- [x] **Step 5: Commit** `feat(docs): Back closes the comment composer first (SC5.3)`.

### Task SC5.4: The text is kept while it is typed

**Files:** `pwa/src/docs/comments/CommentSheet.tsx`, `commentWords.ts`; `pwa/test/docs-comments-sheet.test.tsx`,
`docs-comments-words.test.ts`; the README, the SC4 note's D-9249 line and the spec's §3.

**Interfaces:**
- The draft's key is the project and the document's place: `draftKey(project, pin)`, the pin less its version (no commit, no
  lines, no words; the project since review 4679 M4, the place since D-9281), in the tab's storage through `lib/storage.ts`. Its
  value holds the text, the section picked (its lines, or none), the last attempt's request id with what it carried, the unknown
  outcome's record (SC5.1), the version it was typed on, the digest of the chosen section's own source text, the section's
  heading path and the several-match mark (D-9281).
- It is written as the text or the section changes, before a section is picked too; it is read back whole when the composer opens
  on the same version (the draft's section, when it has one, wins over the page's place); an accepted send removes it. On another
  version of the document, what comes back is D-9281's. A send's request id is chosen in this order: the last attempt's id when
  the text and the section are what it sent; else the id of an unknown send of exactly this text and section; else a new one
  (review 4679 M1).

- [x] **Step 1: Write the failing tests.** Typed with no section, closed, reopened: the text is back and Send off until a section
  is picked. Typed on a section, closed, reopened: text and section back. Reopened on another pin: empty. An accepted send:
  nothing back. A retry after a reopen reuses the id.
- [x] **Step 2: Run** them. Expected: FAIL.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** them and the census, tap and literal-census files. Expected: PASS.
- [x] **Step 5: Commit** `feat(docs): the comment's text is kept while it is typed (SC5.4)`.

---

## Mutation rows

Each row is measured red and then restored from a saved copy, with the failing count recorded in the run's Results. Each
filter has one home, and its mutant is aimed at that file (review 4481's A5). SC1's counts are in
`docs/superpowers/programs/native-docs-reader/sc1-measurements.md`.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| SC1-M1 | `shared/docHeadingLines.ts` (moved from `shared/docComments.ts` in SC4, D-9238) | the level not compared | `doc-comments-heading` |
| SC1-M2 | `shared/docHeadingLines.ts` (moved from `shared/docComments.ts` in SC4, D-9238) | the label not passed through `stripLine` | `doc-comments-heading` |
| SC1-M3 | `shared/plainNote.ts` | a bespoke strip in place of `stripMultiline` | `plain-note` (its behaviour cases and its scan that the file imports and calls `stripMultiline` and spells no character class) |
| SC1-M4 | `docCommentsStore.ts` | in-place runs counted in the run tie | `doc-comments-owner` |
| SC1-M4b | `docCommentsStore.ts` | terminal runs counted in the run tie | `doc-comments-owner` |
| SC1-M5a | `docCommentsPolicy.ts` | ambiguity counted over non-live programmes | `doc-comments-owner` |
| SC1-M5b | `docCommentsStore.ts` | ambiguity counted over runs (the distinct programmes not taken) | `doc-comments-owner` |
| SC1-M6 | `docCommentsPolicy.ts#tiesOf` | the spec tie for any section | `doc-comments-owner` |
| SC1-M7 | `docCommentsPolicy.ts#recipientOf` | an unreadable registry folded into `no-coordinator` | `doc-comments-owner` |
| SC1-M8 | `docCommentsRoutes.ts` | the path check skipped: a read made before it | `doc-comments-destination` |
| SC1-M9 | `docCommentsPolicy.ts#tiesOf` | the default-branch skip removed | `doc-comments-owner` |
| SC1-M10 | `docCommentsPolicy.ts#recipientOf` | the stored uuid ignored (the uuid rule) | `doc-comments-owner` |
| SC2-M1 | `docCommentsRoutes.ts` | the account gate skipped | `doc-comments-send` |
| SC2-M2 | `docCommentsStore.ts#acceptComment` (the one caller of `shared/docComments.ts#docCommentNoticeBody`, which takes no words) | the words in the notice body | `doc-comments-send` |
| SC2-M3 | `docCommentsPolicy.ts` | a replay compared against the draft pin as sent | `doc-comments-send` |
| SC2-M4 | `docCommentsPolicy.ts` | the key scoped to the actor | `doc-comments-send` |
| SC2-M5 | `docCommentsStore.ts#acceptComment` (the transaction is a store method, so its re-read lives there) | the binding not re-read inside the transaction | `doc-comments-send-tx` (the binding moved between the reads and the transaction) |
| SC2-M6 | `server/src/docs/routes.ts` | a draft accepted without the head comparison | `doc-comments-pinned-read` |
| SC2-M7 | `watch.ts` | the record-only predicate removed | `doc-comments-push` |
| SC2-M8 | `docCommentsPolicy.ts` | an open comment of a live programme erased | `doc-comments-erase` |
| SC2-M9 | `docCommentsStore.ts` | the digests kept at the erase | `doc-comments-erase` |
| SC2-M10 | `docCommentsPolicy.ts` | the text digest left out of the replay compare | `doc-comments-send` |
| SC2-M11 | `server/src/docs/routes.ts#pinnedShow` | a committed show believed without its containment answer (`pinnedRefWordOf` not asked) | `doc-comments-pinned-read` (3 of 16, measured in SC3's note) |
| SC3-M1 | `docCommentsCoordRoutes.ts` | another programme's comment readable | `doc-comments-coord` |
| SC3-M2 | `envelope.ts` | the fence computed over the comment alone | `doc-comments-envelope` |
| SC3-M3 | `docCommentsCoordRoutes.ts` | a replayed answer raises a notice | `doc-comments-answer-notice` |
| SC3-M4 | `docCommentsStore.ts` | Notify mails one incarnation twice | `doc-comments-renotify` |
| SC4-M1 | `CommentList.tsx` | a comment rendered through the Markdown component | `docs-comments-sheet` |
| SC4-M2 | `CommentSheet.tsx` | the text cleared on a refusal | `docs-comments-sheet` |
| SC4-M3 | `CommentSheet.tsx` | a default section without an explicit place | `docs-comments-sheet` |
| SC5-M1 | `CommentSheet.tsx` | the unknown outcome's record cleared by any refusal | `docs-comments-sheet` |
| SC5-M2 | `CommentSheet.tsx` | the unknown outcome's record left out of the saved draft | `docs-comments-sheet` |
| SC5-M3 | `DocComments.tsx` | no asking state while the destination is asked again for a moved pin | `docs-comments-sheet` |
| SC5-M4 | `pwa/src/docs/comments/commentWords.ts` | a relative import the closure walk cannot map (it lands in the walk's refused list) | `markdown-purity` |
| SC5-M5 | `DocsHead.tsx` | the desk row draws no Page details | `docs-desk-head` |
| SC5-M6 | `lib/historyPlaces.ts#decidePop` | the composer rule removed | `reader-places` and `docs-composer-back` |
| SC5-M7 | `CommentSheet.tsx` | the draft written only on a refusal | `docs-comments-sheet` |
| SC5-M8 | `CommentSheet.tsx` | the draft's write before the request leaves removed (fix round 1, F1) | `docs-comments-sheet` |
| SC5-M9 | `CommentSheet.tsx` | an unknown send's own id not reused for its own words (fix round 1) | `docs-comments-sheet` |
| SC5-M10 | `DocsHead.tsx#DeskPageDetails` | the desk's comment root not keyed by the page (fix round 1, A1) | `docs-desk-head` |
| SC5-M11 | `lib/router.ts#stepOffDeadComposerEntry` | both of its guards removed (a live opening's entry, and the entry already stepped off) (fix round 1, A3) | `docs-composer-back` |
| W91-M1 | `commentWords.ts#recordAfterAnswer` | a closed composer's refusal removes the send's entry (review 4679 F1) | `docs-comments-words` (2 of 48), `docs-comments-sheet` (2 of 84) |
| W91-M2 | `CommentSheet.tsx` | a write the store refused not said (review 4679 M3). Its other arm, a refused write recorded as written, has no guard: no sequence the suite drives tells it apart (review 4775 F9 measured 90 of 90 green with it) | `docs-comments-sheet` (1 of 84) |
| W91-M3 | `commentWords.ts#draftKey` | the key without the project (review 4679 M4) | `docs-comments-words` (1), `docs-comments-sheet` (1) |
| W91-M4 | `commentWords.ts#withUnknown` | the record keeps the older id of the same words (review 4679 M8) | `docs-comments-sheet` (1 of 84) |
| W91-M5 | `DocsHead.tsx#DeskPageDetails` | a child other than the comment root in the closed panel (review 4714) | `docs-layout-row` (1 of 15) |
| W91-M6 | `useArtifacts.ts` | the store's under-way check removed (item 5) | `artifact-list` (1 of 35) |
| W91-M7 | `useArtifacts.ts` | the store keeps no revoke state (item 5) | `artifact-list` (8 of 35) |
| W91-M8 | `ArtifactList.tsx` | one key for every page (item 5) | `artifact-list` (1 of 35) |
| W91-M9 | `useArtifacts.ts` | no read again after a revoke that ended with no list mounted (item 5) | `artifact-list` (1 of 35) |
| W91-M10 | `DocsHead.tsx#DeskPageDetails` | the empty panel's sentence never drawn (item 6) | `docs-desk-head` (5 of 59) |
| W91-M11 | `DocsHead.tsx#DeskPageDetails` | the sentence drawn in a closed panel (item 6) | `docs-desk-head` (5 of 59) |
| W91-M12 | `docsHeadWords.ts#deskDetailsNoteFor` | too large read as failed (item 6) | `docs-desk-head` (1 of 59) |
| W91-M13 | `commentWords.ts#draftKey` | the key keeps the commit (D-9281) | `docs-comments-words` (1 of 58), `docs-comments-sheet` (7 of 90) |
| W91-M14 | `commentWords.ts#sectionDigest` | the digest over the whole file, not the section (D-9281) | `docs-comments-words` (2 of 58), `docs-comments-sheet` (3 of 90) |
| W91-M15 | `commentWords.ts#draftAcrossVersions` | no digest check: the text always comes back (D-9281) | `docs-comments-words` (1), `docs-comments-sheet` (1) |
| W91-M16 | `commentWords.ts#draftAcrossVersions` | only the old lines may match: no shift (D-9281) | `docs-comments-words` (2), `docs-comments-sheet` (1) |
| W91-M17 | `commentWords.ts#draftAcrossVersions` | unknown sends keep their ids and are not earlier (D-9281) | `docs-comments-words` (1), `docs-comments-sheet` (1) |
| W91-M18 | `CommentSheet.tsx` | the draft written while another version's draft waits (D-9281) | `docs-comments-sheet` (1 of 90) |
| W91-M19 | `commentWords.ts#maybeSecondComment` | an earlier send does not warn (D-9281) | `docs-comments-words` (1), `docs-comments-sheet` (1) |
| W91-M20 | `docsHeadWords.ts#rowStagesFor` | a fine pointer gets the fifth stage too (D-9282) | `docs-desk-head` (3 of 64); Chrome, `docs-compact-head`'s mouse cases (6 of 8 selected) |
| W91-M21 | `DocsHead.tsx#DeskPageDetails` | View on GitHub drawn in a closed panel (D-9282) | `docs-desk-head` (2 of 64) |
| W91-M22 | `DocsHead.tsx#ActionsRow` | View on GitHub left in the row at stage 4, so drawn twice (D-9282) | `docs-desk-head` (3 of 64) |
| W91-M23 | `DocsHead.tsx#HeadRowAndLine` | View on GitHub not drawn in the panel at stage 4 (D-9282) | `docs-desk-head` (2 of 64) |
| W91-M24 | `DocsHead.tsx#useRowStage` | the probe watches GitHub's own move (D-9282) | `docs-desk-head` (1 of 64); Chrome, the page loops and the case times out (1 of 1) |
| W91-M25 | `commentWords.ts#draftAcrossVersions` | no heading-path check (review 4775 F2) | `docs-comments-words` (2 of 66), `docs-comments-sheet` (1 of 93) |
| W91-M26 | `commentWords.ts#draftAcrossVersions` | the match at the old lines does not win (F2). Equivalent since fix round 2: the nearest rule, with F3 (b) taking `atOld` out of `twin`, picks the old lines' match whenever one matches, so dropping the `atOld ??` arm changes no answer, and review 4822 F11 measured it 0 red (words 69, sheet 93); the 1 of 66 was taken before that round | none (the arm is redundant, not guarded) |
| W91-M27 | `commentWords.ts#draftAcrossVersions` | a tie never marked (F2) | `docs-comments-words` (1), `docs-comments-sheet` (1) |
| W91-M28 | `commentWords.ts#draftNoteFor` | the "chosen then" note shown on a tie (F2). The note's one choice lives there since fix round 2 (the sheet only draws it); the count is the sheet's, taken when the choice was still in `CommentSheet.tsx` (amended 2026-12-08, review 4822 F15) | `docs-comments-sheet` (1 of 93) |
| W91-M29 | `commentWords.ts#readDraft` | the older shape, with no path, read (F2) | `docs-comments-words` (1 of 66) |
| W91-M30 | `CommentSheet.tsx` | a failed headings job decides the stored draft (F3) | `docs-comments-sheet` (1 of 93) |
| W91-M31 | `commentWords.ts#sectionSource` | lines split on `\n` alone, not by `sourceLines` (F4) | `docs-comments-words` (2 of 66) |
| W91-M32 | `CommentSheet.tsx` | the "cannot keep your text" sentence never leaves (F10) | `docs-comments-sheet` (1 of 93) |
| W91-M33 | `docsHeadWords.ts#deskDetailsNoteFor` | whether Print is drawn ignored (F1) | `docs-desk-head` (3 of 68) |
| W91-M34 | `docsHeadWords.ts#deskDetailsNoteFor` | a draft read by range says nothing (F1) | `docs-desk-head` (3 of 68) |
| W91-M35 | `DocsHead.tsx#DeskPageDetails` | the panel's View on GitHub without the carry (F5) | `docs-desk-head` (1 of 72) |
| W91-M36 | `DocsHead.tsx#ActionsRow` | the row's View on GitHub without the carry (F5) | `docs-desk-head` (1 of 72) |
| W91-M37 | `DocsHead.tsx#GithubAction` | the own-move mark under a fine pointer too (F6) | `docs-desk-head` (1 of 72) |
| W91-M38 | `DocsHead.tsx#HeadRowAndLine` | GitHub's refusal drawn in the row at stage 4, not the panel (F7) | `docs-desk-head` (1 of 72) |
| W91-M39 | `useArtifacts.ts#useArtifactPageStay` | leaving the page keeps its sentence (review 4775 advisory, item 5) | `artifact-list` (1 of 37) |
| W91-M40 | `useArtifacts.ts` | a failure after the person left stores its sentence (item 5) | `artifact-list` (1 of 37) |
| W91-M41 | `DocsHead.tsx#ProjectHead` | the head holds no stay (item 5) | `artifact-list` (1 of 38) |
| W91-M42 | `docsHeadWords.ts#deskDetailsNoteFor` | a settled slot with no read says "Still opening" (review 4798 F1) | `docs-desk-head` (3 of 77: the image, the file with no preview, the decider) |
| W91-M43 | `docsHeadWords.ts#deskDetailsNoteFor` | the class cap ignored: a range slot within it speaks (F1, F4) | `docs-desk-head` (1 of 77) |
| W91-M44 | `docsHeadWords.ts#deskDetailsNoteFor` | a PDF drawn whole speaks (F1, F4) | `docs-desk-head` (2 of 77: the PDF on the screen, the decider) |
| W91-M45 | `DocsHead.tsx#DeskPageDetails` | the print control the screen publishes ignored (F1, its real path) | `docs-desk-head` (4 of 77 in the run that measured it: the large Markdown file on the screen, the two provided-control cases, the sub-pixel probe case. The sub-pixel case is flaky as a catcher: it passed 5 of 5 alone unmutated and failed 1 of 2 alone under the mutant, so three are stable; review 4822 F12) |
| W91-M46 | `CommentSheet.tsx` | the several-match mark not stored with the draft (F2) | `docs-comments-sheet` (1 of 93) |
| W91-M47 | `CommentSheet.tsx` | a pick leaves the mark standing (F2) | `docs-comments-sheet` (1 of 93) |
| W91-M48 | `commentWords.ts#draftAcrossVersions` | no mark when the old lines win (F3 (b)) | `docs-comments-words` (1 of 69) |
| W91-M49 | `commentWords.ts` (`samePath`) | the last label compared, no length check (F11) | `docs-comments-words` (1 of 69) |
| W91-M50 | `ArtifactList.tsx` | the index's list holds no stay (F6) | `artifact-list` (1 of 39) |

## Later

- **The session drawer's cases.** Done in SC5 (wave 87): the drawer hosts the same `DocsHead`, and SC5.2 added its browser
  case (at a desk width the drawer's head draws Page details and its Comment); SC5.3 added Back in the drawer. The census and
  tap rows did not change.
- **`x6-f1-fu-draft-across-commit-move`.** Done in wave 91 (D-9281): the text comes back on a new commit only where its section's
  own bytes are unchanged and the headings above it are the same, and the unknown-outcome record always comes back, as a warning,
  with no old id sent again.
- **`x6-f1-fu-desk-page-details-empty-panel`.** Done in wave 91 (D-9262's item 6 amendment): the open panel says why it holds no
  Print and no Comment while the document is not here.
- **`x6-f1-fu-desk-last-stage-name-room`.** Done in wave 91 (D-9282): under a coarse pointer a fifth stage moves View on GitHub
  into Page details, and the coarse seam is below 900 again.
- **`x6-f1-fu-desk-github-focus-carry`.** Done in wave 91's fix round 1 (D-9282, review 4775 F5): View on GitHub rides Open in
  browser's carry. Left open: a focused row link moved while Page details is closed loses the focus, since no link is drawn then.
- **`x6-f1-fu-desk-listing-coarse-stage`.** (Wave 91, D-9282's second residual.) A listing page under a coarse pointer tries the
  fifth stage and draws it as the fourth, having no Page details panel.
- **`x6-f1-fu-desk-github-coarse-probe`.** (Wave 91 fix round 1, D-9282's F6 residual.) Under a coarse pointer a change made only
  of GitHub's own row nodes (the link to its refusal, or back, and the may-differ note appearing or leaving) starts no probe, so
  the stage stands until the next watched change.
- The spec's Later list.

## Deviations found

The design wave defined none. Each build wave defines the numbers issued for it.

- **D-9219** (SC1) — the line check in place of a server parse. The server checks a section with one shared function,
  `shared/docHeadingLines.ts#headingAtLines` (in `shared/docComments.ts` until SC4 moved it, D-9238), over the source lines, not with a Markdown parser of its own, so the composer and
  the server cannot disagree. Residual: a heading-shaped line inside a code fence or an HTML block passes when a client
  names its lines. The Setext arm checks only that the body lines are non-blank, that the first of them does not start
  with a quote marker or a list marker (SC2, after SC1's last review: as the ATX arm, it refuses a heading inside a quote or
  a list item) and is led by at most three spaces and no tab (SC2's review: the ATX arm's indent rule, so a heading on a
  list item's continuation line at four or more spaces is refused in both shapes), and that a valid underline follows them,
  not whether the renderer makes those lines a heading, so an ATX line, an underline or a table row over an underline
  passes too, and a range may start inside a paragraph. The harm in every case is a
  wrong label on that client's own comment, through `stripLine` and bounded to 200 characters; the route and the owner
  are not affected. `server/test/doc-comments-heading.test.ts` pins each shape with the label it returns, so a later
  tightening shows as a changed test.
- **D-9220** (SC1) — a minted run branch as ownership evidence. The run tie counts only an open run whose branch the
  server's dispatch minted (`runs.inPlace IS NOT 1`); a run bound in place, whose branch a coordinator named, takes no
  part, and the run tie is skipped on the project's default branch, read from the server's own Docs index. Residuals (spec
  §9 fact 5): a coordinator's spec pin, and a resumed dispatch that writes another programme's idle child's branch.
- **D-9225** (SC2) — the comment record as a store legitimately different from the existing owners. `doc_comments` (one
  `coord.db` migration) is a new table beside the five owners the spec's §13 weighed: mail bodies may not hold the words
  (K5), ledger items run the opposite direction, the Overlord's relayed requests and private store are typed for its own
  moves, and R4's share notes are a capability file store (K9). Its one writer is `server/src/coord/docCommentsStore.ts`,
  pinned by `server/test/single-definition/doc-comments.test.ts`, which also holds that no other shipped file names the
  table; every transaction over it is a store method. The spec's `pin` column is stored as its four parts (`section`,
  `path`, `pinCommit`, `pinRef`) so the console's list filters by place in SQL.
- **D-9226** (SC2) — the record-only `doc-comment:` notice. A new comment queues one system mail from `operator` (kind
  `status`, subject `doc-comment:<id>`, no run) through `insertSystemMailTx` in the accepting transaction, whose body names
  the id, the programme and the read verb only. `shared/docComments.ts#isDocCommentMail` joins `watch.ts#pushNewMail`'s
  record-only list, so it is recorded on the feed and never pushed: the operator is not pushed about their own comment.
  Until SC3 adds `ccrc-api comments read`, the verb it names does not exist yet and the comment stays Queued.
- **D-9227** (SC2) — the erase as a new `LANE_SCHEDULE` row. No sweep on `main` erases rows like these, so
  `docCommentsErase` is a row of its own (hourly, monotonic throttle, one pass at a time), run by
  `FleetWatcher.sweepDocCommentsErase` never awaited, as the sequence retention lane is; the lane reaches the store's one
  erase through a port it declares. A restore that brings erased words back is erased again on the next pass.
- **D-9234** (SC3) — a read door that records Read. `POST /api/doc-comments/:id/read` is a read that writes: on its first
  call it stamps `readAt` and `readBy` (`docCommentsStore.ts#markReadInTx`, only while unset), because Read must mean the
  leading coordinator received the words, so a coordinator's read is a `POST`, not a `GET`, and a repeated read changes
  nothing. Ownership (`claimsProgramme`) is asked between the comment's read and the stamp with no await between them; a
  comment that is missing, of another programme, or of one the caller no longer leads is `comment-not-yours` and nothing is
  stamped. The answer door stamps Read too when it is unset. Residuals (review 4591 F8), no behaviour change:
  - Read is committed before the read door's answer is sent, so a lost answer leaves a comment Read that the coordinator
    has not seen; a second read returns the same words, and Notify then answers `not-queued`.
  - An erased comment that was never answered (its programme ended, the retention passed and the erase ran, then the
    programme was reopened) is stamped Read by a read and takes an answer, with the operator's notice, though its words are
    gone. The spec defines the erased case for an answered comment only; the coordinator carries this as a follow-up.
  - The answer's operator notice is raised after the answer's transaction commits, not inside it, as spec §7 orders it, so
    it is at most once: a crash between the two stores the answer and pushes nothing, and the replay raises none.
  - After a hand-over, a comment the old coordinator Read cannot be sent to the heir again (Notify answers `not-queued`);
    the heir's `comments list` is the cover, and shows it.
- **D-9235** (SC3) — the second envelope renderer, with document text below its separator.
  `server/src/coord/envelope.ts#renderDocCommentEnvelope` stands beside `renderEnvelope` (mail) as the read door's own
  renderer. A mail envelope carries sender-written lines above its separator too (`renderEnvelope` writes the `subject:` line
  and one line per artifact there), so the difference is not who wrote the head. It is what the envelope is: its own info
  string (`ccrc-doc-comment`), so no mail parser takes it for a mail; a head of a comment's server facts only (id,
  programme, project, commit, the repository path only for a section and a path the document grammar admits (a line end, a
  control or format character and `..` are refused) that also holds nothing but Unicode letters and numbers, `.`, `_`, `-` and
  `/` (`envelope.ts#isCommandSafeDocPath`; any other path prints `(not a document path)` there), lines, sign-in
  hash, state, times) with no sender, subject, artifacts or `ack:` lines, none of which a comment has; and a body that
  opens with a server data note,
  then the text people wrote: the document's path, ref and heading (its authors') and the comment (a reader's). Extending
  `renderEnvelope` would put a second grammar inside the mail path. The fence is `fenceFor` over the whole envelope, its
  third user after `renderEnvelope` and `renderInboxEntry`, shared and not copied, so no backtick run in any text closes it.
  `server/test/doc-comments-envelope.test.ts` proves it by attack.
- **D-9237** (SC4) — the new control against the census and the tap budgets. Comment is drawn in Page details only, before
  the artifact list, in the compact row's panel and the one bar's alike (`DocsHead.tsx#PhoneHead`, through
  `docs/comments/DocComments.tsx#DocCommentsMount`), so the head's action row, its four tests (`docs-desk-head`,
  `docs-compact-head`, `docs-one-bar`, `docs-screen`) and `pwa/browser/docsHeadBudgets.ts` do not move: they ran unchanged and
  green. Two census entries are new and no existing one changed: Comment, a `<button>` on `.docs-action` as Print is, and the
  comment's text box, `.docs-comment-text`, whose own rule in `docs.css` is three floors tall. The section select is the
  system's `<Select>`, which the census does not list. `tap-targets.test.tsx` checks both halves (the rules carry the floor; a
  rendered panel draws Comment there and never in the row). The limit this leaves: the desk head has no Page details, so a
  reader opened at 600 px or wider has no Comment, while a phone-born reader widened keeps its one bar and its panel. Repaid in
  SC5 (D-9262): the desk row has Page details, with Comment in it.
- **D-9238** (SC4) — the lazy headings job. The composer's headings come from the reader's own worker chunk, as a third
  optional flag on the render job (`headings: true`, beside `blocks` and `print`), not a job kind of its own and not a parse on
  the main thread. It runs on the composer's first open of a mount, and again on a later open after a failure, never with the
  page's render, so an ordinary render posts, renders and parses exactly as before (a counter pins no html parse). It renders
  under the page's own caps with highlighting off, so its ids are the page's (a case compares them with the page's and print's
  renders). `renderTree.ts#renderedHeadings` keeps a heading only where the shared line check accepts its lines; to ask that
  check of many headings, `shared/docHeadingLines.ts#headingAtSourceLines` takes text already split, and `headingAtLines` is
  that call after one split, the same answers. The worker may reach only small shared files that import (almost) nothing
  (`pwa/test/markdown-purity.test.ts`), so the line check moved, unchanged, out of `shared/docComments.ts` into
  `shared/docHeadingLines.ts`, which imports only `shared/unprintable.ts`; `docComments.ts` re-exports it, so every other
  caller is unchanged.
- **D-9249** (SC4, fix round 1, review 4647 F3b) — Back does not close the composer first. The composer is a sheet over the
  page or over the session drawer, and it takes no history entry of its own. A Back that leaves the page or closes the drawer
  takes the composer with it; a Back over one of the reader's own places on the page (a jump, a figure overlay, reader mode)
  moved only the place and left the composer open (review 4659 F3, wave 91). A composer taken that way loses the text the server
  never refused (a refused send's text is kept in the tab,
  and comes back when the composer opens again on that section). A stated limit, not built in SC4. Escape and the sheet's own
  close still close the composer alone, leaving the drawer and Page details open (`pwa/browser/docs-comments.browser.test.ts`).
  Repaid in SC5 (wave 87): Back closes the composer first (D-9263), and the text is kept while it is typed (D-9264).
- **D-9262** (SC5.2) — the desk row's Page details and the four standing rules it moves. Page details has one owner in
  `DocsHead.tsx` (`usePageDetails`, `PageDetailsButton`, `PageDetailsPanel`), mounted by the phone head and the desk head alike.
  On a leaf (`docsHeadWords.ts#isLeafPage`, the rule `headLayoutFor` already used) the desk row's actions end in its button at
  every stage: an icon, never folded, 24 px wide under a mouse and a whole tap under a coarse pointer, named "Page details",
  with no freshness dot (the truth line beside it says that). Its panel (`DeskPageDetails`) follows the row, before the truth
  line, so at the last stage the keyboard meets Page details, the open panel's controls, then Open in browser; it holds Print
  and the Layout row (the same controls under the same drawn rules; the desk ROW still has neither), Comment with its list, and
  the artifact list. A closed panel mounts only the comment root, which asks nothing until the panel opens (fix round 2): Print,
  the Layout row and the artifact list mount when it opens, so no pin, Tab or request meets them in a closed panel, and a page
  load makes the three requests it made before. The standing pins moved in the same commit: the desk control list has ten names,
  Page details last; the no-Page-details pins now pin the entry; and on a Docs tab at 1280 the action words fold one stage
  earlier, because Chrome measured no room for them beside the icon (the whole name and every crumb still shown, one line). On a
  Docs tab at 900 with seven directories the row now reaches its folded stage (the middle crumbs behind `…`) once the reader is
  ready, for the same reason (fix round 2). No number in
  `pwa/browser/docsHeadBudgets.ts` moved, and the control census needed no new key (the one button keeps one source site).
  Amended in wave 91 (the coordinator's rulings on items 5 and 6), the closed-panel rule kept whole:
  - Item 5, where a revoke lives while the list is unmounted: the artifact store (`useArtifacts.ts`, its `revoking` state) runs
    every Revoke and Revoke all and holds, by the list's page key (`artifactPageKey`, or one fixed key for the unscoped list on
    the Docs index), the revoke under way and the sentence a failed one left; the list only shows them and has no record of its
    own. A revoke started in the desk panel goes on after the panel closes: its end (the row forgotten, the list read again) and
    its failure's sentence belong to the store, so the list mounted again finds it still under way, with Revoke and Revoke all
    off and no second request possible, or finds the sentence; one that succeeded while closed has already read the list, so the
    row is gone. One page's revoke shows nothing on another page's list, so leaving the document leaves no sentence for the
    next. A closed panel still mounts no list and starts no request of its own; the screen's request-count pins are unchanged.
    Amended in fix round 1 (review 4775's advisory): a failed revoke's sentence lasts the person's stay on the page. The head
    holds the page's stay (`useArtifacts.ts#useArtifactPageStay`, keyed by `artifactPageKey`); when the last holder leaves, the
    store forgets that page's sentence and keeps any revoke under way, and a revoke that fails after the person left stores no
    sentence, so coming back to the page shows none. Amended in fix round 2 (review 4798 F6, the coordinator's ruling): the Docs
    index's unscoped list is mounted for the whole stay on the index, so it holds that stay itself (`ArtifactList`, keyed by
    `ARTIFACT_INDEX_KEY`); leaving the index forgets its sentence the same way. Before, that sentence lasted until a later revoke
    or a reload. Pinned in `artifact-list.test.tsx`; the case of a list unmounted while the person stays now uses a page's list.
  - Item 6, why an open panel holds no Print and no Comment: while the leaf's file is not here, the open panel says one sentence
    (`docsHeadWords.ts#deskDetailsNoteFor` decides it from the file slot, `DESK_DETAILS_TEXT` holds the words): still opening
    ("Still opening. Print and Comment appear when the document is here."), did not open ("This document did not open, so there
    is nothing to print or comment on.") or too large ("This document is too large to show here, so Print and Comment are not
    offered."). The entry stays; the sentence is drawn only while the panel is open and leaves when the document arrives, with no
    focus move. The words live in the head's policy module while another wave holds `docsText.ts`; no width trims them.
    Amended in fix round 1 (review 4775 F1, the coordinator's ruling): a Markdown file over the cap is shown by parts and
    publishes a print source, so Print can be drawn there. The decider takes whether a print control is drawn
    (`deskDetailsNoteFor(slot, printDrawn)`): too large with Print says "This document is too large to show whole here, so
    Comment is not offered."; too large without Print keeps the sentence above. A draft read by range (`stat-pinned`) gets the
    same pair. The other two sentences stand. Pinned in `docs-desk-head.test.tsx`: the decider's four answers for the two slots,
    and the open panel drawing the Print-naming sentence with the real print control under it, the control provided to the head
    by the case itself. (Its reason, that the screen publishes a print control only through the reader's blocks job, was wrong:
    the plain view's parts publish one too, `MarkdownParts`; fix round 2 pins that path, below.)
    Amended in fix round 2 (review 4798 F1 and F4, the coordinator's ruling): no sentence says a document is still opening or too
    large while the page shows it whole. The decider reads the leaf's content class and its listed size beside the slot
    (`deskDetailsNoteFor(file, cls, printDrawn)`). The panel is drawn only over a listing that is here, so a settled slot with no
    read (an image, a file with no preview within its cap, a link or a nested repository entry) owes no sentence: none. The
    too-large pair is said only where the bytes are over the class cap and the page does not draw them whole; a PDF up to the
    inline ceiling (`pdfVerdict`) is drawn whole, and a draft pinned by its stat within its cap is shown whole (Markdown, text) or
    is a settled page that is not Markdown: none. The pair by whether Print is drawn stays as ruled, and it changes when Print
    arrives on a large Markdown file (the sentence names Print until the parts publish their print source). Pinned on the real
    screen in `docs-desk-head.test.tsx`: an image with its image drawn, a file with no preview, a PDF over the file cap and under
    the inline ceiling (its range read held pending, so the case pins the decider's PDF arm on the real screen and not a PDF
    drawn whole; amended 2026-12-08, review 4822 F10), and a Markdown file over the cap whose parts publish the Print the sentence sits over; and the decider's answers for
    each arm. Residual: a Markdown file over the cap whose bytes are not UTF-8 is drawn whole as plain text, and still says it is
    too large to show whole.
- **D-9266** (SC5.2, the coordinator's ruling for this wave) — what the desk entry costs at the row's last stage. Ruling 1 (the
  name keeps its room; a stage boundary moves instead) holds at every stage but the last, where no boundary is left to move. There
  the entry's width comes off the name wherever the name is cut (the icon's own width under a mouse, a whole tap under a coarse
  pointer), and the name never goes under its floor. The row's existing last give-way step (the actions wrap only once the name is
  at its floor) therefore moves by the entry's width: in the instrument skin under a coarse pointer the wrap seam moves from below
  900 px to between 900 and 920 px. The monotonic-name sweep for that skin and pointer starts its comparison at 920, and a row pins
  what 900 now draws (the actions on a second line and the whole name), so the seam is held from both sides. The refined skin and
  the mouse rows did not move. Later: `x6-f1-fu-desk-last-stage-name-room`, done in wave 91 by D-9282, which takes the seam
  back below 900 and retires the comparison from 920 and the pin at 900.
- **D-9263** (SC5.3) — the composer's history entry and the pop rule that closes it. Each opening (a tap on Comment, never a
  render or a moved pin) writes one entry at the current address through the drawer's own writer (`router.ts#pushHereWith`),
  under `docComment` with a token minted for that opening; it carries no place, and in the drawer it keeps the drawer's token.
  `historyPlaces.ts#decidePop` takes the open composer's entry (its token, its number and the number it was opened over) and two
  rules after its first two: C1, a landing below the composer's entry closes the composer (`close-composer`), and is consumed
  when it lands on the entry the composer was opened over, while a deeper landing keeps the decision it would have had; C2, an
  entry carrying a composer token with no composer open is dead and skipped in the direction of travel, and a Forward onto one at
  the top of history steps back off it instead (a browser cannot drop a forward entry), so the tab never rests on one. The token
  reading rule is one function, `historyPlaces.ts#entryToken`, which the drawer's `drawerTokenOf` now calls. `popstate.ts` holds
  one composer host slot, as it holds the reader's, and acts only on the decider's word. Every history act of the composer is
  `router.ts#openComposerEntry`'s and `router.ts#stepOffDeadComposerEntry`'s, beside the drawer's writer, and none is made through
  the Docs host (`docs/docsHost.ts`): the entry is a browser entry on every host, the drawer's included, exactly as the drawer's
  own entry is, so no file under `pwa/src/docs/` touches the History object (`pwa/test/docs-host-boundary.test.ts`, which went
  red on the first full run with the acts written in `DocComments.tsx`, and is green). Two small decisions live there with the
  acts, not in the decider: a close steps back only off this opening's own entry, read from the entry now shown (otherwise it
  gives up the host and steps nothing), and an entry carrying a composer token no live opening holds is stepped off once at
  mount (a set of the live openings' tokens and a latch for the last entry stepped off). `decidePop` answers pops, and at those
  two moments there is no pop to answer: the first is the root's own close, the second the root's mount. A close by Escape or
  Close steps back once off the composer's own entry when it is on top, and that landing is consumed; an accepted send does not
  close the composer (it stays open with the receipt, and its Close is that close); the root going away steps
  nothing (whatever unmounts it owns that act: the drawer's close, a navigation, or a head swapped across the compact width,
  whose new root's mount steps off the dead entry once). A reload with the composer's entry on top loads with no composer, and
  the comment root's mount steps off it once; in the session drawer the root is not mounted while the drawer is closed, so the
  drawer's own step-off is the only one.
- **D-9264** (SC5.4, with SC5.1; amended in wave 91 by review 4679 M4 and by D-9281) — the draft kept while typing, one per
  version of the document. Its key is the pin alone (`commentWords.ts#draftKey`, no lines and no words); since wave 91 it names
  the project before the pin, because two project directories can be checkouts of one repository with equal pins, and D-9281
  takes the version out of it. A draft an older build kept under an older key is not read; the tab's storage drops it when the
  tab closes. Its value holds the text, the section's lines (none until one is picked),
  the last send's request id with the text and lines it carried, and the record of every send whose outcome is unknown since the
  last accepted one (SC5.1: a refusal of a later send leaves that record, so within one version of the document the
  second-comment warning cannot be lost). It is
  read once when the composer opens, before any write, and written as the text or the section changes, before each send's
  request leaves and after its answer; text emptied with no attempt and no unknown record removes the key, and an accepted send
  removes it. The write before the request (fix round 1) holds the attempt and counts the send as one of unknown outcome until
  its answer is seen, so a close (Back, Escape) or a reload while a send is out, then a reopen, reads it back: an unedited Send
  reuses its id, and an edited one shows the warning. The close is not held while a send is out. An answer that arrives after
  the composer closed writes only while the stored draft is still the draft this sheet last wrote (review 4679 M2), so it never
  overwrites newer words, and it never removes an entry from the record of unknown sends (review 4679 F1); an answer to an open
  composer saves the words as they are now, not as they were at Send. A write the tab's store refuses is not taken as written, and
  the composer says the text is not kept (review 4679 M3); that sentence leaves after the next write that succeeds (review 4775
  F10). Each record of an
  unknown send carries the request id it was sent with, and a send of exactly those words on that section reuses that id, so the
  server replays it rather than making a second comment, even after another send in between (an unknown send, an edited send
  the server refused, then the first words again); an id the server answers `key-conflict` for is spent, no record keeps it, and
  the send takes a new one; a record an older build saved, with no id, is read as before. Until wave 91 the draft and the
  record held for ONE version of the document: a new commit on the branch moved the pin, so the composer opened empty on the new
  version, with no warning. D-9281 replaces that sentence. The saved section
  wins over the page's place, and the composer says so beside the section select. A store that refuses (full or denied) keeps no
  draft and breaks no typing or sending: every read and write goes through `lib/storage.ts`, which answers a failure as nothing stored, and a case
  with every store call throwing types, sends and is accepted. A draft of the SC4 shape (per section, under another key) is not
  read, so a draft from before this wave is not brought back.
- **D-9265** (SC5.0d) — the destination's re-ask. A moved pin asks the destination again only when the destination's own query
  moved (`commentWire.ts#destinationQuery`: the project, section, path and `branchOfPin`), since the pin's commit is not part of
  it; so a pin moved only in its commit neither asks again nor reads the list again (the list's query holds no commit either).
  When a re-ask under an open composer fails (unreachable, or an answer with no destination), the composer offers **Check
  again**, which asks once more. It is the design system's `Button`, as Send and Close are, which neither the control census nor
  the tap budgets classify, so neither moved.
- **D-9282** (native Docs reader wave 91, item 7; the coordinator's ruling; amends D-9266) — a fifth stage of the desk row, under a
  coarse pointer only. `docsHeadWords.ts` names the lists (`rowStagesFor`: a fine pointer's stages stay 0 to 3, `ROW_STAGES`; a
  coarse pointer's are 0 to 4, `COARSE_ROW_STAGES`) and the stages at which Open in browser (`ROW_OPEN_MOVE_STAGE`, 3) and View
  on GitHub (`ROW_GITHUB_MOVE_STAGE`, 4) leave the row; `DocsHead.tsx#useRowStage` walks the pointer's list and keeps its last
  stage. At stage 4 View on GitHub leaves a leaf's row for the desk Page details panel, first in it, drawn while the panel is open
  by the same component and in the same words the compact panel uses (`GithubAction`, "View on GitHub", or its refusal sentence),
  so it is one tap from Page details and the next Tab after it; a closed panel still holds only the comment root. Its row nodes
  are marked as a stage's own move, so the probe does not start again on them (without that, the page loops: measured). With
  item 6, a failed leaf's panel at stage 4 holds the link and the sentence. Measured in Chrome (a draft, a coarse pointer, 800
  high): in the instrument skin 900 now draws one line with the name at 104.9 px (before: two lines and the whole name, 265.2),
  and 920 at 124.9 (before: 64.9); in the refined skin 900 draws 124.9 (before: 64.9). So the seam is below 900 again: the
  coarse sweep compares from 900 in both skins, and D-9266's comparison from 920 and its pin at 900 are gone. GitHub is out of the
  row from 900 to 1120 px (instrument) and to 1100 (refined) and back at 1140 and 1120; a mouse keeps it in the row at every width
  measured (600, 768, 900 to 1480). Stage 4 is reached at touch widths below 900 too, so three standing cases were brought to what
  Chrome draws: at 600 the action words give way first (two words, GitHub in the open panel), the full head at 600 (GitHub not in
  the row), and GitHub's refusal sweep (under a coarse pointer the refusal moves into the panel with the link, and only there).
  No number in `pwa/browser/docsHeadBudgets.ts` moved, and the control census and the tap budgets are unchanged (13 and 112).
  Residual: a GitHub link holding the keyboard's focus when the row moves it to stage 4 loses the focus (Open in browser's move
  carries it; this one does not); a listing page under a coarse pointer tries stage 4 and draws it as stage 3, having no panel.
  Amended in fix round 1 (review 4775):
  - F5: View on GitHub now rides Open in browser's carry. `DocsHead.tsx#HeadRowAndLine` holds a second `useFocusCarried` ref for
    it, passed to the row's link and to the open panel's, so a focused link moved by a stage change keeps the keyboard's place in
    the same commit. Pinned in `docs-desk-head.test.tsx` (the panel's link focused at stage 4: a probe that ends at stage 4 again
    leaves the focus on the panel's link, and the stage moving back takes it to the row's link). The residual narrows to one case:
    a focused row link moved at stage 4 while the panel is CLOSED loses the focus, because no GitHub link is drawn anywhere then.
  - F6: the row's GitHub nodes carry the stage's own-move mark only under a coarse pointer, where stage 4 exists. Under a fine
    pointer a change made only of GitHub's own nodes (the link to its refusal, or back) starts the probe, as on `main`. Pinned in
    `docs-desk-head.test.tsx` (a fine pointer probes on that change; a coarse pointer, the control, does not). Residual (words
    corrected in fix round 2, review 4798 F5): under a coarse pointer a change made only of GitHub's own row nodes (the link to its
    refusal, or back, and the may-differ note, "GitHub's copy may differ from this view", appearing or leaving) starts no probe, so
    the stage measured before it stands until the next change the probe watches (a resize, a font load, or another change of the
    row outside the crumbs, such as an action's words or a navigation; a change inside the crumbs is not watched).
  - Amended in fix round 2 (review 4798 F9): the mark takes the policy's own answer. `docsHeadWords.ts#githubLeavesRowFor` (whether
    the pointer's stage list holds `ROW_GITHUB_MOVE_STAGE`) is what both the row's own-move mark and the panel's link read, so no
    second place decides which pointer's row has the fifth stage.
  - F7: at stage 4 on a tree GitHub refuses, the refusal reads in the open panel and nowhere in the row (`docs-desk-head.test.tsx`).
  - Page details names Print in its too-large sentence only where no print control is drawn: see D-9262's item 6 amendment.
  - Chrome (`docs-compact-head.browser.test.ts`): the coarse sweep asserts that 900 draws the actions on one line with the name at
    or above its floor, and that GitHub is out of the row exactly from 900 to 1120 (instrument) or 1100 (refined) and in it above;
    the mouse case at 900 shows the panel open before it counts.
  - Amended 2026-12-08 (native Docs reader wave 116; D-9499): the own-move mark of the bullets above is gone, and both residuals
    are closed. The probe takes its own renders' records back, so under either pointer a change made only of GitHub's nodes
    starts a probe; View on GitHub's place in the open panel follows the stage the probe settles at; and a link holding the
    focus is handed on once, when the probe settles, to the Page details button where no link is drawn.
- **D-9281** (native Docs reader wave 91, item 8; the coordinator's ruling; amends D-9264) — the draft across a commit move. The
  key is the project and the document's place, the pin less its version (`commentWords.ts#draftKey`: a committed pin's served ref,
  section and path; a draft pin's branch, section and path), so a new commit on the branch reads the same key. The value records
  the version the draft was typed on (`draftVersion`, the pin's whole list key) and a digest of the chosen section's own source
  text (`sectionDigest`: from its heading's line to the line before the next heading of the same or a higher level, or the end of
  the file, its subsections inside it; FNV-1a over the UTF-16 code units, with the length, written in the pure module, no new
  dependency). On the same version the draft comes back whole, as before. On another version the composer opens with the box
  empty and off and Send off, writes nothing, and waits for the headings job over the source it opened on, so it never shows
  text against sections it has not checked; then `draftAcrossVersions` decides, in the pure module:
  - "The same bytes" covers the chosen section's own source text and nothing else. A change elsewhere in the file, outside that
    section, keeps the text and the section. A change inside the section (its heading line, its body or a subsection) opens the box
    empty. A level-1 section holds every level-2 one after it, so on one a change anywhere below it opens empty.
  - Shifted lines: a section with the same own bytes is chosen wherever it now starts, the one at the old lines first, else the
    nearest to them; the select names the new lines and a send carries them.
  - Amended in fix round 1 (review 4775 F2, the coordinator's ruling): a section is the one chosen before only when its own source
    AND its heading path (`commentWords.ts#headingPath`, the labels of the headings above it, outermost first; its own label is
    not in it, since its own heading line is in its source) both match, the path compared whole. The match at the old lines
    wins; else exactly one match elsewhere takes the text. No match opens empty. More than one match left (none at the old lines)
    brings the text back on the nearest, with a true note in place of the "chosen then" one: "Kept from before: more than one
    section of this version reads the same as the one chosen then. Check that this is the section you mean."
    (`COMMENT_TEXT.draftTwin`). The value records the path (`path`, the labels or null); a stored value with no path, or a path
    that is not a list of words, is the older shape and is not read. A rename of a heading above a section (a retitled level-1
    heading, a typo fixed in a parent) changes its path, so it opens the drafts below it empty. Pinned in
    `docs-comments-words.test.ts`: sequence A (a template block under two parts, Part A's edited: Part B's, with the same bytes,
    is another section, so the text opens empty), sequence B (the chosen block unchanged but now farther from the old lines than
    an equal block under the other part: the path still picks the chosen one), and the tie (two equal sections under one parent,
    neither at the old lines: the nearest, marked); fix round 2 adds a section moved unchanged under another parent (empty) and
    two paths that differ only in an outer heading (other sections).
  - Amended in fix round 2 (review 4798 F2, F3 and F10, the coordinator's rulings): the several-match mark is set whenever more
    than one section matches, the match at the old lines included (F3 (b)), and it is kept with the stored draft (`twin`) until
    the person picks a section; a pick clears it, and a reopen on the same version reads it back, so the note still asks them to
    check and never says "chosen then". Which note stands (the check note, "chosen then", or none) is one pure choice,
    `commentWords.ts#draftNoteFor`, and the composer only draws it. A stored value with no mark is the older shape and is not
    read. Pinned in `docs-comments-sheet.test.tsx` (the tie, then a close and a reopen with the select untouched, then a pick
    and a pick back) and in the words file (`draftNoteFor`'s answers; the old lines winning while another section reads the
    same). Residual (F3 (a)): when the chosen section is edited while an identical one stands, the identical one is then the only
    match, so the text moves to it unmarked, and the note says "chosen then" only when that section is not the page's own place
    (amended 2026-12-08, review 4822 F9). The README's sentence on a new commit gains one
    clause (review 4798 F8): the text comes back only where the section's own source is unchanged and the headings above it are
    the same.
  - No section chosen, no digest recorded (the headings were not known when it was written), or headings that fail on this
    version: the text does not come back.
  - Amended in fix round 1 (review 4775 F3): a failed headings job decides nothing. The stored draft is not read, removed or
    overwritten until a job succeeds. Meanwhile the person sees the composer's "The sections could not be listed." with the box
    off and empty and Send off, so no text can be typed there and nothing is written; the next opening runs the job again, and
    once it succeeds the rules above decide, so the stored text comes back where they allow it. Pinned in
    `docs-comments-sheet.test.tsx`: the store is unchanged after the failure, and the text and its warning come back on a later
    opening whose job succeeds.
  - Amended in fix round 1 (review 4775 F4): a section's lines are counted by `sourceLines` (`shared/docHeadingLines`), the
    same counter the headings job uses, so a lone CR and a CRLF end a line there as they do for the headings. Pinned by a
    lone-CR case and a CRLF case in `docs-comments-words.test.ts`.
  - The last attempt never comes back: its request id was for the other version's pin, so the old id is never sent with the new
    commit. Every unknown-outcome send comes back as an earlier one, without its id: the warning ("The earlier send may have
    arrived, so this may be a second comment.") shows whatever the text and the section are, until a send is accepted, and a send
    here takes a new id. This answers the D-9264 Later item `x6-f1-fu-draft-across-commit-move`: the record survives the move.
  - The box decided empty with nothing else standing removes the key; a draft written on the new version is that version's, and
    going back to the old version applies the same rule the other way.
  - Amended 2026-12-08 (native Docs reader wave 116, review 4822 F5, F6, F11, F13): the pick is the nearest match, and a match
    at the old lines is the nearest, so it still wins with no arm of its own (the `atOld` arm W91-M26 names is gone; words and
    sheet answer 166 cases before and after). A draft that comes back marked (`twin`) stays marked across a later commit while
    its text stands on a guessed section, even when one match is left, until the person picks a section; F3 (a)'s residual
    above still holds for a draft that was never marked. Once a send is accepted neither note stands (`draftNoteFor` takes
    `sent`). The heading path's length check has a case of its own (a stored path one heading longer than the new one, which is
    its prefix): with only that check removed, 1 of 73 is red. Red first: the accepted send 2 of 165 (words and sheet), the
    later commit's mark 1 of 72. Review 5530 F1: the note the kept mark draws is now true of both states it is kept in (two
    sections still reading the same, and a later commit that left one): "Kept from before: this section was a guess, because
    more than one section read the same as the one chosen then. Check that this is the section you mean."
    (`COMMENT_TEXT.draftTwin`; the quote in the fix round 1 bullet above is the older wording). A sheet case of three commits,
    the third leaving one match, reads it; red first 2 of 168 (that case and the words pin).
  Pinned in `docs-comments-words.test.ts` ("a draft across versions of the document") and `docs-comments-sheet.test.tsx` (case
  (c), nine cases through `DocComments` since fix round 1). A draft under the older key, the one that named the commit, is not read. Documents
  the amendment touches: D-9264 above, SC5.4's interface lines, and two sentences of the README's section-comments paragraph
  (what a new commit keeps, and the warning across it), changed with the consent of the run that held the README.
- **D-9498** (native Docs reader wave 116, `x6-f1-fu-desk-note-positive-evidence`; review 4822 F1, F2, F3, F4 and F8; amends
  D-9262's item 6) — the desk Page details sentence is chosen from positive evidence only, and is silent where nothing is
  proved. `docsHeadWords.ts#deskDetailsNoteFor` takes a fourth input, `commentable`: Markdown in a section that takes comments
  (`docSectionTakesComments`, asked of the page's own section, since a slot not yet read carries no pin). Comment is named only
  then, so a page in a section that takes no comments (the ledger's) and a class that never takes Comment are never told about
  it. A settled slot (`ok`, `none`) and a changed listing (`changing`, where the page itself offers Retry) say nothing;
  `loading` says "Still opening. Print and Comment appear when the document is here." only where commentable. Over the size
  limit covers a `too-large` or `stat-pinned` slot, and also a `failed` slot whose body is the file route's too-large answer
  (`rangeOfTooLarge`), which a version page reads by range and draws with Print (F1, which said "did not open" there); the
  whole test (the class cap, a PDF up to the inline ceiling) is unchanged. The size words claim nothing about how the page is
  shown, so a Markdown file over the cap whose bytes are not UTF-8, drawn whole as plain text, is no longer told it is not
  shown whole (F2): commentable, "This document is over the size limit here, so Comment is not offered." with Print, and "...
  so Print and Comment are not offered." without; not commentable, nothing with Print and "... so Print is not offered."
  without. Any other failure says "This document did not open, so there is nothing to print or comment on.", or "... nothing
  to print." where not commentable. Pinned in `docs-desk-head.test.tsx`: the decider's arms, a loop that no arm said where not
  commentable names Comment, and three cases on the real screen (a version page over the cap, a ledger page, a text file over
  the cap without Print). Red first: 12 of 94 (eleven new cases and the load-sensitive sub-pixel case, below); green 95.
  Mutations: the version page's arm dropped, 2 red; `commentable` always true, 2 red (the ledger page and the text file).
  Review 5530 F5: `commentable` also asks the offer's own path test (`commentWords.ts#commentPathOffered`, a lowercase `.md`,
  the one copy `commentOffer` asks too), so a loading `x.markdown` or `X.MD` is not told Comment will appear and `x.md` is (red
  first 2 of 98, beside the load-sensitive sub-pixel case). Known limit: the offer's size, view and encoding tests cannot be known while the file loads, so a loading
  Markdown file that fails one of them is still told Comment will appear; the sentence goes when the file opens.
  Amended 2026-12-09 (native Docs reader wave 125, review 5549 F3, D-9514): the size is known while the file loads, from the tree
  listing, so the limit above is now the view and the encoding only. A loading Markdown file whose listed size is over the offer's
  size gate is told nothing; where the listing holds no size, the sentence stands.
- **D-9499** (native Docs reader wave 116, `x6-f1-fu-desk-github-focus-carry`, `x6-f1-fu-desk-github-coarse-probe`,
  `x6-f1-fu-desk-listing-coarse-stage`, `x6-fu-head-probe-hook-shared`; review 4798 F5, review 4866 F8; amends D-9282 and the
  drawer plan's D-9288) — one width probe for the head, and View on GitHub's fifth stage without a mark.
  - One hook (`DocsHead.tsx#useWidthProbe`) runs both of the head's width probes, the desk row's stages and the drawer's phone
    give-way: the subpixel width compare, the late-font watch and a mutation watch each caller names (`ROW_WATCH`: the row
    and its text, less the crumbs; `GIVE_WAY_WATCH`: the row's own children; review 5530 F6 dropped its filter of the
    give-way's own icons, whose moves the take-back below already accounts for, and an icon replaced outside a probe now starts
    one probe and settles, red first 1 of 41). Moved after cases
    pinning both watches were green on the old code (desk head 77 to 80 cases, drawer head 36 to 40), with no behaviour change.
  - After every probe the hook takes the observer's queued records back: the probe measured the row as it stands after its own
    renders, so they are accounted for. The stages' own moves then need no mark, and the `data-stage-move` mark is gone, so under
    a coarse pointer a change made only of GitHub's nodes (the link to its refusal, the may-differ note) starts a probe as it
    does under a fine one. Red first 2 of 81; with the take-back removed, the two no-loop cases go red (62 reads of the crumbs'
    box against a limit of 8).
  - The row's own GitHub link follows the trial stage; the panel's link follows the stage the probe settles at
    (`useRowStage`'s `settled`). The carry (`useGithubCarried`) keeps a focus a probe's trials took until the probe settles,
    then gives it once to the link where it now stands, or, with the panel closed, to the Page details button. Focus moves per
    probe, before and after: a probe settling at 4 again with the panel's link focused, 2 and 0 (the same node); the row's
    link moved into the closed panel, 0 (the focus fell to the page) and 1 (the button); into the open panel and back, 1 and 1.
    No session can run a screen reader: these are `focusin` events counted in jsdom. Red first 2 of 85; mutations, the panel
    following the trial stage, 1 red, and the button fallback dropped, 1 red.
  - Measured and kept: under a coarse pointer a listing tries stage 4 and draws it as stage 3, one more commit and one more
    read of the crumbs' box per probe (4 and 4 against a mouse's 3 and 3), with no change to the page (5 mutations of the row
    either way). The take-back did not remove it, and it costs nothing a person sees.
  - Unchanged and not this wave's: the case "a row that changes width by less than a pixel is probed again" and other cases
    that wait for the whole Docs screen fail under load with "Unable to find role button Export" or a 5 s timeout, on `main`'s
    code as often as here (measured side by side at a load of about 30: 4 of 4 on both).
