# Collaboration section 3: a typed work state per session — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief, first sentence.

**Goal:** Each session keeps a small typed work state: its goal, a phase with the reason it changed, the approaches it
tried and rejected, and its artifacts. The server holds it in one append-only table with one writer, folds it in one pure
function, and puts it back after a compaction or a renewal: through the continuity card for the long-lived roles, and
through G's work-state slot in the session hook by role and source (a coordinator on resume and clear, every other role,
children included, on compact, resume and clear). A run's own worker or reviewer may keep its next step in a `thread`
note keyed to its run. The console shows the state on the session and run pages. Everything ships behind a new Shadow
lanes row, `work-state`, seeded `shadow`: in shadow the door takes writes and records the size it would print, and nothing
a session sees changes (no hook slot, no card section).

**Architecture:** One new fact in the **continuity** context (C3), with one owner per piece:

| Ring | File | What it holds |
|---|---|---|
| L0 | `shared/work-state.ts` (new) | the phase list, the limits, the wire of a write and of a view, the hook answer's prefix and cut line |
| L0 | `shared/refusal.ts` | `WORK_STATE_REFUSALS` (`phase-needs-reason`, `bad-phase`, each 400), spread into `REFUSAL_STATUS` |
| L0 | `shared/lane-arm.ts` | the `work-state` row: its name, its place in the card's order, its words |
| L0 | `shared/api.ts` | the server word `work-state-v1` (on an existing line: the file's growth cap) |
| L1 | `server/src/continuity/workState.ts` (new) | `workStateVerdict` (a write's refusals), `workStateOf` (the fold), `workStatePrintable`, `renderWorkState` |
| L1 | `server/src/continuity/notes.ts` | `noteKeyFact` takes the note's kind (required): a run's own worker holds a live key for a `thread` note |
| L3 | `server/src/continuity/workStateStore.ts` (new) | the table's one writer (`appendWorkStateEntry`), its one reader (`workStateEntriesOf`) and the exported `phaseOf` |
| L3 | `server/src/continuity/shadowSizeLog.ts` (new) | the size-once-per-distinct-text log the anchor door already keeps, moved here so both shadow doors share it |
| L3 | `server/src/continuity/noteKeys.ts` | the run key's reading gains `workedByCaller`, read lazily through `bindingsOf(caller).worker({ incarnation })` |
| L3 | `server/src/continuity/cardFacts.ts` | the card's gatherer reads the state through a declared `workState` dependency, only when the row is live |
| L1 | `server/src/continuity/card.ts` | the card renders the state inside its untrusted block when the optional field is present |
| L4 | `server/src/continuity/workStateRoutes.ts` (new) | `POST` and `GET /api/sessions/:id/work-state`, registered from `server.ts` beside `registerContinuityRoutes` |
| — | `server/src/coord/schema.ts` | one migration: `work_state_entries` and the `work-state` seed row (slot provisional) |
| edge | `ccd/ccrc-api` | `work-state set` and `work-state show`, attributed to the pane |
| edge | `ccd/session-hook.sh` | the slot's role rule, its fetch after the roster read, and the emitter's fifth argument under the spill bound |
| L1 | `pwa/src/session/workStateWords.ts` (new) | the console card's words and its read of the view |
| L3 | `pwa/src/lib/api.ts` | `workState(sessionId)`, modelled on `sessionTimers` |
| L4 | `pwa/src/session/WorkStateSection.tsx` (new) | the console card, on the run page and the session page |
| skills | `ccd/worker-skill/SKILL.md`, `ccd/coordinator-skill/references/wave-steps.md` | the worker's clause; the coordinator's section (D-9432) |

No new lane, poller or timer: the state is written by the session and read on demand. Decide in L1, act in L4: the door
measures (attribution, incarnation, binding, the stored entries) and asks `workStateVerdict`; the GET asks
`workStatePrintable` and `renderWorkState`; the hook decides nothing about the text.

**Tech Stack:** TypeScript (server, shared, PWA with `@overlord/ui`), bash and jq (`ccd/session-hook.sh`,
`ccd/ccrc-api`), vitest; hook tests in fixture HOMEs through `makeCcdHarness`.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md`, section 3 (3.1 to 3.5), section 1.1's
child table, section 8 (what G left for this wave) and section 9 (tests, and what is measured in shadow). Programme
overlord, wave 337, run 5068. Built on G (#4241), which landed the slot's eligibility (`_hook_work_state_eligible`) and
its capability ask (`_hook_server_cap work-state-v1`, D-9332), and the plumbing pin's pending pair (D-9349).

**Plan review** (run 5077, at `d24568c6`) and the coordinator's go (call 3603): every surviving finding is folded in
below, minor notes included; the rulings on F1, F5, F11 and Q1 are applied as given. No second plan review; the build
review checks that each fix landed. The findings' tags (F1 to F15, N1 to N4) appear beside the text that answers them.

**Measured on `main` at `2ecbd81407`** (shipped source governs over the spec's anchors):

- G's slot: `ccd/session-hook.sh`, in the SessionStart arm after the anchor slot and BEFORE `_hook_roster_card`,
  `case "$src" in compact|resume|clear) { _hook_work_state_eligible && _hook_server_cap work-state-v1; } || true ;; esac`.
  No server lists `work-state-v1` (`SERVER_CAP_MAP`, `shared/api.ts`), so it is dark.
- The emitter: `_hook_emit_context <standing> <compact> <roster> <anchor>`; the anchor goes first under
  `ANCHOR_CARD_MAX_CHARS`, and `session-hook.test.ts` pins the sum `1500 + 1 + 2400 + 1 + 4000 + 1 + 2048 = 9951`, under
  Claude Code's 10,000-character spill with 49 left. Above the spill the whole SessionStart context goes to disk.
- The network budget: `HOOK_NET_BUDGET_MS=8000`, one deadline for every read of one invocation (`_hook_net_bound`); a
  read with under 1 s left is not started, and a timed-out read sets `HOOK_NET_HUNG`, which stops every later read.
- The anchor door is this design's precedent for a shadow slot: `GET /api/sessions/:id/card?part=anchor` renders, logs
  the size while `anchor-slot` is shadow (`logShadowAnchor`, deduplicated by hash), and answers `{ dark: true }`; the hook
  reads only an answer naming its `part` and a text with its prefix.
- The note door: a `run` key is `live` only for a run the caller claims (`noteKeys.ts`, `claimedRuns`, through
  `bindingsOf(caller).claimant()`); `noteKeyFact(r, caller)` has no kind, and its callers are in `continuity/routes.ts`
  (the note door, the note list, the hand-over) and `cardFacts.ts`. The door's identity is the path's session and
  `byUuid`; the gate row `notes-write` (`overlordDoors.ts`) serves every non-Overlord caller in the hook's group.
- A caller's binding incarnation is `incarnationOfMark(coord, id, childMark)` (`coord/runWire.ts`), from the registry's
  child mark (`deps.cardRegistry.childMark`).
- A session's current run: `bindingsOf(id).card(incarnation)` answers `{ run, openRun }` (`sessionRunRead`).
- Two incarnation reads exist, legitimately different by safety direction (`continuity/routes.ts`'s note): the door's
  `deps.setterStamp(id)` (`$REG/<id>.generation`, two agreeing reads) and the card's single `childReclaimGenerationRead`
  (`absent`, `unreadable` or a value).
- The last migration is 161 (`overlord_autostart.failedItemId`). #4276 takes 162 first, so this wave's slot is
  provisional and moves by one edit. **Landed at 165** (#4357, merged at 3b793a9179; the slot's history is in the task
  note).
- Shadow lanes rows: `LANE_ARM_LANES` ends `ask-class`, `cap-adaptive`. A row is a name, its words in `LANE_ARM_TEXT.rows`,
  its `LANE_ARM_SHADOW_LOGS` entry, and a seed row in a migration (#4244 is the pattern).
- Refusal words: `too-large` answers 413, `not-owner` 403, `run-closed` 409, `bad-request` 400, `unmeasured` 502,
  `unavailable` 503 (`shared/refusal.ts`); `refuseRoute` takes only a `RouteRefusal`.
- Growth: `ccd/session-hook.sh`, `server/src/coord/schema.ts` and `server/src/coord/store.ts` are over 3,000 lines and
  checked at 40 net code lines a PR; `shared/api.ts` has a cap (`growth-caps/shared-api-ts.json`, 5140). So the new code
  goes in new files, and `store.ts` is not touched (the store module takes `coord.db`, as `hookReportStore.ts` does).

## Global Constraints

- **Shadow first (§3.3; the coordinator's Q1 ruling).** In shadow the door accepts writes, the GET answers the session
  its own state and the console its view, and the hook form answers `dark` while the door logs the size it would have
  served. Nothing a session sees changes: the hook slot prints nothing and the continuity card draws no section (Task 6
  reads the row). The state appears in the slot and on the card only when the row is Live.
- One writer: `appendWorkStateEntry` is the only SQL that writes `work_state_entries`, called only from the POST door. No
  server lane writes a field (§3.2).
- A phase moves only with its reason in the same entry (§3.2). A reader never sees a phase without its reason: the fold
  takes `phase`, `reason` and `phaseAt` together from one entry (F12).
- Each entry holds only the fields its call set; the state is the fold (`workStateOf`).
- The key is the session, its registry incarnation and its run (NULL when it has none). A new wave is a new run and starts
  empty (§3.2). A reused session id starts empty (D-9394).
- The next step has one home: the `thread` note (§3.2, C5). The state has no `next` field.
- Text is masked at write with the egress masker (`deps.masker`), and every reader puts it inside an untrusted block.
- **The hook's output stays under the spill (F1, ruled).** The slot is clipped to the room left under 10,000 characters
  after every other slot, and never passes 2048; a clipped slot ends with one short line pointing to the full state; with
  too little room it prints nothing. Main's under-10,000 assertion stays (D-9402).
- **The slot or the card, never both and never neither (F5, ruled; fix round 1, F1).** The long-lived roles get their
  state through the card, "wherever the card returns" (§3.2), and the card returns only where the anchor was served. So
  the slot is skipped exactly when this start served the anchor (`$CARD_ANCHOR` set), on any of the three sources;
  otherwise it prints, on `compact` too. A child is never an anchor's reader, so it always gets the slot (D-9404, as
  corrected in fix round 1).
- The hook only asks and prints what the door rendered. It decides nothing about the text, makes one bounded read inside
  the invocation's one budget AFTER the roster read (F2), and prints nothing on any failure.
- A child gains exactly what §1.1 lists for this section, and no read of another session's data. Every hook case, and
  every door and note-key case in Tasks 4 and 5, runs on a `.child` fixture row and on a row without one (§1.1, §9, F7).
- Every test and typecheck runs through `ccrc test -- <command>`.
- Public repository: no private name, host, path, account or tracker id anywhere.
- No new harness dependence: the slot reads SessionStart's `source` and prints context, both already used (§3.2).
- **Mutation discipline (N3).** Each refusal branch and each guard named in a task is deleted or inverted in turn on a
  copy and reds its row; the rows below name the case each mutant reds. Hook mutants run on
  `COLLAB_G_HOOK_UNDER_TEST` (`session-hook-collab-g.test.ts`), client mutants on `COLLAB_G_CCD_UNDER_TEST`
  (`hook-plumbing-list.test.ts`) or the client test's own copy.

## Review Focus

1. **Nothing changes until Live.** With the row shadow, a SessionStart's stdout is byte-identical to `main`'s for every
   source, on a `.child` row and a plain row, whether or not the server advertises `work-state-v1`; and the continuity
   card's rendered text, stored facts and snapshot id are `main`'s (Tasks 6 and 9).
2. **A hook newer than its server, and the reverse.** A server that does not advertise `work-state-v1` is never asked
   (G's gate). An older server that is asked anyway (a stale cap file) answers a route it does not know with a 404; the
   proof (`part`, prefix) reads that as no answer, and nothing prints.
3. **A worker's note key widens by one rule only.** Only a `thread` note, only for a run whose worker or reviewer binding
   holds the caller's incarnation (§3.5's three note cases). A `caution` note keyed to the same run stays `not-yours`, and
   a coordinator's claimed key never turns `unmeasured` because the worker read failed.
4. **Another session's state.** Neither door answers or writes another session's state on the token arm: the path's
   session must be the caller (`not-owner`), then attribution. The console arm reads any session's state with a signed-in
   session, as the timers read does; while sign-in is dark it is open, as every console read on `main` is (F8a).
5. **Masking and the fence.** Masked at write; every reader (the card, the hook text, the console) treats it as data.
   The rendered text fits its cap with its fences counted (F14). The console renders it as text, never as markup.
6. **The hook's budget and size.** The work-state read runs after the roster read, so a slow or hanging door can never
   starve the roster card; the whole printed context stays under 10,000 characters (F1, F2).

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `shared/work-state.ts` (new) | vocabulary | new |
| `server/src/continuity/workState.ts` (new) | verdict, fold, render | new |
| `server/src/continuity/workStateStore.ts` (new) | one writer, one reader, `phaseOf` | new |
| `server/src/continuity/workStateRoutes.ts` (new) | the two doors | new |
| `server/src/continuity/shadowSizeLog.ts` (new) | the shared shadow-size log | claim 9533 (mine) |
| `server/src/continuity/routes.ts` | `noteKeyFact` callers pass the kind; the anchor door's log through `shadowSizeLog.ts` | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/src/continuity/noteKeys.ts`, `notes.ts` | the worker's `thread` key | free (9530) |
| `server/src/continuity/cardFacts.ts`, `card.ts`, `shared/continuity-card.ts` | the card's optional input | free (9530) |
| `server/src/coord/schema.ts` | one migration | **claim 9512, ccrc-pwa-linear-hier-auto-rollout** |
| `shared/lane-arm.ts` | the `work-state` row | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `shared/refusal.ts`, `server/test/refusal-status.test.ts` | the two new refusal words | **claim 9521, ccrc-pwa-docs-ip-m1-w103** |
| `shared/api.ts` | `work-state-v1` | free (9530) |
| `server/src/auth/gate.ts` | two EXEMPT rows | **claim 9526, ccrc-pwa-docs-ip-m1-w103** |
| `server/src/server.ts` | registers the work-state routes with their deps; `MASKED_GET_ROUTES` gains the read | **claim 9518, ccrc-pwa-overlord-w2r-rows-switch** |
| `ccd/ccrc-api` | two rows, identity splice | free (9530) |
| `ccd/session-hook.sh` | the slot's role rule and fetch (moved after the roster read), the emitter's fifth argument | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `ccd/worker-skill/SKILL.md` | clause 21 | free (9530) |
| `ccd/coordinator-skill/references/wave-steps.md`, `server/test/skill-size-caps.json` | the coordinator's section; the worker's cap | claim 9546 (mine) |
| `CLAUDE.md` | the two clause counts in prose | **claim 9456, kit-flows-engine-live-b** |
| `README.md` | the clause counts; the box-token lane count words; the auth paragraph names the GET | **claim 9484, w2r-rows-switch** |
| `pwa/src/session/workStateWords.ts`, `WorkStateSection.tsx` (new) | the console card | new |
| `pwa/src/lib/api.ts` | `workState(sessionId)` | **claim 9493, ccrc-pwa-polish-runs-claims-235** |
| `pwa/src/screens/RunDetailScreen.tsx` | mounts the card for the run's worker | free (9530) |
| `pwa/src/screens/SessionScreen.tsx` | mounts the card, quiet | **claim 9477, ccrc-pwa-polish-browser-more-232** |
| `server/test/session-hook-collab-g.test.ts` | the slot's cases; G's slot-line regex and "no client call" pins rewritten | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/test/session-hook-agent-events.test.ts` | D-9332's `PENDING` empties (Task 9) | claim 9533 (mine) |
| `server/test/ccrc-api.test.ts`, `ccrc-api-closed.test.ts` | the client row list and counts (124 to 126), `appendLast` | claim 9533 (mine) |
| `server/test/continuity-card-render.test.ts` | the shadow and empty-state snapshot pins (unchanged shas, new cases) | claim 9533 (mine) |
| `server/test/work-state-*.test.ts` (new), `continuity-notes*.test.ts`, `session-hook.test.ts`, `hook-plumbing-list.test.ts`, `worker-skill.test.ts`, `pwa/test/work-state-*.test.ts(x)` (new), `pwa/test/shadow-lanes-section.test.tsx` | tests | free (9530) or new |
| `server/test/coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts` | the migration count | **claim 9457, linear-hier-auto-rollout** |
| `server/test/lane-arm-route.test.ts`, `overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` | the row list | **claim 9475, kit-flows-engine-live-b** |
| `server/test/continuity-generations-store.test.ts` | the row list | **claim 9468, kit-flows-engine-live-b** |
| `server/test/box-token-census.test.ts` | the new routes file as a lane source; the count-word array past 127 | **claim 9462, w2r-rows-switch** |
| `server/test/overlord-other-lanes-census.test.ts` | a `NOT_REFUSED` row for the POST | **claim 9487, w2r-rows-switch** |
| `server/test/secret-mask.test.ts`, `auth-gate.test.ts` | the mask census row; the EXEMPT count title | **claim 9521, docs-ip-m1-w103** |
| `docs/superpowers/programs/overlord/collab-work-state.md` (new) | the task note | new |

The Overlord doors census (`overlord-doors-census.test.ts`) is not touched: it scans only its fixed `FILES` list, so a
door in its own file stays outside it (F9c).

**Claims and peer packets.** Every free path above is held under claims 9530 and 9533. For each held path I send its
holder one unified diff for each round, against the named `origin/main` sha, before the edit lands on my branch, and
copy no one. If a claim is released first, I claim the file and edit directly. The packets, sized to the real edit (F8c):

- 9527 (turn-end): in `session-hook.sh`, the slot line moved below `_hook_roster_card` with its role rule, the fetch
  function, three constants and the emitter's fifth argument; in `continuity/routes.ts`, the kind argument at the three
  `noteKeyFact` callers and the anchor door's log call through `shadowSizeLog.ts`; in the G test, the rewritten slot pins
  and the new cases. The turn-end edits (its Stop arm, its report door) do not overlap these.
- 9518 (`server.ts`): one `registerWorkStateRoutes(app, {...})` call beside `registerContinuityRoutes`, with the deps
  `server.ts` already builds, and the read's row in `MASKED_GET_ROUTES`.
- The rest are a row or a count word each. The four history gate-code files are not touched.

**The siblings.** Section 2's turn-end report names the phase (§2.2). Neither wave adds that line now (F11, ruled): this
wave exports the reader (`phaseOf`, agreed with the turn-end worker), and a follow-up after both land adds the line
through a port the turn-end act declares (ticket `collab-turn-end-phase-line`, D-9409). Both siblings also add a Shadow
lanes row and a migration: rows and slots are positional, and whoever lands later renumbers (the comment on each entry
says so, as #4244's does).

---

### Task 1: The vocabulary (L0)

**Files:** Create `shared/work-state.ts`; add `WORK_STATE_REFUSALS` to `shared/refusal.ts` (packet to 9521). Test
`server/test/work-state-vocab.test.ts` (new); one row in the single-definition area file for derived lists.

**Interfaces (produced):**
- `WORK_STATE_PHASE_MAP` (phase to one line on what it means): `reading`, `planning`, `building`, `checking`,
  `publishing`, `waiting`, `blocked`, `done`. `WORK_STATE_PHASES = Object.keys(...)`, `isWorkStatePhase`.
- Limits, in UTF-8 bytes: `WORK_STATE_GOAL_MAX = 300`, `WORK_STATE_REASON_MAX = 200`, `WORK_STATE_TRIED_KEEP = 12`,
  `WORK_STATE_TRIED_WHAT_MAX = 160`, `WORK_STATE_TRIED_WHY_MAX = 200`, `WORK_STATE_ARTIFACTS_KEEP = 16`,
  `WORK_STATE_ARTIFACT_LABEL_MAX = 60`, `WORK_STATE_ARTIFACT_REF_MAX = 200`, `WORK_STATE_TRIED_PER_CALL = 12`,
  `WORK_STATE_ARTIFACTS_PER_CALL = 16`, `WORK_STATE_HOOK_MAX_BYTES = 2048`.
- `WorkStateWrite`: `{ goal?: string; phase?: WorkStatePhase; reason?: string; tried?: { what: string; why: string }[];
  artifacts?: { label: string; ref: string }[] }`. At least one field.
- `WorkState` (the fold): `{ goal: string | null; phase: WorkStatePhase | null; reason: string | null; phaseAt: number | null;
  tried: { what; why; at }[]; artifacts: { label; ref; at }[]; updatedAt: number | null; unreadable: number }` (F12: the
  count of stored entries the reader could not read, carried to the view).
- Refusals (F13): the new words live in `shared/refusal.ts` as `WORK_STATE_REFUSALS = { 'phase-needs-reason': 400,
  'bad-phase': 400 }`, spread into `REFUSAL_STATUS` (the `NAME_POOL_REFUSALS` idiom). The doors also answer the shared
  `too-large` (413), `not-owner` (403), `run-closed` (409), `bad-request` (400), `unmeasured` (502) and `unavailable` (503)
  (D-9407). `shared/work-state.ts` holds no refusal map.
- `WorkStateView` (the GET's JSON): `{ sessionId; run: { id; program; wave } | null; state: WorkState;
  thread: { kind: 'none' } | { kind: 'note'; next: string; waitsOn: string } | { kind: 'unmeasured' }; printable: boolean }`.
  No plan path: no run row carries one (`cardFacts.ts` writes `planPath: null`) (F14, D-9410). `thread` keeps "no thread
  note" apart from "the notes could not be read" (minor note).
- `WORK_STATE_HOOK_PART = 'work-state'`, `WORK_STATE_PREFIX = 'ccrc-work-state: '`, the hook answer
  `{ ok, part, dark } | { ok, part, empty } | { ok, part, text }`, and `WORK_STATE_CUT_LINE` (the hook's own copy is
  checked equal by a test): `ccrc-work-state: cut to fit; the whole state is on the console's Work state card and in
  ccrc-api work-state show.`
- `shared/work-state.ts` imports nothing (L0; the PWA bundles it).

- [ ] **Red first.** The vocabulary test: every phase has a line; the limits are the numbers above; `isWorkStatePhase`
  takes only the eight; the file has no `import` (L0 rule); both new refusal words answer 400 through `REFUSAL_STATUS`.
  The single-definition row: the phase words appear as literals in no other source file (the PWA reads
  `WORK_STATE_PHASES`).
- [ ] Commit: `Collaboration section 3, task 1: the work state's vocabulary`.

**Mutation rows:** drop `blocked` from the map (the eight-words case). Raise `WORK_STATE_TRIED_KEEP` to 13 (the limits
case). Map `bad-phase` to 422 (the refusal-status case).

### Task 2: The table, its one writer and its one reader (L3), and the Shadow lanes row

**Files:** Modify `server/src/coord/schema.ts` (packet to 9512) and `shared/lane-arm.ts` (packet to 9475). Create
`server/src/continuity/workStateStore.ts`. Test `server/test/work-state-store.test.ts` and
`server/test/work-state-lane-arm.test.ts` (new); the migration-count lines in `coord-db.test.ts`,
`limit-samples-store.test.ts` and `run-close-switch.test.ts` (packets to 9457); the row lists in `lane-arm-route.test.ts`,
`overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` (9475), `continuity-generations-store.test.ts`
(9468) and `pwa/test/shadow-lanes-section.test.tsx`. The row moves here from Task 9 because Task 4 reads it through the
typed `laneArmSetting(lane: LaneArmLane)` (F8b).

**Interfaces:**
- Migration, one entry, provisional slot, landed at 165 (162 on `main` at `2ecbd81407`, but #4276 takes 162 first; the entry's comment
  carries the re-measure line). It is built to move by one edit: my new tests find the entry by its table name, never by
  a number, so moving it is the entry plus the count pins every migration bumps.

  ```sql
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
  ```

  `phase` carries no CHECK (`face_settings.character`'s reason: a word a newer build writes must not stop an older build
  opening the file; the reader reads an unknown phase as unreadable). `tried` and `artifacts` are JSON arrays of what that
  call added. A NEW TABLE and ONE SEED ROW: an older build takes `db.ts` rule 3 and boots.
- `appendWorkStateEntry(db, row): { ok: true; id } | { ok: false; detail }`: the table's one writer, one INSERT.
- `workStateEntriesOf(db, sessionId, incarnation, runId | null): { ok: true; entries; unreadable } | { ok: false; detail }`:
  oldest first; a field whose JSON or phase does not narrow reads null and its entry counts in `unreadable`, never
  dropped silently and never a throw.
- `phaseOf(db, sessionId, runId): { ok: true; phase: WorkStatePhase | null } | { ok: false }`, exported for the turn-end
  follow-up: it folds the entries of the newest incarnation that wrote for that run (a run binds one worker), answers
  `phase: null` when none stands, and `{ ok: false }` when the read fails, so an unreadable store never folds into no
  phase.
- The row: `WORK_STATE_LANE = 'work-state'`, appended to `LANE_ARM_LANES` after `cap-adaptive`, its `LANE_ARM_TEXT.rows`
  entry, `LANE_ARM_SHADOW_LOGS` null (its record is the server log line; the three shadow measures are read by hand,
  D-9405), no gate, no confirm extra. Words: legend "Work state after a compaction"; shadow note "Sessions can record
  their work state, and the server logs the size of what it would print after a compaction. Nothing is printed and no
  card changes."; live note "After a compaction, a resume or a clear, each session is shown its own work state: its goal,
  phase, rejected approaches and artifacts, cut to fit. A coordinator's card carries it too."
- No prune in this wave: a busy session writes a few dozen rows a wave (§3.4). The note records the growth for a later
  sweep (D-9399).

- [ ] **Red first:** the writer writes one row with exactly the columns; the reader keys on all three parts (a row of
  another incarnation, of another run, or with `runId` NULL against a numbered run is not read); `runId IS NULL` matches
  NULL only; a malformed `tried` row and an unknown phase each read null and count in `unreadable`; `phaseOf` answers
  `null` with no entry and `{ ok: false }` on a closed database. The writers census: `appendWorkStateEntry` is the one SQL
  writer of the table (a text scan of `server/src`, in the area file of `single-definition/`).
- [ ] The migration case in `coord-db.test.ts`: the table exists, and `work-state` is seeded `shadow`.
- [ ] The row: known, after `cap-adaptive` in the card's order, ungated, no shadow log; only an exact `live` arms it; it
  refuses `live` while sign-in is dark, as every row does.
- [ ] Commit: `Collaboration section 3, task 2: the work state's table, one writer, one reader and its Shadow lanes row`.

**Mutation rows:** the reader drops the incarnation term (the reused-id case). `runId = ?` instead of `runId IS ?` (the
NULL case). A second INSERT site in another file (the writers census). `phaseOf` answers `phase: null` on a failed read
(the unreadable case). Drop the row from `LANE_ARM_LANES` (the card-order case). Seed it `live` (the seed case).

### Task 3: The verdict, the fold and the render (L1)

**Files:** Create `server/src/continuity/workState.ts`. Test `server/test/work-state-policy.test.ts` (new).

**Interfaces:**
- `workStateOf(entries, unreadable): WorkState`. Each entry sets only its own fields. `goal` takes the newest set value.
  `phase`, `reason` and `phaseAt` come TOGETHER from the newest entry whose phase reads (F12), so a rollback past a build
  that wrote a new phase word never pairs an older phase with a newer reason. `tried` appends, newest last, and keeps the
  last `WORK_STATE_TRIED_KEEP`. `artifacts` keep one pointer per label, the newest replacing the older (D-9396), and keep
  the newest `WORK_STATE_ARTIFACTS_KEEP` labels.
- `workStateVerdict(write, current, run): { ok: true; entry } | { ok: false; refusal; detail }`, in this order:
  - the body has no field, or a field of the wrong type: `bad-request`;
  - `phase` outside the list: `bad-phase`;
  - any field over its limit, or more than the per-call counts: `too-large` (413; detail names the field and its limit);
  - `phase` set and different from `current.phase`, and no non-blank `reason`: `phase-needs-reason`. The same phase with no
    reason is accepted; a `reason` with no `phase` is `bad-request`, because a reason belongs to a phase move (D-9406);
  - `run` reads `closed` (the session's newest bound run is terminal and none is open): `run-closed`.
- `workStatePrintable(state, run): boolean`: false when the phase is `done`, when the run is closed, or when the state is
  empty (no field ever set).
- `renderWorkState(state, facts, thread, maxBytes): string`: the hook's text, starting `WORK_STATE_PREFIX`, then the
  run's own facts (programme and wave) outside the fence, then one `untrustedBlock` (`coord/untrusted.ts`) holding the
  goal, the phase with its reason, the tried list, the artifacts and the thread note's next step and what it waits on.
  **The size (F14):** the text's cap is what is left of `maxBytes` after the head, the block's preface, the cut line and
  BOTH fences, each fence as long as the longest backtick run in the cut text plus one; after a cut the fences are
  measured again and the cap recomputed until the whole fits. The whole text never passes `maxBytes`.

- [ ] **Red first**, from §3.5:
  - a phase change with no reason: `phase-needs-reason`;
  - a call that sets only `phase` and `reason` leaves `goal`, `tried` and `artifacts` as they were;
  - an entry with an unknown phase and a reason, newer than a readable one: the fold shows the older phase with the
    older reason, and `unreadable` is 1;
  - the thirteenth rejected approach drops the oldest;
  - every session-written text is inside the fence, and a text holding three backticks gets a longer fence;
  - a seventeenth artifact label drops the oldest label; a repeated label replaces its pointer;
  - `done`, a closed run, and an empty state are not printable;
  - the render never passes 2048 bytes, measured on a state at every limit, with multi-byte text, and with a goal, a
    reason and a tried entry made wholly of backticks (300, 200 and 160 of them).
- [ ] Commit: `Collaboration section 3, task 3: the work state's verdict, fold and render`.

**Mutation rows:** the change test compares against `null` instead of the current phase (the same-phase case). The fold
keeps 13. The fold lets an entry with only `phase` clear `goal`. The fold takes `reason` from the newest entry with a
reason (the unknown-phase case). `workStatePrintable` ignores `done`. The render puts the goal outside the fence (a text
scan of the render's head). The cap leaves out the fences (the backtick case). The cap is not recomputed after the cut
(the longest-run-at-the-cut case).

### Task 4: The doors (L4)

**Files:** Create `server/src/continuity/workStateRoutes.ts` and `server/src/continuity/shadowSizeLog.ts`; register the
routes from `server.ts` beside `registerContinuityRoutes` (packet to 9518), with the read in `MASKED_GET_ROUTES`; the
anchor door logs through `shadowSizeLog.ts` (packet to 9527). Two EXEMPT rows in `server/src/auth/gate.ts` (packet to
9526) and the title count in `auth-gate.test.ts` (9521). The box-token census reads the new file as a lane source, its
count-word array grows past `one hundred and twenty-seven` and README's lane count words follow (9462, 9484); README's
auth paragraph names the GET as exempt-but-authenticated (9484). `overlord-other-lanes-census.test.ts` gains the POST's
`NOT_REFUSED` row (9487). The mask census's row for the GET (`secret-mask.test.ts`, 9521). Test
`server/test/work-state-route.test.ts` (new).

**Interfaces:**
- `WorkStateRouteDeps`, declared by this file (F8a): `coord`, `db`, `mailToken`, `authEnabled`, `sessionAuth(req)`,
  `attributeReader` (the `byUuid` variant, N4), `setterStamp`, `cardRegistry.childMark`, `masker`, `laneArmSetting`,
  `now`. `server.ts` passes what it already builds; `ContinuityRouteDeps` is not touched.
- `POST /api/sessions/:id/work-state { byId, byUuid, goal?, phase?, reason?, tried?, artifacts? }`, a box-token lane:
  1. the token in its own `onRequest` (`unauthenticated`);
  2. `byId` is the path's session (`not-owner`), and both ids match `IDENTITY_RE` (`bad-request`);
  3. attribution of `byUuid` against the registry (`deps.attributeReader`), its refusal passed through;
  4. the incarnation stamp (`deps.setterStamp`; absent or unmeasured is `unmeasured` 502: a row with no stamp holds no
     key);
  5. the binding: the child mark, `incarnationOfMark`, `bindingsOf(id).card(incarnation)`: the open run's id, or
     `closed` when the newest bound run is terminal and none is open, or none (a coordinator, the Overlord, a plain
     session); unreadable is `unmeasured`;
  6. the stored entries for the key (`workStateEntriesOf`), folded, then `workStateVerdict`;
  7. mask each text field with `deps.masker`, then `appendWorkStateEntry`; `202 { ok, id }`.
  Everything after the attribution is synchronous, as the note door's is. Not an Overlord door: like the hook report door,
  it serves the session's own bookkeeping (Q4). Its `NOT_REFUSED` row: `stays-open`, "a session keeps its own work state:
  the path's session must be the caller, then attribution".
- `GET /api/sessions/:id/work-state[?byId&byUuid][&form=hook]`, EXEMPT-BUT-AUTHENTICATED (the goals read's pattern):
  - sign-in armed and a live session: `200 WorkStateView` for any session (the console card); `form=hook` refused
    `bad-request`;
  - otherwise the box token, then the token arm's identity checks (`not-owner`, attribution), the path's own session only;
  - **sign-in dark (F8a):** a request naming `byId` takes the token arm and all its checks; a request naming no `byId`
    gets the console view, open, as every console read on `main` is while sign-in is dark;
  - `form=hook` (token arm only): row `work-state` not live (shadow, absent or unreadable): the door renders, logs the
    size once per distinct text through `shadowSizeLog.ts` (`ccrc-server: work-state shadow: …`), and answers
    `{ ok, part, dark: true }`. Live and printable: `{ ok, part, text }`. Live and not printable: `{ ok, part, empty: true }`.
  - The thread note: the caller's newest live `thread` note keyed to the session's open run (`liveNotes`): `note`; none:
    `none`; the notes unreadable: `unmeasured`. A session with no run gets `none`.
  - A closed run's console read: the GET reads the key of the newest bound run, with `printable: false` (F15).
- `shadowSizeLog.ts`: `shadowSizeLogger(label)` keeps the anchor door's dedupe (one line per distinct text hash, the same
  bound) as one helper; the anchor door's characterization (its existing log test) stays green unchanged.

- [ ] **Red first** (route test, in-memory store and fake registry, as `continuity-notes` tests build them; every case on
  a `.child` row and on a row without one, F7):
  - every refusal with its HTTP code (`phase-needs-reason` 400, `bad-phase` 400, `too-large` 413, `not-owner` 403,
    `run-closed` 409, `unmeasured` 502 for an absent stamp), `unauthenticated` 401 with no token, and a cookie alone
    refused on the POST;
  - a token-shaped string in `tried` is stored masked (§3.5), and so are `goal`, `reason` and an artifact's `ref`;
  - a worker's second wave (a new open run) reads an empty state (§3.5); a plain session with no run writes and reads
    under `runId` NULL;
  - a reused session id under a new incarnation reads empty;
  - the GET on the token arm for another session: `not-owner`; the console arm reads any session; sign-in dark with no
    `byId` reads the view, with `byId` takes the token arm;
  - `form=hook` shadow: `dark`, one log line for two identical reads, no `text` key; live: the text, under 2048 bytes;
    `done` or a closed run: `empty`; the row unreadable: `dark`;
  - the thread: a live note, none, and unreadable notes each give their own kind.
- [ ] Commit: `Collaboration section 3, task 4: the work-state doors`.

**Mutation rows:** skip the `not-owner` check (the other-session case). Answer `text` while shadow (the shadow case).
Read an unreadable row as live (the unreadable-row case). Skip the masker on `tried` (the token case). Key the read
without the run (the second-wave case). Accept a reason-less phase move (the verdict case, through the door). Log every
read, not once per text (the dedupe case). Serve the console view to a `byId` request while dark (the dark case).

### Task 5: A run's worker keeps a `thread` note keyed to its run

**Files:** Modify `server/src/continuity/noteKeys.ts` and `server/src/continuity/notes.ts`, and their callers in
`routes.ts` (packet to 9527) and `cardFacts.ts`. Test `server/test/continuity-notes-worker.test.ts` (new) beside the
existing notes tests.

**Interfaces:**
- `NoteKeysCoord` gains nothing new: `bindingsOf` and `run` are there. The reader takes the caller's binding incarnation
  (`incarnationOfMark` over the child mark the door reads), and the `run` reading gains
  `workedByCaller: () => boolean | 'unmeasured'`, a memoized thunk over `bindingsOf(caller).worker({ incarnation })`,
  read at most once per reader and only when it decides something. A run's reviewer is that review run's worker, so the
  same read covers it.
- `noteKeyFact(r, caller, kind)`, the kind REQUIRED (minor note): a `run` key is `live` when the caller claims it (as
  today, without reading `workedByCaller`); else, when `kind` is `thread`, `live` when the caller works it, `unmeasured`
  when that read fails; every other case is as today. The note door, the note list, the hand-over and the card pass the
  note's own kind.

- [ ] **Red first**, from §3.5, each on a `.child` row and on a row without one (F7):
  - a worker writes a `thread` note keyed to its own run: accepted;
  - a worker writes a `thread` note keyed to another run: refused `note-key-unknown`, as today;
  - a worker writes a `caution` note keyed to its own run: refused, as today (D-9397);
  - a reused session id under a new incarnation writes a note keyed to the old run: refused (the binding read is by
    incarnation);
  - a coordinator's notes keyed to the runs it claims behave exactly as before (the existing suite unchanged), and stay
    `live` when the worker read fails;
  - an unreadable worker binding answers `unmeasured`, never `live`, for a caller that does not claim the run.
- [ ] Commit: `Collaboration section 3, task 5: a run's worker keeps a thread note on its run`.

**Mutation rows:** `workedByCaller` read without the incarnation (the reused-id case). The worker arm ignores the kind
(the caution case). The worker arm reads `claimant()` (the own-run case). The claimed arm consults `workedByCaller` first
(the coordinator-stays-live case).

### Task 6: The continuity card carries the state when the row is Live

**Files:** `shared/continuity-card.ts` (`CardWorkState` and an OPTIONAL facts field), `server/src/continuity/cardFacts.ts`,
`server/src/continuity/card.ts`; `server.ts` wires the new dependency (in the 9518 packet). Tests: the card tests that pin
the render (`continuity-card*.test.ts`, extended; `continuity-card-render.test.ts` gains cases, its pinned shas unchanged).

**Interfaces:**
- `CardFacts.workState?: Fact<CardWorkState>`, optional (F3), with one reader, `cardWorkStateOf(facts)`, that reads an
  absent field as "no section" (the `card-messages-field-is-optional` convention, `shared/continuity-card.ts`). An absent
  field leaves `snapshotFactsJson`, the snapshot id and the rendered text exactly `main`'s.
- `CardFactsDeps` gains an optional, consumer-declared `workState?: (sessionId: string, incarnation: string, runId: number |
  null) => { ok: true; state: WorkState } | { ok: false }` over `workStateEntriesOf` and `workStateOf`, and
  `workStateLive?: () => boolean` over the row's read (an unreadable or absent row is `false`) (F15).
- The gatherer, in order: the row not live, or no `workState` dependency: the field is absent (Q1, ruled). The card's own
  incarnation read (`childReclaimGenerationRead`, the single read the card already makes): `absent` (no key could be
  written; the door refuses a stampless writer) gives an absent field; `unreadable` gives an `unmeasured` fact. The run:
  the open run the card's `card(incarnation)` read already answers, else `null`. A failed state read gives an
  `unmeasured` fact. A state that is not printable (`workStatePrintable`: empty, `done`, or its run closed) gives an
  absent field (F4).
- The renderers draw one section, "Work state", inside the card's untrusted block, after the notes, with the phase, its
  reason, the goal, the tried list and the artifacts; an `unmeasured` fact draws one unmeasured line, never an empty
  section.

- [ ] **Red first:**
  - with the row live, a coordinator's card after a renewal shows its phase, reason and tried list inside the block;
  - an unreadable store, and an unreadable incarnation, each give the unmeasured line;
  - with the row shadow, a session with a stored state gets `main`'s stored facts, snapshot id and rendered text (Q1);
  - an empty state, a `done` state and a closed run's state each give `main`'s stored facts, snapshot id and rendered
    text (F3, F4), and `continuity-card-render.test.ts`'s pinned shas for the coordinator, worker, reviewer and plain cards
    stay as they are.
- [ ] Commit: `Collaboration section 3, task 6: the continuity card carries the work state when the row is live`.

**Mutation rows:** render the state outside the block. Fold an unreadable read to an absent field. Make the field
required (the snapshot-id case). Ignore the row (the shadow case). Ignore `workStatePrintable` (the `done` case).

### Task 7: The client rows

**Files:** `ccd/ccrc-api`. Tests: `server/test/hook-plumbing-list.test.ts` (D-9349's `PENDING` empties),
`server/test/ccrc-api.test.ts` (the client rows equal `ROWS`, the row count 124 to 126),
`server/test/ccrc-api-closed.test.ts` (its count 124 to 126; the `appendLast` list gains `work-state.set`) and
`server/test/ccrc-api-work-state.test.ts` (new, the client against a stub server, as the note rows' tests run).

**Interfaces:**
- `[work-state.set]='POST|/api/sessions/{id}/work-state|yes|-'` and `[work-state.show]='GET|/api/sessions/{id}/work-state|yes|form'`.
- The note door's identity rule, extended to the two rows: a body or query that names `byId` or `byUuid` is refused
  unsent; the pane's pair is appended last; a bodyless `set` is refused (`no-body`).
- `work-state show --hook` asks `form=hook`. Both rows refuse `capability-missing`, unsent, when a current cap file omits
  `work-state-v1` (the timers rows' rule).
- The client has no child handling, so a `.child` and a plain pair would test the same path: the client cases run once,
  and the pairs live in Tasks 4, 5, 8 and 9 (F7, D-9408).

- [ ] **Red first:** the plumbing pin's pending case goes red the moment the rows exist; this task deletes `PENDING` and
  the case, so `work-state set` and `work-state show` are ordinary rows of the list. The client test: a body naming
  `byId` is refused unsent; a valid `set` sends the pair last; a bodyless `set` is refused `no-body`; `show --hook` sends
  `form=hook`; no cap word, no send.
- [ ] Commit: `Collaboration section 3, task 7: ccrc-api work-state set and show`.

**Mutation rows:** drop the identity splice for `work-state.set` (the attribution case). Drop the cap check (the
capability case). Drop the `no-body` refusal (the bodyless case). Drop `--hook`'s query word (the hook-form case).

### Task 8: The hook prints the state

**Files:** `ccd/session-hook.sh` (packet to 9527). Tests: `server/test/session-hook-collab-g.test.ts` (packet to 9527:
the slot's cases; G's exact slot-line regex and its "no client call" pin rewritten for the new line, F10), and
`server/test/session-hook.test.ts` (the spill pin).

**Interfaces:**
- Constants beside `ANCHOR_CARD_MAX_CHARS`: `HOOK_CONTEXT_MAX_CHARS=10000` (the spill, so far only prose and a test
  literal), `WORK_STATE_CARD_MAX_CHARS=2048`, `WORK_STATE_MIN_CHARS=256` and `WORK_STATE_CUT_LINE` (equal to the L0 copy,
  pinned by a test).
- `_hook_work_state_uncarded` (fix round 1, F1; was `_hook_work_state_role_ok`, which skipped every row without a
  `.child` on compact): 0 unless this start served the anchor (`$CARD_ANCHOR` set), whose card carries the state.
- `_hook_work_state_fetch`: `_hook_net_bound 4000 || return 0`, then one
  `_hook_timeout "$NET_B" "$HOME/.local/bin/ccrc-api" work-state show --hook` (a timeout sets `HOOK_NET_HUNG`, as the
  other reads do). Only an answer with `ok: true`, `part: "work-state"` and a `text` that starts `ccrc-work-state: ` is
  read (jq, the anchor's proof); `dark`, `empty`, any other answer and any failure set nothing. Sets `CARD_WORK_STATE`.
- **Order (F2):** the slot's line moves BELOW the line that calls `_hook_roster_card`, so the roster read is made first
  and a slow or hanging work-state door can only lose its own slot:
  `case "$src" in compact|resume|clear) { _hook_work_state_eligible && _hook_work_state_uncarded && _hook_server_cap work-state-v1 && _hook_work_state_fetch; } || true ;; esac`.
  The text still prints after the anchor.
- **The emitter's fifth argument under the spill (F1, ruled):** `_hook_emit_context` builds the other slots as today,
  then computes the room as `HOOK_CONTEXT_MAX_CHARS - 1 - (everything else it will print, the anchor and its newline
  included) - 1`. The slot's take is the smaller of the room and `WORK_STATE_CARD_MAX_CHARS`. Under `WORK_STATE_MIN_CHARS`
  the slot prints nothing; a text longer than its take prints `WORK_STATE_CUT_LINE` alone (fix round 1, F2: the text is
  fenced, and a cut in bash would drop its closing fence). The slot sits after the anchor and before the standing text, joined by newlines. The whole print
  stays under 10,000 characters for any input (D-9402). The arm's print condition includes `$CARD_WORK_STATE`.
- A researcher prints `{}` as today, before the emitter.

- [ ] **Red first**, in fixture HOMEs on a `.child` row and a plain row, with a stub client and a fixture cap file:
  - a `.child` row compacts with the stub answering a live text: the slot prints it, inside the SessionStart envelope,
    after the anchor (§3.5);
  - the role rule: a coordinator (no `.child`) on `compact` is not asked; on `resume` and on `clear` it is asked and
    prints; a worker (`.child`) is asked and prints on `compact`, `resume` and `clear` (F5);
  - the stub answers `dark` (row shadow): the stdout is byte-identical to `main`'s (§3.5's shadow case);
  - no cap word: the client is never started (G's case, kept);
  - the stub fails, hangs past its bound or prints a body without `part` or without the prefix: nothing prints, and the
    session starts normally (§3.5's unreachable case);
  - **the order:** a work-state stub that hangs leaves the roster card's stdout and its shadow log exactly what they are
    with no work-state stub; and with the anchor and roster reads taking their bounds, the work-state read is not started
    and the stdout is what the other slots made;
  - `startup` and `fork`: not asked; a subagent's event and the card kill switch: not asked;
  - **the spill:** with every other slot at its ceiling (9951 characters), the slot prints nothing and the whole stays
    under 10,000; with small slots, a 5000-character text prints exactly 2048 characters ending with the cut line; a text
    that fits prints whole with no cut line; the whole print is under 10,000 characters for each case;
  - `session-hook.test.ts`: main's 9951 sum and its under-10,000 assertion stay as they are, and a new case pins the
    emitter's worst case with the fifth argument under 10,000.
- [ ] Measure growth: the hook's net code lines against the merge base. The plan expects under 30; over 40, I mail the
  coordinator before passing it.
- [ ] Commit: `Collaboration section 3, task 8: the hook prints the work state when the row is live`.

**Mutation rows:** drop the `part` check (the old-server case). Print on `dark` (the shadow case). Run on `startup` (the
source case). Drop the role rule (the coordinator-on-compact case). Move the slot line back above the roster read (the
order case). Place the work state before the anchor (the anchor-order case). Drop the room computation (the spill case).
Drop the cut line (the 5000-character case). Drop the minimum (the full-slots case).

### Task 9: The server word, and the proof that shadow prints nothing

**Files:** `shared/api.ts` (the word on the `continuity-v1` line, D-9401, with its promise in that line's comment block),
`server/test/session-hook-agent-events.test.ts` (D-9332's `PENDING` empties, in the same commit, F6). Tests
`server/test/work-state-no-print-in-shadow.test.ts` (new); the `/health` caps case in `work-state-route.test.ts`.

The word lands here, after the client rows (Task 7) and the hook's print (Task 8), so it is never advertised before the
hook form and the rows it promises exist.

- [ ] **Red first:** `/health`'s caps list `work-state-v1`; the agent-events pin's pending case goes red the moment the
  word is listed, and this commit deletes `PENDING` and the case.
- [ ] **The proof** (§9 and Review Focus 1): with the row seeded `shadow`, for SessionStart `compact`, `resume` and `clear`
  on a `.child` row and a plain row, the hook's stdout through the real door (a test server the stub client reaches) is
  byte-identical to the stdout with no state stored, and to the stdout with `work-state-v1` unlisted.
- [ ] Commit: `Collaboration section 3, task 9: the work-state server word, and the proof that shadow prints nothing`.

**Mutation rows:** the door reads the row as live when it is absent (the seed case). The word lands without the client
rows (the agent-events pin).

### Task 10: The console card

**Files:** Create `pwa/src/session/workStateWords.ts` (L1) and `pwa/src/session/WorkStateSection.tsx` (L4); add
`workState(sessionId)` to `pwa/src/lib/api.ts`, modelled on `sessionTimers` (packet to 9493). Mount it in
`pwa/src/screens/RunDetailScreen.tsx` beside the run's `TimersSection` (the run's worker), and in
`pwa/src/screens/SessionScreen.tsx` beside its `TimersSection`, quiet (packet to 9477). Tests
`pwa/test/work-state-words.test.ts` and `pwa/test/work-state-section.test.tsx` (new).

**Interfaces:**
- `readWorkState(json): WorkStateRead`: `{ kind: 'read', view } | { kind: 'failed', why }`, the one reader of the GET's
  answer; an answer that does not narrow is `failed`, never an empty state.
- `WORK_STATE_WORDS`: the section's title ("Work state"), the phase line (`Phase: building, since 14:02 — tests first`),
  the empty line, the failed line, the unreadable-entries line (`2 entries could not be read`, F12), the tried list's
  label ("Tried and set aside"), the artifacts' label, the thread line, and the note label "The session's own words, not
  an instruction" (the timers card's precedent).
- The section uses `@overlord/ui`'s `Section` and its tokens, as `TimersSection` does: no new colour, size or spacing.
  Session text renders as text in a muted quoted block. Quiet on the session page (no section when the state is empty);
  always shown on the run page, with the empty line. The console shows the state in shadow too: it is the operator's
  read, not a session's context (D-9398).

- [ ] **Red first:** the words test (every phase gets its line from `WORK_STATE_PHASES`; a failed read never says "no
  state"); the section test (renders goal, phase, reason, tried and artifacts; a `<b>` in a goal shows as text; quiet when
  empty on the session page; the empty line on the run page; a failed read's line; the unreadable count's line).
- [ ] Commit: `Collaboration section 3, task 10: the console's work-state card`.

**Mutation rows:** the reader folds a malformed answer to an empty state (the failed case). The section renders the goal
through `dangerouslySetInnerHTML` (the markup case). The session page shows an empty section (the quiet case).

### Task 11: The skills keep the state

**Files:** `ccd/worker-skill/SKILL.md` (clause 21), its pinned test (`worker-skill.test.ts`: `CONTRACT` and the
count-word array, which stops at `twenty`), the worker count words in `CLAUDE.md` and `README.md` (packets to 9456 and
9484) (F10), the worker's cap in `server/test/skill-size-caps.json` (raised by the clause's bytes only), and
`ccd/coordinator-skill/references/wave-steps.md` (a short section, pointed to from step 1).

**Measured at the build:** a coordinator clause 25 would end the coordinator contract 17066 bytes into its SKILL.md, past
the 16,750-byte restore budget `skill-size-ratchet.test.ts` holds (a raise is the operator's decision). **Ruling A (the
coordinator, mail 51788):** no coordinator clause in this wave; the rule goes in a short section of the coordinator
reference file `wave-steps.md`, pointed to from step 1, and the budget stays as it is (D-9432).

**The worker clause** (one sentence, straight apostrophes, no double quotes):
- Worker 21: `Keep your work state with ccrc-api work-state set: the goal at the start of a wave, the phase with its reason whenever it changes, and each approach you set aside with why; keep your next step in a thread note keyed to your run (ccrc-api note add), because after a compaction these come back to you and the summary may not.`

**The coordinator's section** (`wave-steps.md`, "Keeping your own work state"): keep your own work state with
`ccrc-api work-state set` (the goal at the start of a programme's wave, the phase with its reason whenever it changes,
each approach set aside with why), and keep each run's next step in its thread note. It makes no claim about the turn
report (F11, ruled): the phase line there is the follow-up's (D-9409).

- [ ] **Red first:** the worker pin's `CONTRACT` gains its clause and its count word, so the test goes red until SKILL.md,
  the count array, `CLAUDE.md` and `README.md` carry it; the size ratchet stays green with the worker's cap raised by
  the clause's bytes and the coordinator's unchanged.
- [ ] Commit: `Collaboration section 3, task 11: the worker skill keeps the work state; the coordinator's rule in its steps`.

**Mutation rows:** none beyond the pins (a deleted clause is the pin's own red).

### Task 12: The task note, cost, publish

**Files:** `docs/superpowers/programs/overlord/collab-work-state.md` (new; the ledger is not edited).

- [ ] **The note** records: what is stored and where; each departure by number; the rollback consequence (an older server
  takes `db.ts` rule 3, ignores the table and the row, and answers 404 to the doors; the hook's cap file stops listing the
  word within 180 s, so the slot goes dark again); the shadow measures (§9: sessions keeping a state, from
  `work_state_entries`; print size, from the log line; re-attempted approaches, read by hand from the turn reports once
  section 2 lands; D-9405); the follow-up for the turn report's phase line (D-9409); the provisional migration slot; the
  harness line (none added).
- [ ] **Cost:** the hook cost measurement (`CCRC_PERF=1`, `session-hook.test.ts`) for SessionStart `compact` on a `.child`
  row and a plain row, before and after, with the row live and shadow; `startup` must not move.
- [ ] Run each touched suite through `ccrc test --`, plus `typecheck-tests`, the single-definition area files, `anchors`,
  `growth-check`, the census suites and the four whole-tree guards. A red `session-hook*` suite is re-run alone before it
  is called.
- [ ] Probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). If clean, push once. The draft
  PR stays a draft. Read the exact tip's job logs (GraphQL if REST answers 403) and code scanning. Then send `wave-done`.

### Fix round 1 (review 5129, call 3713)

Review 5129 read the branch at c3b3c74105 and confirmed fifteen findings. All fifteen are fixed in one round. A finding
that changes behaviour has a test that was measured red against c3b3c74105. A finding that pins code which was already
right has a test that was measured red against a mutant of that code.

| # | Fix | Test, and how it was shown red |
|---|---|---|
| F1 | `_hook_work_state_uncarded` replaces the role rule: the slot is skipped only when this start served the anchor, on any source (D-9404, corrected). | `session-hook-collab-g`: "the card or the slot, never both and never neither", plus the plain row with an anchor. Red at the tip. |
| F2 | An over-long text prints `WORK_STATE_CUT_LINE` alone and is never cut in bash, so the closing fence is never dropped. | `session-hook-collab-g`: a real `renderWorkState` text longer than the room (cut line, no fence), and a pin on the worst reachable room of 2096 characters. Red at the tip. **Corrected in wave 347 (review 5147 F1, F2):** 2096 was no reachable room (a child, which the case modelled, has no anchor and no roster card). The worst room is a non-child row on compact with no anchor served, its standing, compact and roster cards at their ceilings: 1548 characters at the emitter's ceiling for the roster card, 1612 through the roster builder, which asks for at most 1984 (fix round 1, review 5239 A6). The case now builds it from the hook's own constants, and a full state there prints the cut line, never nothing (D-9404). |
| F3 | The run page passes `runId`, and the section draws only that run's state. When the session has moved on, it says which run the session works now (`otherRunLine`). | `work-state-words` (`otherRunLine`), `work-state-section` (own run, later run, no run) and `work-state-mounts` (the run page). Red at the tip. |
| F4 | No code change: the wiring was right. | `work-state-server-wiring` (new, `buildServer`): in shadow the card draws no Work state section, it appears once the row is Live, and it is gone again in shadow. Red against `workStateLive: () => true`. |
| F5 | The fold runs in the store's id order; the sort is removed. | `work-state-policy` (folds in the order given) and `work-state-store` (after a backward clock step, `phaseOf` and the fold agree). Red at the tip. |
| F6 | A write of the same phase with no reason stores no phase, so the reason stays. | `work-state-policy` (a new describe) and `work-state-route` (the stored row is `null, null`). Red at the tip. |
| F7 | The call site's comment now says the word is advertised from landing and the read runs in shadow, where the door answers `dark`. The tighter bound was optional and is not taken: the read shares the anchor's and roster's exposure. | Wording only. |
| F8a | No code change. | `coordinator-skill`: the wave-steps section's first sentence and the step-1 pointer. Red against the pointer removed. |
| F8b | The clause-5 rewording stands and is recorded in the task note, section 9. | None. The size ratchet already pins the bytes. **Corrected in wave 347 (review 5147 F5):** the ratchet bounds only the file's size, so it never pinned these words. `worker-skill.test.ts` now pins the note verbatim (D-9484). |
| F9 | No code change. | Bad bodies added to `work-state-words`, a thread-note render to `work-state-section`, and in `work-state-mounts` one `createApi` path case and one mount per screen. Each of the six survivors was shown red as a mutant (below). |
| F10 | No code change. | `work-state-route`: a token-shaped artifact label under 60 bytes is stored masked. `work-state-server-wiring`: the production masker masks a goal and a label. Red against an unmasked label and against `masker: undefined` in the wiring. |
| F11 | The comment is now true. Each door reads the incarnation right after attribution, before its first measure, so no await sits between a measure and its write. The note POST reads it only when the note does not close. | Existing route suites, green. |
| F12 | `utf8Bytes` comes from `shared/utf8.ts` and `capUtf8` from `coord/redact.ts`. The local copy and `fenceLen` are deleted. | Existing suites, green. |
| F13 | The stale block in `auth-gate.test.ts` is deleted, and the two statements in `workStateWords.ts` are split onto their own lines. | None. |
| F14 | The reason is drawn in a quoted block under `reasonLabel`, and `phaseLine` holds the server's facts only. | `work-state-words` and `work-state-section`. Red at the tip. |
| F15 | No code change. | `work-state-policy`: with l0 to l15 standing, rewrite l0, then add l16. l1 is dropped and l0 is kept. Red against `artifacts.delete` removed. |

**Mutation rows (this round):**

| Mutant | Change | Killed by |
|---|---|---|
| M1 | `workStateLive: () => true` | F4's wiring case |
| M2 | Artifact label not masked | Two route cases and the wiring case |
| M3 | `masker: undefined` in the wiring | F10's wiring case |
| M4 | `artifacts.delete` removed | F15's fold case |
| M5a | wave-steps step-1 pointer removed | F8a's pin |
| M6 | Thread "Next step" block dropped | The section's thread-note case |
| M7 | Artifact-row check deleted | The words' malformed-body case |
| M8 | Thread-note field checks deleted | The words' malformed-body case |
| M9 | Reason and time checks deleted | The words' malformed-body case |
| M10 | Run-field checks deleted | The words' malformed-body case |
| M11 | API path changed | The `createApi` case |
| M12 | Session page mount removed | The session mount case |
| M13 | Run page mount removed | Both run-page mount cases |

**Slip:** for F3 and F14, the source was written before the test. Red was measured afterwards: the tip's three source
files were restored, the tests run red, and the fix applied again.

**Second slip, F14's block:** the reason's quoted block had the same shape as the thread's, and the console's markup
census refuses a block drawn twice. The round's first push, 84ef5e9b4f, was red on that census in CI; only the changed
console files had been run locally. Both blocks are now one `QuotedNote` in `WorkStateSection.tsx`, the census is green,
and the whole console suite was run in its three shards before the second push.

---

## Open questions, with the rulings

| # | Question | Ruling or recommendation |
|---|---|---|
| Q1 | **Does the continuity card's input wait for Live?** | **Ruled: yes.** In shadow the card draws nothing; Task 6 reads the row. The console card shows the state in both modes (D-9398). |
| Q2 | **Who logs the shadow size?** §3.3 says the hook slot logs it. | The door, as the anchor's door does, through the shared `shadowSizeLog.ts`. Departure D-9393. |
| Q3 | **A reused session id.** §3.2 keys by session and run. | Add the registry incarnation stamp to the key. Departure D-9394. |
| Q4 | **Is the POST an Overlord door?** | No, as §3.2 says ("attributed like the hook report door"). Its own routes file keeps it out of the Overlord doors census's fixed list; the other-lanes census classes it `stays-open`. |
| Q5 | **Which run is the session's?** | The open binding (`bindingsOf(id).card(incarnation).openRun`). Departure D-9395. |
| Q6 | **Artifacts: append or replace?** | One pointer per label, the newest wins; `tried` only appends. Departure D-9396. |
| Q7 | **A worker's note on its run: every kind, or `thread` only?** | `thread` only. Departure D-9397. |
| Q8 | **The console card.** | A Work state section on the run page and the session page (quiet). Departure D-9398. |
| Q9 | **The skill clauses: new or amended?** | A new worker clause 21, with the count words by packet. **Ruled A at the build:** no coordinator clause (the restore budget); the coordinator's rule is a section of `wave-steps.md` (D-9432). |
| Q10 | **Prune.** | None in this wave. Departure D-9399. |
| F1 | **The slot against the spill.** | **Ruled:** clip to the room under 10,000, never past 2 KiB, a cut line on a clipped slot. D-9402. |
| F5 | **Card and slot on a coordinator's compact.** | **Ruled:** role and source. D-9404. |
| F11 | **Who adds the phase line to the turn report.** | **Ruled:** a follow-up after both land, through a port the turn-end act declares. D-9409. |

## Departures

Each is defined below under its issued number.

## Deviations found

Issued at the go (call 3603) as one block, D-9393 to D-9410, allocated by this wave and defined here in the same act.

- **D-9393** — `work-state-shadow-logged-by-the-door`: §3.3 has the hook slot log the size it would print in shadow. The
  door logs it instead, once per distinct text, through `shadowSizeLog.ts`, which the anchor door now shares: the hook
  stays a reader and the measure sits where the arming decision is made.
- **D-9394** — `work-state-keyed-by-incarnation`: §3.2 keys the state by session and run. The key adds the registry
  incarnation stamp (`$REG/<id>.generation`), so a coordinator's state survives its renewals and a reused session id
  starts empty.
- **D-9395** — `work-state-run-from-the-open-binding`: the session's run is its open binding
  (`bindingsOf(id).card(incarnation).openRun`); `run-closed` is the newest bound run terminal with none open.
- **D-9396** — `work-state-artifacts-replace-by-label`: artifacts keep one pointer per label, the newest replacing the
  older; `tried` only appends.
- **D-9397** — `worker-note-is-thread-only`: a run's worker or reviewer may key only a `thread` note to its run; every
  other kind stays the claimant's.
- **D-9398** — `work-state-console-card`: §3.2 names no console surface. A Work state section on the run page and the
  session page (quiet), from `@overlord/ui` and a Words module; it shows the state in shadow too, as the operator's read.
- **D-9399** — `work-state-entries-not-pruned`: no prune in this wave; the note names a sweep for later.
- **D-9400** — `work-state-routes-own-file`: the two doors live in `workStateRoutes.ts`, registered from `server.ts`
  beside `registerContinuityRoutes`, for the module's size and because `continuity/routes.ts` is held by another wave
  (F9c, N2).
- **D-9401** — `work-state-cap-word-on-an-existing-line`: `work-state-v1` joins the `continuity-v1` line of
  `SERVER_CAP_MAP`, the growth cap's reason, as `overlord-readers-v1` did.
- **D-9402** — `work-state-hook-slot-under-the-spill-bound`: §3.4 says the slot prints up to 2 KiB. Main's 10,000-character
  spill bound wins: the slot takes the room left under it after every other slot, never more than 2048 characters, ends a
  clipped text with one line pointing to the whole state, and prints nothing under 256 characters of room (F1, ruled).
- **D-9403** — `work-state-read-shares-the-net-budget`: the slot's read takes what is left of the invocation's one budget,
  after the roster read, so on a slow server it may go unasked.
- **D-9404** — `work-state-slot-by-role-and-source`: §3.2 gives the long-lived roles their state through the card only. A
  coordinator (a row with no `.child`) gets the hook slot on `resume` and `clear`, where its card does not return; on
  `compact` the card carries it. Every other role gets the slot on all three (F5, ruled). **Corrected in fix round 1
  (review 5129, F1):** the card returns only where the anchor was served (the `anchor-slot` row Live), and the hook cannot
  tell a plain row from a coordinator, so the rule above skipped plain rows on compact and doubled a coordinator's state on
  resume and clear once both rows were Live. The slot is now skipped exactly when this start served the anchor, on any of
  the three sources; a child, never an anchor's reader, always gets it. **Corrected again in wave 347 (review 5147 F1,
  F3):** two side effects of that rule were written down nowhere. (1) The room: a non-child row on compact with no anchor
  served also draws the roster card, so its slot's room is 1548 characters at the emitter's ceiling for the roster card
  and 1612 through the roster builder, which asks for at most 1984 (fix round 1, review 5239 A6), not the door's 2048; a
  state longer than that prints the cut line, fence-safe, and no room is reserved (ruled, call 3844). (2) The Overlord:
  it reads its card at every start (its skill's clause 16), and the card draws the state whenever the `work-state` row is
  Live, so while `anchor-slot` was still shadow it got the state twice. The door's hook form now answers `carded` for the
  designated session (live, or its start pending on it), and the hook prints only a text, so the Overlord gets one copy
  in either order of arming, and the card still carries the state after a renewal. A designation that cannot be read
  prints the slot. **Corrected in fix round 1 of wave 347 (review 5239 F1, call 3914):** one copy holds for the Overlord,
  not for every role. A coordinator with a printable work state can be shown it twice on a resume or a clear while the
  `work-state` and `continuity` rows are Live and `anchor-slot` is shadow: the start mints a generation, the continuity
  walk nudges the coordinator to read its card, which draws the state, and the hook slot prints too, because no anchor
  was served. That doubling predates wave 347 and stays as a residual (call 3914). Both rows seed shadow, so on the
  shipped defaults a coordinator gets one copy; on compact, at startup and after a renewal it gets one. `carded` is not
  widened to coordinators: the hook cannot know a card read will follow, and with `continuity` in shadow none does, so a
  coordinator would get no copy. The row's Live note names the case.
- **D-9405** — `work-state-shadow-measured-by-hand`: the row's shadow log is null, as the anchor, ask-class and
  cap-adaptive rows' are; §9's three shadow measures are read by hand (the table, the log line, and the turn reports once
  section 2 lands) (N1).
- **D-9406** — `work-state-reason-needs-a-phase`: a `reason` with no `phase` is refused `bad-request`; a reason belongs to
  a phase move (N1).
- **D-9407** — `work-state-refusal-statuses`: the HTTP statuses (`too-large` 413 as the shared word answers, the two new
  words 400) and the `unavailable` and `unmeasured` answers are this plan's, not the spec's (N1, F13).
- **D-9408** — `work-state-client-rows-not-paired`: §1.1 asks each gain to be tested on a `.child` row and a plain row.
  The client rows cannot tell the two apart (`ccd/ccrc-api` has no child handling), so their cases run once; the pairs
  are in the door, note-key and hook tasks (F7).
- **D-9409** — `work-state-phase-line-is-a-follow-up`: §2.2 has the turn report name the phase. Neither this wave nor the
  turn-end wave adds the line; this wave exports `phaseOf`, and a follow-up after both land adds it through a port the
  turn-end act declares (ticket `collab-turn-end-phase-line`). The coordinator's work-state section makes no claim about
  it (F11, ruled).
- **D-9410** — `work-state-no-plan-path`: §3.2 shows the run's plan path beside the state; no run row carries one, so the
  view and the render show the programme and wave only (F14).
- **D-9432** — `coordinator-work-state-rule-in-its-steps`: §3.2 gives the coordinator skill one clause. A clause 25 would
  end the coordinator contract past the 16,750-byte restore budget, which only the operator may raise, so the rule is a
  short section of `ccd/coordinator-skill/references/wave-steps.md`, pointed to from step 1 (ruling A, the coordinator,
  mail 51788; issued at the build).
- **D-9484** — `worker-skill-clause-5-note-shortened`: to fit clause 21 under the worker skill's size ratchet, fix round 1
  shortened the note that says why clause 5 is not a style preference: "a session gone quiet" became "a quiet session"
  and "neither parent nor" became "no parent or". The meaning is unchanged. `worker-skill.test.ts` pins the note's new words
  verbatim, since the ratchet bounds only the file's size (wave 347, review 5147 F5; issued by call 3844).
