# Overlord W2r PR 1: the reader doors (C94) (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief.

**Goal:** The Overlord, and its readers through the read tool, read five things the console already reads: documents, one
item, a programme's story, the landing line and the feed. Each is an unfenced view over the existing reader, behind the
Overlord gate's identity port, with one read-ledger line and a rate ceiling.

**Architecture:** Five box-token machine lanes in one new routes file, each in the board door's form: `onRequest` checks the
box token; the handler parses the caller's pair, asks the one Overlord gate with its own row's key and returns on `refused`;
then the one read runner (`runOverlordRead`, `unfenced: true`) counts the ceiling, composes through the existing reader,
writes one ledger line and answers. The door process gets five rows marked `reader: true`, so the read tool serves them, and
the closed client gets five verbs. No second reader is written: each door calls the reader the console's route calls.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.9 (C88, C94, Tables 3.9b and 3.9d), C47's reads bullet
(§3.2), Table 3.8a's "Identity abuse" row, §14's "R24's pull requests, guards first", item 1, approved by the operator on
item 901 ("Approve as written, with the recommended research body"; design merged in #4130).

**Harness:** This piece adds no new dependence on the coding harness. It adds five server routes, five rows to the existing
door table and five client verbs, and it changes no hook, launch flag or Claude Code file.

## In short

- **Five doors, one file:** `server/src/coord/overlordReaderRoutes.ts` (L4, C5). Each copies `GET /api/overlord/board`'s
  form (`overlordBoardRoutes.ts`): token, pair, gate, read runner. The board door is the template because, like these five,
  it is a pure view that composes existing readers. The history door is the template for the one `POST`.
- **Reused readers, named:**
  - documents: the Docs reader's tree read and committed show, through a new port adapter in `docs/routes.ts` beside
    `pinnedReadOver`, the precedent for a non-HTTP consumer of the Docs reader;
  - one item: `CoordStore.itemById` and `viewOfItem` (`ledgersRoutes.ts`, already exported);
  - a programme's story: `CoordStore.programmeHistory`;
  - the landing line: the `GET /api/landing` composition, moved into one function both routes call (`readLanding`, then
    `landingReadView`, then `landingViewOf`);
  - the feed: `CoordStore.feedEvents` and `feedEventsForProgram`, then `masker.maskDeep`.
- **Gate rows:** five rows in `OVERLORD_DOORS`, each `group: 'overlord'`, `verbClass: 'view'`, `write: false`,
  `word: 'overlord-v1'`, `others: 'refuse'`, `ladderClass: 'other'`, `act: 'read'`, `unmeasuredDesignation: 'refuse'`.
  These are the board row's values. A caller that is not the Overlord is refused `not-the-overlord` by the gate before
  anything is read.
- **Ceilings (my calls, per rolling hour):** `docs` 120, `item` 240, `programme-story` 120, `landing` 120, `feed` 60.
- **No new refusal word.** Table 11.6's `read-ceiling` row gains the five door names. Every other refusal is a word that
  exists today.
- **No door acts and none is fenced.** The answer of each is masked by the one answer hook: the `GET`s join
  `MASKED_GET_ROUTES`, and the `POST` is masked by the write-answer rule.

## Measured on `main` (`b00822eedcbb4573360463e8593fba41b3d0a5b5`)

| Name | Where | What it is |
|---|---|---|
| `DOOR_TOOLS`, `readableDoorRow`, `readToolOver` | `ccd/door-process.mjs` | the door table; a row with `reader: true`, `fenced: false`, `class: 'view'` is served by the read tool. Readers read `board` and `history` today |
| `DOOR_ONLY_TOOLS` | `ccd/door-process.mjs` | doors that `starting.md`'s table does not name, each with a reason |
| `OVERLORD_DOORS`, `doorRow` | `server/src/coord/overlordDoors.ts` | the gate's door table; `board`, `history` and `sequence` are the unfenced view rows |
| `overlordGateRun`, `deps.identity.session` | `server/src/coord/overlordGateRun.ts` | the one gate; step 1 asks the identity port (`identity.session`, `identity.incarnation`) |
| `runOverlordRead`, `ReadComposed` | `server/src/coord/overlordRead.ts` | the one read runner: count, compose, record, answer; refuses to run an unfenced row unless told `unfenced` |
| `callerOf`, `overlordRow`, `TOKEN_DETAIL` | `server/src/coord/overlordInboxRoutes.ts` | the pair's shape check, the narrowed row lookup, the token details |
| `READ_DOOR_MAP`, `ReadDoor` | `shared/operatorMessages.ts` | the read ledger's door vocabulary (its comment says "W4 adds model, feed") |
| `READ_CEILINGS`, `READ_SERVED_OUTCOME` | `shared/overlordInbox.ts` | per-door ceilings over a rolling hour; only `rows` lines count |
| `read_ledger` | `server/src/operatorModel/schema.ts` | no `CHECK` on `door`, so no migration |
| `pinnedReadOver`, `pinnedShow`, `readTree` | `server/src/docs/routes.ts` | the Docs reader's server-side read for a non-HTTP consumer (document comments) |
| `GET /api/docs/:project/tree`, `/file` | `server/src/docs/routes.ts` | the console's document reads |
| `GET /api/items/:id`, `viewOfItem`, `operatorWasShown` | `server/src/coord/ledgersRoutes.ts` | the console's item read; it hides items the operator was never shown |
| `GET /api/programmes/:slug/history`, `programmeHistory` | `programmeLifecycleRoutes.ts`, `CoordStore` | the story; with the box token, only the bound coordinator may read it |
| `GET /api/landing` | `server/src/coord/routes.ts` | composes `readLanding`, `landingReadView`, `landingViewOf` inline |
| `GET /api/feed` | `server/src/coord/routes.ts` | `feedEvents` or `feedEventsForProgram`, then `maskDeep` |
| `MASKED_GET_ROUTES`, `answerMasked` | `server/src/server.ts` | the one answer hook's masked `GET`s; every `POST` outside the exempt list is masked |
| `overlord.board` and the `overlord-v1` gate list | `ccd/ccrc-api` | the client's verb rows, pair derivation and word gate |

## Files, ring and context

| File | Ring, context | Change |
|---|---|---|
| `shared/operatorMessages.ts` | L0, K | `READ_DOOR_MAP` gains `docs`, `item`, `programme-story`, `landing`, `feed` |
| `shared/overlordInbox.ts` | L0, C5 | `READ_CEILINGS` gains the five |
| `shared/overlordReaders.ts` (new) | L0, C5 | the docs door's request reader (`readOverlordDocsRequest`) and answer types of the five, as `shared/overlordHistory.ts` holds the history request |
| `server/src/coord/overlordReaderPorts.ts` (new) | L2, C5 | `OverlordDocsRead`, declared by the consumer, with its failure contract: a docs failure body passed through unchanged |
| `server/src/docs/routes.ts` | L4, C11 docs | `overlordDocsReadOver(readers, lanes)` beside `pinnedReadOver`: a tree read and a committed show on the primary node's read lane, never cached, never a draft |
| `server/src/coord/landingRead.ts` (new), or a function in `landingReadView.ts` | L3, C5 | `landingLineRead(coord, control, project, pr, now)`, the composition moved out of `GET /api/landing` (characterization first) |
| `server/src/coord/overlordReaderRoutes.ts` (new) | L4, C5 | the five doors |
| `server/src/coord/overlordDoors.ts` | L1, C5 | five rows, `READERS` file constant |
| `server/src/coord/routes.ts` | L4, C4 | `GET /api/landing` calls `landingLineRead`; nothing else moves |
| `server/src/server.ts` | L5 | registration; four `GET` paths in `MASKED_GET_ROUTES` |
| `server/src/auth/gate.ts` | L4, auth | five EXEMPT rows (box-token machine lanes behind the Overlord gate, as the board's) |
| `ccd/door-process.mjs` | fleet `.mjs` | five rows, `reader: true` |
| `ccd/ccrc-api` | client | five verb rows, pair derivation, `overlord-v1` gate list |
| `ccd/overlord-skill/references/starting.md` | skill | five rows in the door table |
| `CLAUDE.md` | docs | one sentence beside the board's in the box-token bullet: the reader doors' file is a lane source of its own |
| `docs/superpowers/programs/overlord/w313-reader-doors.md` (new) | note | what the ledger should learn |

## The five doors

| Door (ledger) | Route | Input | Reader | Line: scope, count | Ceiling/h |
|---|---|---|---|---|---|
| `docs` | `POST /api/overlord/docs` | `{byId, byUuid, view, project?, ref?, section?, path?}`, `view` one of `projects`, `tree`, `file` | `overlordDocsReadOver` (Docs reader tree + committed show) | `projects`; `<project>@<ref>`; `<project>/<section>/<path>@<ref>`; files listed, or 1 | 120 |
| `item` | `GET /api/overlord/items/:id` | `byId&byUuid` | `itemById`, `viewOfItem` as the console passes it | `item:<id>`, 1 | 240 |
| `programme-story` | `GET /api/overlord/programmes/:slug/story` | `byId&byUuid` | `programmeHistory` | `<slug>`, entries | 120 |
| `landing` | `GET /api/overlord/landing` | `project`, `pr?`, `byId&byUuid` | `landingLineRead` | `<project>`, entries | 120 |
| `feed` | `GET /api/overlord/feed` | `limit?`, `program?`, `byId&byUuid` | `feedEvents` / `feedEventsForProgram`, `maskDeep` | `<program>` or `all`, events | 60 |

- **Why the ceilings:** they are the board's and history's scale (120 and 60). An item is small and is read one by one from
  a list of ids, so 240, as the inbox's. The feed returns a page, so 60, as history.
- **Docs is a `POST`** so that a path rides the body, never a URL. This is ruling R7's reason for the history door, and the
  write-answer rule masks the answer with no `MASKED_GET_ROUTES` entry. `file` reads the tree at `ref` (absent: the
  project's default branch, as the Docs reader's default view does), then a committed show at that tree's commit. It
  serves text documents only (Markdown and `.html` source), within the reader's own Markdown cap (`DOCS_MAX_DOC_BYTES`).
- **What each answer withholds, as its reader does:**
  - Documents: no outside folder (the door takes no label and reaches only the projects' six sections); no uncommitted
    draft (committed pins only); nothing past the reader's cap. A docs failure is a 200 answer carrying the reader's own
    failure body unchanged, with the line's outcome as its failure word, as history's `busy` is. It is never a served line.
  - Item: a secret item carries its meta and never a value (`viewOfItem`'s `secretOf`, the console's own). The one
    difference from the console is in the spec: held items are served (C94, Table 3.9d).
  - Story, landing, feed: the same composition and the same mask as the console's route.

## Refusal words and Table 11.6

No word is added. The doors answer, in order:

- `unauthenticated` (token);
- `bad-request` (pair, view, ids, query);
- the gate's words (`not-the-overlord`, `capability-missing`, `unmeasured`, `stale-generation`, and the rest the gate
  already answers);
- `read-ceiling` (429, `retryAfterS`);
- `unmeasured` (502, the counter could not count);
- `write-failed` (503, no line, no read);
- `unknown-item` (404);
- `unknown-programme` (404);
- `not-configured`;
- `readLanding`'s own words, passed through.

Table 11.6's `read-ceiling` row now lists the doors `inbox`, `messages`, `board`, `history`, `sequence`, `docs`, `item`,
`programme-story`, `landing` and `feed`. Table 11.5b's ceiling row gains the five numbers. Both are spec text, and the spec
is held (claim 8904, run 4783). See open choice 5.

## Census rows

- **`overlord-doors-census.test.ts`:** the five rows against `overlordReaderRoutes.ts`, both directions.
- **`overlord-gate-census.test.ts`:** a `READER_ROUTES` source; each registration asks the gate with its own row's key, and
  reads nothing before.
- **`box-token-census.test.ts`:** `overlordReaderRoutes.ts` becomes a lane source of its own. Five lanes are added, and the
  stated total rises by five (it reads "one hundred and eight in all" for the board today).
- **`auth/gate.ts` EXEMPT, and `auth-gate.test.ts`'s census title numerals:** five rows.
- **`secret-mask.test.ts`'s egress inventory:** four masked `GET`s, and the `POST` under the write-answer rule.
- **`door-tools.test.ts`'s readers' census:** the read tool's enum is `board`, `history` and the five.
- **`ccrc-api-overlord-word.test.ts`:** the five client rows carry `overlord-v1`, held to the door table both ways.
- **`overlord-read-doors-wiring.test.ts`:** each door's ledger name is a `ReadDoor` and has a ceiling.

## Open choices (recommendation first)

1. **One routes file for the five, or one file each.** (a) one file, `overlordReaderRoutes.ts`; (b) five files, as
   board, history and sequence each have. **(a)**: the five share one form, one deps shape and one census source. The
   board's own file exists because it was added alone.
2. **The docs door's views.** (a) `projects`, `tree`, `file`; (b) also `history` and `range`. **(a)**: a decision needs to
   list and read. Range frames exist for files past the cap, and the door refuses those. A document's history can follow
   in a later piece.
3. **RULED (call 3110): committed content only, at the default branch or at a pushed branch the caller names.** "Pushed"
   is not the reader's rule, and no text of this PR gives it as the rule; it survives only where the ruling is quoted or its
   reason given (review 4837 A2, review 4855 F8). The door serves committed content from the
   newer of the local and the origin branch, so a branch committed on the box and not yet pushed is read too. The ref
   goes through the Docs reader's own ref rule: `parseDocsApiQuery('tree', { ref })` parses it, `readTree` resolves it to
   the newer of the local and the origin branch, and its refusals are the reader's own words. No uncommitted worktree text is
   ever served: the file view reads a committed pin at the tree's commit through `pinnedReadOver`, and the tree view
   carries no draft facts. A test holds that a ref the Docs reader refuses is refused here too. Why: a design waiting for a
   decision lives on a pushed branch, and the Overlord must read what it is asked to rule on.
4. **The capability word.** (a) `overlord-v1`, as the board's; (b) a new `overlord-readers-v1`, refused locally
   `capability-missing` by the client against an older server, as `overlord-route-v1` is for the request doors. **(b)**:
   a fleet box rolls first, so for a window a newer client meets an older server, and a clean local refusal beats a 404.
   It adds one word to `shared/api.ts`'s capability list and one client gate line.
5. **Tables 11.5b and 11.6.** (a) the note carries the five ceilings and the door list, for the coordinator to fold into
   the spec; (b) edit the spec in this PR, behind a peer packet to run 4783. **(a)**: the spec is held, and the numbers
   live in `READ_CEILINGS` either way.
6. **The landing composition.** (a) move it into `landingLineRead`, which both routes call, with characterization first;
   (b) call the three functions again in the door. **(a)**: (b) is a second composition of one view, which the
   consolidate rule forbids. The cost is an edit to `coord/routes.ts`, which run 4796 holds.

## Contested paths (claims read 2026-12-03)

| Path | Held by | What I send |
|---|---|---|
| `server/src/server.ts`, `shared/refusal.ts`, `server/test/box-token-census.test.ts` | run 4783 (claim 8910) | a peer packet: registration, four `MASKED_GET_ROUTES` lines, five census lanes. `shared/refusal.ts` is not edited |
| `server/src/coord/overlordDoors.ts`, `server/src/auth/gate.ts`, `server/test/overlord-doors-census.test.ts`, `server/test/auth-gate.test.ts` | run 4783 (claim 8931) | a peer packet: five rows in each |
| `server/src/coord/routes.ts`, `server/src/coord/ledgersRoutes.ts` | run 4796 (claim 8916) | a peer packet: `GET /api/landing` calls `landingLineRead`. `ledgersRoutes.ts` is not edited (`viewOfItem` is exported) |
| `ccd/ccrc-api`, `CLAUDE.md` | run 4804 (claim 8926) | a peer packet: five verb rows, one sentence |
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | run 4783 (claim 8904) | not edited (choice 5) |

Free at the read: `ccd/door-process.mjs`, `shared/operatorMessages.ts`, `shared/overlordInbox.ts`, `server/src/docs/routes.ts`,
`ccd/overlord-skill/references/starting.md`, and the new files.

## Tasks

- [ ] **T0, characterization.** Pin `GET /api/landing`'s answer for a fixture line (entries, flags, binding, recovery, `?pr=`)
  green on `main`, then move the composition into `landingLineRead`. The move commit changes only imports.
- [ ] **T1, vocabulary (L0).** Add the five ledger doors and ceilings, `shared/overlordReaders.ts` with the docs request
  reader, and its corpus test (views, ids, a `folder` key refused, a path with `..` refused).
- [ ] **T2, gate rows.** Add the five rows to `OVERLORD_DOORS` and the gate census rows.
- [ ] **T3, docs port.** Add `OverlordDocsRead` (L2) and `overlordDocsReadOver` (adapter). Tests: a tree read, a committed
  show, a draft pin never answered, a file past the cap answered with the reader's own failure body, a raster file refused
  `bad-request`.
- [ ] **T4, the routes file.** Each door, red-first:
  - it answers its view;
  - it refuses a non-Overlord caller `not-the-overlord` and writes no line;
  - it refuses a caller past its ceiling `read-ceiling` and writes the one ceiling line;
  - it writes its ledger line (door, scope, count, generation, turn state);
  - it never returns text the existing reader withholds: a secret item's value, an outside folder, a draft, an unmasked
    feed event or story entry.
- [ ] **T5, wiring.** Registration and masking in `server.ts`; the EXEMPT rows; the box-token, egress and auth census rows.
- [ ] **T6, the fleet side.** Five door-process rows (`reader: true`) with argv and body; five client verbs with the pane's
  pair; the word gate; `starting.md`'s rows; the door-tools census.
- [ ] **T7, prose and note.** One sentence in `CLAUDE.md`; the task note with the Tables 11.5b and 11.6 deltas.
- [ ] **T8, mutation rows** (`mutation-run.py`, in memory):
  - the gate call dropped from each door: red;
  - `unfenced` dropped, or the ceiling entry removed: red;
  - a reader door's door-process row marked `reader: false`: the readers' census is red;
  - the item door serving a secret's value: red.

Suites: each changed test file alone, at most two workers, through the fleet test wrapper. The shell lint ratchet is not
run.

## Deviations found

None yet. No number is allocated to this piece; the coordinator issues a block if one is needed.
