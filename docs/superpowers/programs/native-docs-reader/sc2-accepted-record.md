# Section comments SC2: the accepted record (native Docs reader wave 81)

The task note of wave SC2 of `docs/superpowers/plans/2026-11-30-docs-section-comments.md` (spec beside it). It records
what was measured: each check's command, the tree it ran on and its counts, red first, then green, then each mutation
row alone and restored. Every test ran through `ccrc test`, one file at a time, in the foreground; "test box" or "local"
is where the wrapper ran it.

## 1. Task 0: what SC1's last review carried

Base: `main` at `837dc1fe7f` (SC1 merged).

### F4: the Setext arm refuses a quote or list marker on its first line (a behaviour change, red first)

- Red, at `3f0c862f54` (the test commit alone, the line check unchanged):
  `./node_modules/.bin/vitest run test/doc-comments-heading.test.ts` from `server`: **10 failed, 22 passed (32)**. The ten
  are the new group's shapes: a list item over a rule, a quote over a rule, `- Title` over an indented `---` (the heading the
  reader renders inside a list item), `1. Title` over `   ===`, a star item, a plus item, `12) item`, an empty list item,
  `>quote` with no space, and a marker after three spaces.
- Green, at `6da5e4efb0` (the fix: `startsWithContainerMarker` on the body's first line in `shared/docComments.ts`):
  **32 passed (32)**, test box.
- The residual group keeps an ATX line, indented code, an underline and a table row over an underline, and the range that
  starts inside a paragraph; the cases that stay accepted on purpose are pinned beside the refusals (a marker on a later
  body line, `-dash`, `+1 vote`, `1.5 points`, and a marker at four spaces, which is indented text).
- Words: the spec's §4 Setext row and its two table rows (the marker row, the continuation row in F5's ruled words), D-9219
  in the plan, and the shared file's header (F6), which now names both residuals.

### F5: four or more spaces (words)

The spec row reads "Four or more spaces are refused, even where the renderer makes a heading inside a list item; the
composer does not offer it." The heading test pins four and five spaces as refusals. SC4's rule is unchanged: the composer
offers a heading exactly when the shared check accepts its lines.

### F1, F2, F3: tests, each with a break recorded

| Finding | Case | Break (alone, restored by Edit after) | Result under the break |
|---|---|---|---|
| F1 | `docs-read-index`: a read asked while a projects request holds the index read open joins that flight (one ccd call) | `readIndex` books the lane directly instead of `joinIndex` | 1 of 8 red: two `docs-index` calls |
| F2 | `docs-read-index`: a lane that answers `busy` answers a failure, with no ccd | the check reads `kind === 'abandoned'` only | 1 of 8 red: `TypeError` reading `ok` of undefined |
| F3 | `doc-comments-destination`: over the real `buildServer` (armed sign-in, a real coord.db, the docs caps), the door reads the Docs index through ccd and answers `document-unowned` | `docsIndex: async () => ({ ok: false })` in `server.ts` | 1 of 21 red (503 `owner-unmeasured`) |
| F3 | the same | the composition passes an already-aborted signal | 1 of 21 red |

Green with every break restored: `docs-read-index` **8 passed (8)**, `doc-comments-destination` **21 passed (21)**, test box.
The real-server rig is `server/test/docCommentsServerRig.ts`, which the SC2 doors' composition cases share.

## 2. The slot and the held files

- **Migration slot.** `main` ends at 147 (Flows wave 2). The Linear rollout's branch (#3952) carries 148 and is nearer to
  landing, so the order agreed with its worker is: that entry 148, this one 149. On this branch the entry is 148 by position
  (`MIGRATIONS.length`), and its header says it becomes 149 if that one lands first; whoever lands second re-derives the
  three guards' pins (then 149, the slot arithmetic minus 24, the rewind through 149).
- **Peer packets**, each the exact unified diff against a named `main`, additive only, the holder's lines winning, each
  applied after a yes and compared byte for byte with the packet:
  - the schema and the three migration guards (`coord-db`, `limit-samples-store`, `run-close-switch`), against
    `837dc1fe7f`: yes from the Linear rollout's worker;
  - the gate and census tests and the gate's docstring, against `837dc1fe7f`: yes from the Flows landing's worker, whose
    branch adds one more route (372, 369 HTTP, 244 gated): whoever lands second re-derives every count from the tree;
  - the repository instructions (one sentence for the three reader doors), against `ab17b98e50`: yes from the Kit worker,
    whose own change to that file is in another bullet;
  - a follow-up to the census's reader-doors comment (it said a read owes the instructions no sentence), against this
    branch's copy: yes from the Flows landing's worker.

## 3. SC2's checks: red first, then green

**Red on the base tree.** The new test files, run against `main` at `837dc1fe7f` (a scratch worktree holding only those
files, removed after), each from `server` through `ccrc test --local`:

| File | Red on the base tree |
|---|---|
| `doc-comments-send-tx` | 16 of 16 (`textDigestOf` is not a function, no table) |
| `doc-comments-pinned-read` | 13 of 13 (`pinnedReadOver` is not a function) |
| `doc-comments-send` | 22 of 22 (the doors answer 404, `acceptComment` is not a function) |
| `doc-comments-push` | 2 of 2 (`docCommentSubject` is not a function) |
| `doc-comments-erase` | the file fails to load (no `docCommentsEraseLane.ts`) |
| `doc-comments-no-words` | 4 of 10 (the files the scan names do not exist; the notice body is absent) |
| `single-definition/doc-comments` | 2 of 3 (no writer and no namer; the CONTROL passes) |

**Green at the tip**, one file at a time, test box unless stated:

| File | Passed |
|---|---|
| `doc-comments-send-tx` | 16 |
| `doc-comments-pinned-read` | 13 |
| `doc-comments-send` | 22 |
| `doc-comments-push` | 2 |
| `doc-comments-erase` | 12 |
| `doc-comments-no-words` | 10 |
| `single-definition/doc-comments` | 3 |
| SC1's files: `doc-comments-heading` 32, `doc-comments-owner` 38, `doc-comments-destination` 21, `plain-note` 6, `docs-read-index` 8 | all |
| the migration and lane guards: `coord-db` 156, `limit-samples-store` 8, `run-close-switch` 21, `lane-schedule` 81, `programme-lifecycle-migration` 10 | all |
| the three guards: `mail-routes` 62, `single-definition/core-vocab` 62, the rings directory 138 (local: over the wrapper's budget) | all |
| the single-definition directory | 1779, 1 skipped (local: over budget) |
| census, gate and mask: `box-token-census` 108, `auth-gate` 465, `secret-mask` 98 (1 skipped) | all |
| `refusal-status` 28, `mail-hardening` 19, `mail-deliveries-writer` 13, `push-copy` 90, `feed-writers-pin` 61 | all |
| the Docs routes: `docs-routes` 172, `docs-folder-routes` 29, `docs-settings-routes` 39 | all |
| tree guards: `anchors` 9, `citations` 4, `topology-clean` 62, `dtbd` 1, `deviation-refs` 35, `growth-check` 63 (3 skipped) | all |
| `typecheck-tests` 12 (local); the tests' compile check (`tsc -p test/tsconfig.tests.json`, local, after installing the agent, design-system and app packages from their lockfiles) clean; the server's `tsc` clean; the app's `tsc` clean, and its `doc-comment-heading-lines` 10 | all |

No file under the app or the design system changed, so no browser run is owed.

Route counts at the tip, derived by the gate test from the tree: 373 scanned, 370 HTTP, 245 gated, 125 exempt, FLAG_AWARE
forty-eight; `LANE_SCHEDULE` 72 rows, all monotonic.

## 4. The mutation rows, each alone and restored

Each break made by an Edit on the source, the named file run, then restored by an Edit; `git diff` on the source was empty
after each restore.

| Row | Where | Break | Red |
|---|---|---|---|
| SC2-M1 | `docCommentsRoutes.ts`, the send | the account gate skipped (a passing actor in its place) | `doc-comments-send` 3 of 21 (the Figure 1 ladder, dark, the gate's ask) |
| SC2-M2 | `docCommentsStore.ts#acceptComment`, the notice's one caller | the comment's text appended to the notice body | `doc-comments-send` 1 of 22 (the accept's mail case); also `doc-comments-send-tx` 1 of 16 and `doc-comments-no-words` 2 of 10 |
| SC2-M3 | `docCommentsPolicy.ts#replayVerdict` | a draft request compared as sent (no derived committed pin) | `doc-comments-send` 1 of 22 (the draft-origin replay) |
| SC2-M4 | `docCommentsPolicy.ts#replayVerdict` | the key scoped to the actor | `doc-comments-send` 1 of 22 (the replay after a re-sign-in) |
| SC2-M5 | `docCommentsStore.ts#acceptComment` | the owner and binding not re-read inside the transaction | `doc-comments-send-tx` 1 of 16 (the moved binding); `doc-comments-send` 1 of 22 (the hook inside the registry reading) |
| SC2-M6 | `docs/routes.ts#pinnedReadOver` | a draft accepted without the head comparison | `doc-comments-pinned-read` 1 of 13 |
| SC2-M7 | `watch.ts#pushNewMail` | `isDocCommentMail` removed from the record-only list | `doc-comments-push` 1 of 2 |
| SC2-M8 | `docCommentsPolicy.ts#eraseDue` | an unanswered comment clocked from epoch whatever its programme | `doc-comments-erase` 5 of 12 |
| SC2-M9 | `docCommentsStore.ts#eraseDueInTx` | both digests kept at the erase | `doc-comments-erase` 3 of 12 |
| SC2-M10 | `docCommentsPolicy.ts#replayVerdict` | the text digest left out of the compare | `doc-comments-send` 1 of 22 (other text answers `key-conflict`) |
| census | `laneSchedule.ts` | a planted `UPDATE doc_comments` string in a shipped file | `single-definition/doc-comments` 2 of 3 |
| mask | `server.ts#MASKED_GET_ROUTES` | the list's entry removed | `secret-mask` 1 of 99 ("/api/doc-comments is neither masked nor exempt") |

M2 and M5 are aimed where the code lives: `docCommentNoticeBody` takes no words, so the break is at its one caller; and the
transaction is a store method (the plan's rule that no door holds the handle), so its re-read is there. The plan's two rows
say so. The M2 row's named file, `doc-comments-send`, had no case on the notice's body at the door, so one was added (the
plan's SC2.3 list names it) and measured red under the break.

## 5. No words leak: run, not argued

`doc-comments-no-words` plants a marker in a comment's text, its heading and its path, through the real `buildServer`: one
send is accepted, a second with the marker is refused `owner-changed`, a third `key-conflict`. Then the marker is searched
for in every column of every table of `coord.db`, in every file of the fixture HOME other than the database, in every
console line and in every HTTP answer. It is found in `doc_comments.text`, `doc_comments.label` and `doc_comments.path`
only. The owner there is the run tie (a branch view with an open run), so no fixture row of the test's own holds the path.
Its other half scans the comment files' log, refusal, mail and push calls for `text`, `label` or `path`, with planted
CONTROL calls that go red.

## 6. What the build decided

- **The pin is stored as its parts.** The spec's §6 `pin` column is four columns (`section`, `path`, `pinCommit`,
  `pinRef`), so the console's list filters by place in SQL. A draft-origin comment stores the committed pin derived from its
  head (`shared/docComments.ts#committedPinOf`, the one derivation the pinned read and the replay share).
- **The replay comes before any read of the document**, so a retry after the page moved still answers its first receipt;
  an erased row's key answers its receipt whatever the body. The actor is stored and never compared.
- **The preview and the send ask one decision.** The destination read and the send share the route's `decide` (default
  branch, owner, registry reading); the send asks it on the bare branch its pin names (`branchOfPin`, first called in
  production here), and the case that compares the two owner queries is in `doc-comments-send`.
- **The transaction re-reads with the same query** the slow reads asked (the default branch included), and a store it
  cannot read there throws (`unavailable`), never `owner-changed`.
- **The list carries `programmeEnded`** beside `sentTo` and the current `coordinator`, so SC4 can say "sent to A; the
  programme has ended" (spec §7) without a second read.
- **The erase lane is bound in the watcher** through the watcher port's `db` member, as the other `coord.db` lanes are;
  the lane file itself holds no handle and reaches the store through `DocCommentsEraseStore`.
- **The notice names `ccrc-api comments read`**, which SC3 adds; until then the comment stays Queued.
- **The repository instructions** gained one sentence for the three reader doors: the send writes `coord.db` with no box
  token, which that bullet exists to say.

## 7. Deviations

Three, issued to this wave and defined in the plan's Deviations section in this push: D-9225 (the record as a store
legitimately different from the existing owners), D-9226 (the record-only `doc-comment:` notice), D-9227 (the erase as a
new `LANE_SCHEDULE` row). D-9219's wording moved with F4.
