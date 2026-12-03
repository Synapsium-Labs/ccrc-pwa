# Overlord W2r PR 1, the reader doors (C94): notes for the ledger

Run 4810 built `docs/superpowers/plans/2026-12-03-overlord-reader-doors.md` (T0 to T8). The build is one pull request with
five unfenced reader doors for the Overlord. Each door is a view over a reader the console already reads, behind the identity
port and the door process's table, with a read-ledger line and an hourly ceiling. No door acts. This note says:

- what the go ruling changed;
- what the build made;
- the spec deltas the coordinator folds in (Tables 11.5b and 11.6);
- where the build departed from the plan, each with a slug (no deviation number was allocated);
- the mutation rows.

## The go ruling (call 3110)

Choice 3 changed. The documents door serves **committed content only**, at the project's default branch or at a pushed branch
the caller names. Choices 1, 2 and 4 to 6 were taken as recommended. On the ref:

- it goes through the Docs reader's own ref rule (`parseDocsApiQuery('tree', { ref })`), and `readTree` resolves it;
- the file view reads a committed pin at the tree's commit and served ref (`pinnedShow`, through `overlordDocsReadOver` in
  `server/src/docs/routes.ts`), so no uncommitted or draft text is ever served;
- the tree view lists committed `file` entries only.

`overlord-reader-doors.test.ts` checks a table of refs against the Docs reader's parser. The door refuses exactly the refs the
parser refuses, with the parser's own word, and reads the tree with the parser's parsed ref exactly when the parser accepts.

## What was built

| Door | Route | Ledger door | Ceiling an hour | Reader reused |
|---|---|---|---|---|
| `docs` | `POST /api/overlord/docs` (views `projects`, `tree`, `file`) | `docs` | 120 | the Docs reader's index, tree read and committed show (`OverlordDocsRead`, `overlordReaderPorts.ts`) |
| `item` | `GET /api/overlord/items/:id` | `item` | 240 | `CoordStore.itemById`, then `viewOfItem` with the console's secret metadata and no answer marks (fix round 1), less `operatorWasShown` |
| `programme_story` | `GET /api/overlord/programmes/:slug/story` | `programme-story` | 120 | `CoordStore.programmeHistory` |
| `landing` | `GET /api/overlord/landing?project[&pr]` | `landing` | 120 | `landingLineRead` (`server/src/coord/landingRead.ts`), which `GET /api/landing` now calls too |
| `feed` | `GET /api/overlord/feed?[program][&limit]` | `feed` | 60 | `CoordStore.feedEvents` or `feedEventsForProgram`, then `masker.maskDeep`, as `GET /api/feed` |

- **The landing move.** Characterization came first: `landing-read-characterization.test.ts` was green on `main`. The move
  commit then changed only where the composition lives, and `GET /api/landing`'s handler calls the one read (run 4796's
  consent).
- **Capability word.** `overlord-readers-v1`, in `shared/api.ts`'s server cap list (choice 4). The client refuses the five
  verbs locally as `capability-missing` when a current cap file lacks it.
- **Gate rows.** Five rows in `OVERLORD_DOORS`, all `view`, `write: false`, `others: 'refuse'`, under the new word.
- **Fleet side.** In `ccd/door-process.mjs`, five rows, each `class: 'view'`, `fenced: false`, `reader: true`, so the read
  tool's enum is `board`, `history` and the five. In `ccd/ccrc-api`, five verbs: `overlord.docs`, `overlord.item`,
  `overlord.story`, `overlord.landing` and `overlord.feed`, each carrying the pane's pair. `starting.md` gains five door
  rows.
- **Masking.** The four `GET`s join `MASKED_GET_ROUTES`. The `POST` is masked by the write-answer rule.

## Spec deltas for the coordinator to fold in (choice 5)

These are written here and not in the spec. The spec is held by run 4783, and the numbers live in `READ_CEILINGS` either way.

- **Table 11.6, the `read-ceiling` row.** Its door list becomes `inbox`, `messages`, `board`, `history`, `sequence`, `docs`,
  `item`, `programme-story`, `landing` and `feed`.
- **Table 11.5b, the read ceilings row** (the W1 row reads "Inbox 240, `messages` 120, board 120, history 60, sequence
  120 an hour"). Add: `docs` 120, `item` 240, `programme-story` 120, `landing` 120 and `feed` 60 an hour (W2r PR 1, C94).
- **Two spec edits that ARE in this PR,** by peer packet A2 to run 4783, because `overlord-skill.test.ts` holds `starting.md`
  to the spec:
  - the capability-words row for `overlord-readers-v1`;
  - five Table 11.1e rows (`docs`, `item`, `programme story`, `landing`, `feed`). Each row leads with its door name, so that
    W4's "feed" in the reads row does not capture the new door.

## Where the build departed from the plan

- **`reader-door-path-param-normaliser`.** Door rows name a route with `:slug` and `:id`; the client templates use `{id}`.
  The censuses in `door-tools.test.ts`, `door-tools-argv.test.ts` and `ccrc-api-overlord-word.test.ts` now normalise every
  `:param` to `:id` before comparing. Without this, the story door silently skipped the fence check.
- **`reader-doors-feed-limits`.** The feed door reads 50 events by default and at most 200, with no new refusal word. A
  `limit` past 200 is cut to 200. A limit that is not a plain positive integer (`0`, `01`, `1.5`, `x`, or more than six
  digits) is refused `bad-request`.
- **`landing-refusal-carries-recovery-only`.** `runOverlordRead`'s `ReadRefusalExtra` gains `recovery?: string`, so the
  landing door's `readLanding` refusals (such as `landing-fenced`) pass through with their recovery words. No other field
  of the console's landing refusal is carried.
- **`docs-raster-refused-by-the-route`.** `not-a-text-document` is in the docs door's refusal list, but the shape reader never
  answers it. The route answers it once the Docs reader has parsed the place, which is where a parsed path first exists.
  The list's comment says so, and `overlord-readers.test.ts` pins that it is the one word the shape reader does not reach.
- **`gate-row-word-is-overlord-readers-v1`.** The plan's "In short" gave the board row's word `overlord-v1`. The rows carry
  `overlord-readers-v1`, as choice 4 recommends.
- **`reader-doors-census-counts`.** The census numerals move by five:
  - auth-gate `ROUTES` 389 to 394, the HTTP half 386 to 391, the exempt part 132 to 137;
  - machine lanes 117 to 122, and lanes in all 120 to 125, in `gate.ts`, `README.md` and the box-token census;
  - the client's route rows 117 to 122.

  Run 4783's branch moves `ROUTES` 389 to 390 and the HTTP half 386 to 387. Whichever lands second takes both: `ROUTES` 395,
  the HTTP half 392, exempt 137, both history comments kept (its answer to packet B).

## Mutation rows (each made on a scratch copy, run alone, then reverted)

| Mutant | Suite | Result |
|---|---|---|
| The gate call dropped from all five doors (a fixed pass in its place) | `overlord-reader-doors` | red: 10 (each door's `not-the-overlord` and `capability-missing`) |
| The same | `overlord-gate-census` | red: 1 |
| The gate call dropped from the item door alone | `overlord-reader-doors` | red: 2 |
| The ceiling dropped (`readCeilingVerdict` always allows) | `overlord-reader-doors` | red: 5 (each door's ceiling case) |
| The item ceiling moved 240 to 241 | `overlord-inbox-vocab` | red: 1 |
| `unfenced` dropped from the feed door | `overlord-reader-doors` | red: at least 6 (every served feed case; the runner refuses an unfenced row not marked so) |
| The raster check dropped | `overlord-reader-doors` | red: 1 |
| The docs door-process row marked `reader: false` | `door-tools` | red: at least 6 (the reader-door rows and the readers' census) |
| The item door serving the stored secret value beside its view | `overlord-reader-doors` | red: 1 (the sentinel found in the answer) |
| The feed served unmasked | `overlord-reader-doors` | red: 1 |
| The item door passing the operator's answer marks (`'answer'` in place of `'none'`) | `overlord-reader-doors` | red: 1 (the marks case, its two controls green) |

## Fix round 1 (the pull request's first run was red)

The first full run on the build's tip (`ac774b8371`) was red in eleven server files. Ten were this branch's own, and each
passes alone after the fix:

| Red file | Why | Fix |
|---|---|---|
| `overlord-gate-doors` | its door list lacked the five | the five added, with a comment |
| `overlord-op-key-no-header` | its rig's server words and expected doors lacked the word and the five | `overlord-readers-v1` and the five, as reads that refuse other callers |
| `overlord-act-ceiling` (two cases) | the rig's server words lacked the word | the word added |
| `overlord-rung-cells-characterization` (two cases) | `DOOR_ACTS` and `GATE_AT` lacked the five | the five added, with the board's answers (packet F, run 4783 said yes) |
| `overlord-gate` | its not-a-start-door list lacked the five | the five added |
| `overlord-other-lanes-census` | the `POST` docs door had no class | a `NOT_REFUSED` row, `overlord-door` |
| `rings/fastify-l4` | the new routes file had no allowlist entry | the entry (packet E, run 4796 said yes) |
| `single-definition/docs-ring` | `server/src/docs/routes.ts` quoted two failure words | the words come from `docs/policy.ts`'s producers (`docsBusyBody`, and the new `docsUnreadBody`) |
| `mail-routes` | three refusal words were quoted in `server/src/coord` | the words come from constants in `shared/overlordReaders.ts` |
| `single-definition/writers-map` | the item door was a fifth caller of `answerMarksOf` | see `item-door-carries-no-answer-marks` below |

The eleventh, `ccrc-doctor-core-auth` (shard 6, its Darwin `UID` case), is not touched by this branch and passes here alone.
It is the coordinator's to re-run.

Two more departures came from this round:

- **`item-door-carries-no-answer-marks`.** The census caught a real leak. Spec §9.2.1 ("Who sees them") says the
  operator's answer marks ride the operator's session-gated reads only, and a box-token read carries none. The item door now
  builds its view with no marks, as the coordinator's items read does. A new test records a mark and checks that the answer
  carries no `answerMarks` key.
- **`docs-words-from-shared-constants`.** The docs door's file words (`absent-path`, `not-a-file`) and its raster word come
  from `shared/overlordReaders.ts`. Its failure bodies come from `docs/policy.ts`'s producers. So no new word is quoted in
  the coordination or docs delivery files.

## Known slips

- A `sed -i` edit of `server/src/coord/overlordReaderRoutes.ts`, before the briefed rule was re-read. Every later edit went
  through the file tools.
- Packets A and A2 were copied to the programme coordinator for visibility. That was my own choice, not a brief or a tool.
  Packets now go to the holder alone.
