# Collaboration section 3: a typed work state per session — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief, first sentence.

**Goal:** Each session keeps a small typed work state: its goal, a phase with the reason it changed, the approaches it
tried and rejected, and its artifacts. The server holds it in one append-only table with one writer, folds it in one pure
function, and puts it back after a compaction or a renewal: through the continuity card for the long-lived roles, and
through G's work-state slot in the session hook for every other role, children included. A run's own worker or reviewer
may keep its next step in a `thread` note keyed to its run. The console shows the state on the session and run pages.
Everything ships behind a new Shadow lanes row, `work-state`, seeded `shadow`: in shadow the door takes writes and the
hook prints nothing.

**Architecture:** One new fact in the **continuity** context (C3), with one owner per piece:

| Ring | File | What it holds |
|---|---|---|
| L0 | `shared/work-state.ts` (new) | the phase list, the limits, the refusal words, the wire of a write and of a view, the hook answer's prefix |
| L0 | `shared/lane-arm.ts` | the `work-state` row: its name, its place in the card's order, its words |
| L0 | `shared/api.ts` | the server word `work-state-v1` (on an existing line: the file's growth cap) |
| L1 | `server/src/continuity/workState.ts` (new) | `workStateVerdict` (a write's refusals), `workStateOf` (the fold), `workStatePrintable`, `renderWorkState` |
| L1 | `server/src/continuity/notes.ts` | `noteKeyFact` takes the note's kind: a run's own worker holds a live key for a `thread` note |
| L3 | `server/src/continuity/workStateStore.ts` (new) | the table's one writer (`appendWorkStateEntry`) and one reader (`workStateEntriesOf`), over `coord.db` |
| L3 | `server/src/continuity/noteKeys.ts` | the run key's reading gains `workedByCaller`, read through `bindingsOf(caller).worker({ incarnation })` |
| L3 | `server/src/continuity/cardFacts.ts` | the card's gatherer reads the session's state (one more `Fact`) |
| L1 | `server/src/continuity/card.ts` | the card renders the state inside its untrusted block |
| L4 | `server/src/continuity/workStateRoutes.ts` (new) | `POST` and `GET /api/sessions/:id/work-state`, registered from `registerContinuityRoutes` |
| — | `server/src/coord/schema.ts` | one migration: `work_state_entries` and the `work-state` seed row |
| edge | `ccd/ccrc-api` | `work-state set` and `work-state show`, attributed to the pane |
| edge | `ccd/session-hook.sh` | G's slot fetches and prints (`_hook_work_state_fetch`), the emitter's fifth argument |
| L1 | `pwa/src/session/workStateWords.ts` (new) | the console card's words and its read of the view |
| L4 | `pwa/src/session/WorkStateSection.tsx` (new) | the console card, on the run page and the session page |
| skills | `ccd/worker-skill/SKILL.md`, `ccd/coordinator-skill/SKILL.md` | one clause each: keep the state |

No new lane, poller or timer: the state is written by the session and read on demand. Decide in L1, act in L4: the door
measures (attribution, incarnation, binding, the stored entries) and asks `workStateVerdict`; the GET asks
`workStatePrintable` and `renderWorkState`; the hook decides nothing about the text.

**Tech Stack:** TypeScript (server, shared, PWA with `@overlord/ui`), bash and jq (`ccd/session-hook.sh`,
`ccd/ccrc-api`), vitest; hook tests in fixture HOMEs through `makeCcdHarness`.

**Spec:** `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md`, section 3 (3.1 to 3.5), section 1.1's
child table, section 8 (what G left for this wave) and section 9 (tests, and what is measured in shadow). Programme
overlord, wave 337, run 5068. Built on G (#4241), which landed the slot's eligibility (`_hook_work_state_eligible`) and
its capability ask (`_hook_server_cap work-state-v1`, D-9332), and the plumbing pin's pending pair (D-9349).

**Measured on `main` at `2ecbd81407`** (shipped source governs over the spec's anchors):

- G's slot: `ccd/session-hook.sh`, in the SessionStart arm after the anchor slot,
  `case "$src" in compact|resume|clear) { _hook_work_state_eligible && _hook_server_cap work-state-v1; } || true ;; esac`.
  No server lists `work-state-v1` (`SERVER_CAP_MAP`, `shared/api.ts`), so it is dark.
- The emitter: `_hook_emit_context <standing> <compact> <roster> <anchor>`; the anchor goes first under
  `ANCHOR_CARD_MAX_CHARS`, and `session-hook.test.ts` pins the sum `1500 + 1 + 2400 + 1 + 4000 + 1 + 2048`.
- The network budget: `HOOK_NET_BUDGET_MS=8000`, one deadline for every read of one invocation (`_hook_net_bound`).
- The anchor door is this design's precedent for a shadow slot: `GET /api/sessions/:id/card?part=anchor` renders, logs
  the size while `anchor-slot` is shadow (`logShadowAnchor`, deduplicated by hash), and answers `{ dark: true }`; the hook
  reads only an answer naming its `part` and a text with its prefix.
- The note door: a `run` key is `live` only for a run the caller claims (`noteKeys.ts`, `claimedRuns`, through
  `bindingsOf(caller).claimant()`); `noteKeyFact(r, caller)` has no kind. The door's identity is the path's session and
  `byUuid`; the gate row `notes-write` (`overlordDoors.ts`) serves every non-Overlord caller in the hook's group.
- A caller's binding incarnation is `incarnationOfMark(coord, id, childMark)` (`coord/runWire.ts`), from the registry's
  child mark, which the continuity routes already read (`deps.cardRegistry.childMark`).
- A session's current run: `bindingsOf(id).card(incarnation)` answers `{ run, openRun }` (`sessionRunRead`).
- The registry incarnation stamp: `deps.setterStamp(id)` (`$REG/<id>.generation`, two agreeing reads), which the timer door
  records.
- The last migration is 161 (`overlord_autostart.failedItemId`). This wave's is the next positional slot.
- Shadow lanes rows: `LANE_ARM_LANES` ends `ask-class`, `cap-adaptive`. A row is a name, its words in `LANE_ARM_TEXT.rows`,
  its `LANE_ARM_SHADOW_LOGS` entry, and a seed row in a migration (#4244 is the pattern).
- Growth: `ccd/session-hook.sh`, `server/src/coord/schema.ts` and `server/src/coord/store.ts` are over 3,000 lines and
  checked at 40 net code lines a PR; `shared/api.ts` has a cap (`growth-caps/shared-api-ts.json`, 5140). So the new code
  goes in new files, and `store.ts` is not touched (the store module takes `coord.db`, as `hookReportStore.ts` does).

## Global Constraints

- Shadow first (§3.3). In shadow the door accepts writes and the GET answers the session its own state, but the hook's
  slot prints nothing: the hook form answers `dark`, and the door logs the size it would have served. The card's input
  and the console card are reads of the session's own writes and change no other session's view; they show in both modes.
  **Open question Q1** asks whether the card's input waits for Live too.
- One writer: `appendWorkStateEntry` is the only SQL that writes `work_state_entries`, called only from the POST door. No
  server lane writes a field (§3.2).
- A phase moves only with its reason in the same entry (§3.2). A reader never sees a phase change without its reason.
- Each entry holds only the fields its call set; the state is the fold (`workStateOf`).
- The key is the session, its registry incarnation and its run (NULL when it has none). A new wave is a new run and starts
  empty (§3.2). A reused session id starts empty (D-TBD `work-state-keyed-by-incarnation`).
- The next step has one home: the `thread` note (§3.2, C5). The state has no `next` field.
- Text is masked at write with the egress masker (`deps.masker`), and every reader puts it inside an untrusted block.
- The hook only asks and prints what the door rendered, cut at 2 KiB (§3.2). It decides nothing about the text, makes one
  bounded read inside the invocation's one budget, and prints nothing on any failure.
- A child gains exactly what §1.1 lists for this section, and no read of another session's data. Every hook case runs on a
  `.child` fixture row and on a row without one (§1.1, §9).
- Every test and typecheck runs through `ccrc test -- <command>`.
- Public repository: no private name, host, path, account or tracker id anywhere.
- No new harness dependence: the slot reads SessionStart's `source` and prints context, both already used (§3.2).

## Review Focus

1. **Nothing changes until Live.** With the row shadow, a SessionStart's stdout is byte-identical to `main`'s for every
   source, on a `.child` row and a plain row, whether or not the server advertises `work-state-v1` (Task 9).
2. **A hook newer than its server, and the reverse.** A server that does not advertise `work-state-v1` is never asked
   (G's gate). An older server that is asked anyway (a stale cap file) answers a route it does not know with a 404; the
   proof (`part`, prefix) reads that as no answer, and nothing prints.
3. **A worker's note key widens by one rule only.** Only a `thread` note, only for a run whose worker or reviewer binding
   holds the caller's incarnation (§3.5's three note cases). A `caution` note keyed to the same run stays `not-yours`.
4. **Another session's state.** Neither door answers or writes another session's state on the token arm: the path's
   session must be the caller (`not-owner`), then attribution. The console arm reads any session's state with a signed-in
   session, as the timers read does.
5. **Masking and the fence.** Masked at write; every reader (the card, the hook text, the console) treats it as data.
   The console renders it as text (React escapes), never as markup.
6. **Cost at SessionStart.** One read on `compact`, `resume` and `clear` only, never `startup`; bounded by the shared 8 s
   budget, so on a slow server the slot may go unasked, never wait longer (Task 9 measures).

---

## Files and claims

| Path | Change | Held now |
|---|---|---|
| `shared/work-state.ts` (new) | vocabulary | new |
| `server/src/continuity/workState.ts` (new) | verdict, fold, render | new |
| `server/src/continuity/workStateStore.ts` (new) | one writer, one reader | new |
| `server/src/continuity/workStateRoutes.ts` (new) | the two doors | new |
| `server/src/continuity/routes.ts` | registers the work-state routes (one line) | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/src/continuity/noteKeys.ts`, `notes.ts` | the worker's `thread` key | free |
| `server/src/continuity/cardFacts.ts`, `card.ts`, `shared/continuity-card.ts` | the card's input | free |
| `server/src/coord/schema.ts` | one migration | **claim 9512, ccrc-pwa-linear-hier-auto-rollout** |
| `shared/lane-arm.ts` | the `work-state` row | **claim 9475, ccrc-pwa-kit-flows-engine-live-b** |
| `shared/api.ts` | `work-state-v1` | free |
| `server/src/auth/gate.ts` | two EXEMPT rows | **claim 9526, ccrc-pwa-docs-ip-m1-w103** |
| `server/src/server.ts` | `MASKED_GET_ROUTES` gains the read, if the mask census asks (Task 4 measures) | **claim 9518, ccrc-pwa-overlord-w2r-rows-switch** |
| `ccd/ccrc-api` | two rows, identity splice | free |
| `ccd/session-hook.sh` | the slot's fetch and print, the emitter's fifth argument | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `ccd/worker-skill/SKILL.md`, `ccd/coordinator-skill/SKILL.md` | one clause each | free |
| `CLAUDE.md`, `README.md` | the two clause counts in prose (pinned by the skill tests) | **claims 9456 (kit-flows-engine-live-b) and 9484 (w2r-rows-switch)** |
| `pwa/src/session/workStateWords.ts`, `WorkStateSection.tsx` (new) | the console card | new |
| `pwa/src/screens/RunDetailScreen.tsx` | mounts the card for the run's worker | free |
| `pwa/src/screens/SessionScreen.tsx` | mounts the card, quiet | **claim 9477, ccrc-pwa-polish-browser-more-232** |
| `server/test/session-hook-collab-g.test.ts` | the slot's cases (Task 8) | **claim 9527, ccrc-pwa-overlord-collab-turn-end** |
| `server/test/work-state-*.test.ts` (new), `server/test/continuity-notes*.test.ts`, `server/test/session-hook.test.ts`, `server/test/hook-plumbing-list.test.ts`, `server/test/worker-skill.test.ts`, `server/test/coordinator-skill.test.ts`, `server/test/overlord-board.test.ts`, `pwa/test/work-state-*.test.ts(x)` (new), `pwa/test/shadow-lanes-section.test.tsx` | tests | free or new |
| `server/test/coord-db.test.ts`, `limit-samples-store.test.ts`, `run-close-switch.test.ts` | the migration count | **claim 9457, linear-hier-auto-rollout** |
| `server/test/lane-arm-route.test.ts`, `overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` | the row list | **claim 9475, kit-flows-engine-live-b** |
| `server/test/continuity-generations-store.test.ts` | the row list | **claim 9468, kit-flows-engine-live-b** |
| `server/test/box-token-census.test.ts`, `overlord-doors-census.test.ts` | the new routes file as a lane source | **claim 9462, w2r-rows-switch** |
| `server/test/secret-mask.test.ts`, `auth-gate.test.ts` | the gate rows, the mask census | **claim 9521, docs-ip-m1-w103** |
| `docs/superpowers/programs/overlord/collab-work-state.md` (new) | the task note | new |

**Claims and peer packets.** Every free path above is held under claim 9530, taken when this plan was written. The
turn-end wave (section 2, run 5067) already held `ccd/session-hook.sh`, `server/src/continuity/routes.ts` and
`server/test/session-hook-collab-g.test.ts` (claim 9527). For each held path I send its holder one unified diff for each
round, against the named `origin/main` sha, before the edit lands on my branch, and copy no one. If a claim is released
first, I claim the file and edit directly. The hook edit is small and confined to the SessionStart arm and the emitter
(Task 8), and the routes edit is one registration line, so each packet is short. The four history gate-code files are
not touched.

**The siblings.** Section 2's turn-end body names the work state's phase (§2.2). It reads it through this wave's one
reader (`workStateEntriesOf`, then `workStateOf`), exported for it; I mail its worker the interface when this plan is
pushed. Both siblings also add a Shadow lanes row and a migration: the three rows and slots are positional, and whoever
lands later renumbers (the comment on each entry says so, as #4244's does).

---

### Task 1: The vocabulary (L0)

**Files:** Create `shared/work-state.ts`. Test `server/test/work-state-vocab.test.ts` (new); one row each in the
single-definition area file for derived lists.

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
  tried: { what; why; at }[]; artifacts: { label; ref; at }[]; updatedAt: number | null }`.
- `WORK_STATE_REFUSAL_MAP`: `phase-needs-reason`, `bad-phase`, `too-large`, `not-owner`, `run-closed`, plus the door's
  shared `bad-request`, `unmeasured`, `unavailable`.
- `WorkStateView` (the GET's JSON): `{ sessionId; run: { id; program; wave; planPath } | null; state: WorkState;
  thread: { next: string; waitsOn: string } | null; printable: boolean }`.
- `WORK_STATE_HOOK_PART = 'work-state'`, `WORK_STATE_PREFIX = 'ccrc-work-state: '`, and the hook answer
  `{ ok, part, dark } | { ok, part, empty } | { ok, part, text }`.
- `shared/work-state.ts` imports nothing (L0; the PWA bundles it).

- [ ] **Red first.** The vocabulary test: every phase has a line; the limits are the numbers above; `isWorkStatePhase`
  takes only the eight; the file has no `import` (L0 rule). The single-definition row: the phase words appear as literals
  in no other source file (the PWA reads `WORK_STATE_PHASES`).
- [ ] Commit: `Collaboration section 3, task 1: the work state's vocabulary`.

**Mutation rows:** drop `blocked` from the map (the eight-words case). Raise `WORK_STATE_TRIED_KEEP` to 13 (the limits
case).

### Task 2: The table, its one writer and its one reader (L3)

**Files:** Modify `server/src/coord/schema.ts` (by peer packet to claim 9512). Create
`server/src/continuity/workStateStore.ts`. Test `server/test/work-state-store.test.ts` (new); the migration-count lines
in `coord-db.test.ts`, `limit-samples-store.test.ts` and `run-close-switch.test.ts` (by packet to claim 9457).

**Interfaces:**
- Migration, the next positional slot (162 on `main` at `2ecbd81407`; the comment carries the re-measure line):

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
  opening the file; the reader reads an unknown phase as no phase). `tried` and `artifacts` are JSON arrays of what that
  call added. A NEW TABLE and ONE SEED ROW: an older build takes `db.ts` rule 3 and boots.
- `appendWorkStateEntry(db, row): { ok: true; id } | { ok: false; detail }`: the table's one writer, one INSERT.
- `workStateEntriesOf(db, sessionId, incarnation, runId | null): { ok: true; entries } | { ok: false; detail }`: oldest
  first; a row whose JSON or phase does not narrow is kept with that field null and counted in `unreadable`, never
  dropped silently and never a throw.
- No prune in this wave: a busy session writes a few dozen rows a wave (§3.4). The note records the growth for a later
  sweep (departure `work-state-entries-not-pruned`).

- [ ] **Red first:** the writer writes one row with exactly the columns; the reader keys on all three parts (a row of
  another incarnation, of another run, or with `runId` NULL against a numbered run is not read); `runId IS NULL` matches
  NULL only; a malformed `tried` row reads with `tried: null` and `unreadable: 1`. The writers census: `appendWorkStateEntry`
  is the one SQL writer of the table (a text scan of `server/src`, in the area file of `single-definition/`).
- [ ] The migration case in `coord-db.test.ts`: the table exists, and `work-state` is seeded `shadow`.
- [ ] Commit: `Collaboration section 3, task 2: the work state's table, one writer and one reader`.

**Mutation rows:** the reader drops the incarnation term (the reused-id case goes red). `runId = ?` instead of
`runId IS ?` (the NULL case). A second INSERT site in another file (the writers census).

### Task 3: The verdict, the fold and the render (L1)

**Files:** Create `server/src/continuity/workState.ts`. Test `server/test/work-state-policy.test.ts` (new).

**Interfaces:**
- `workStateOf(entries): WorkState`. Each entry sets only its own fields. `goal`, `phase` and `reason` take the newest set
  value; `phaseAt` is that entry's `at`. `tried` appends, newest last, and keeps the last `WORK_STATE_TRIED_KEEP`.
  `artifacts` keep one pointer per label, the newest replacing the older (departure `work-state-artifacts-replace-by-label`),
  and keep the newest `WORK_STATE_ARTIFACTS_KEEP` labels.
- `workStateVerdict(write, current, run): { ok: true; entry } | { ok: false; refusal; detail }`, in this order:
  - the body has no field, or a field of the wrong type: `bad-request`;
  - `phase` outside the list: `bad-phase`;
  - any field over its limit, or more than the per-call counts: `too-large` (detail names the field and its limit);
  - `phase` set and different from `current.phase`, and no non-blank `reason`: `phase-needs-reason`. The same phase with no
    reason is accepted; a `reason` with no `phase` is `bad-request` (a reason belongs to a phase move);
  - `run` reads `closed` (the session's newest bound run is terminal and none is open): `run-closed`.
- `workStatePrintable(state, run): boolean`: false when the phase is `done`, when the run is closed, or when the state is
  empty (no field ever set).
- `renderWorkState(state, facts, thread, maxBytes, mask): string`: the hook's text, starting `WORK_STATE_PREFIX`, then the
  run's own facts (programme, wave, plan path) outside the fence, then one `untrustedBlock` (`coord/untrusted.ts`) holding
  the goal, the phase with its reason, the tried list, the artifacts and the thread note's next step and what it waits on.
  The whole text fits `maxBytes` (`WORK_STATE_HOOK_MAX_BYTES`): the block's cap is what is left after the head, so the cut
  line names the GET as where the full state is.

- [ ] **Red first**, from §3.5:
  - a phase change with no reason: `phase-needs-reason`;
  - a call that sets only `phase` and `reason` leaves `goal`, `tried` and `artifacts` as they were;
  - the thirteenth rejected approach drops the oldest;
  - a token-shaped string is masked by the door, not here (Task 4); here, the render puts every session-written text inside
    the fence, and a text holding three backticks gets a longer fence;
  - a seventeenth artifact label drops the oldest label; a repeated label replaces its pointer;
  - `done`, a closed run, and an empty state are not printable;
  - the render never passes 2048 bytes, measured on a state at every limit, with multi-byte text.
- [ ] Commit: `Collaboration section 3, task 3: the work state's verdict, fold and render`.

**Mutation rows:** the change test compares against `null` instead of the current phase (the same-phase case). The fold
keeps 13. The fold lets an entry with only `phase` clear `goal`. `workStatePrintable` ignores `done`. The render puts the
goal outside the fence (a text scan of the render's head).

### Task 4: The doors (L4)

**Files:** Create `server/src/continuity/workStateRoutes.ts`; register it from `registerContinuityRoutes`
(`server/src/continuity/routes.ts`). Add the server word to `shared/api.ts` (on the `continuity-v1` line, the growth cap's
reason, with its promise in that line's comment block). Add two EXEMPT rows in `server/src/auth/gate.ts` (packet to 9526).
The census tests take the new file as a lane source of its own (packets to 9462). Test
`server/test/work-state-route.test.ts` (new).

**Interfaces:**
- `POST /api/sessions/:id/work-state { byId, byUuid, goal?, phase?, reason?, tried?, artifacts? }`, a box-token lane:
  1. the token in its own `onRequest` (`unauthenticated`);
  2. `byId` is the path's session (`not-owner`), and both ids match `IDENTITY_RE` (`bad-request`);
  3. attribution of `byUuid` against the registry (`deps.attribute`), its refusal passed through;
  4. the incarnation stamp (`deps.setterStamp`; unmeasured is `unmeasured` 502);
  5. the binding: the child mark, `incarnationOfMark`, `bindingsOf(id).card(incarnation)`: the open run's id, or
     `closed` when the newest bound run is terminal and none is open, or none (a coordinator, the Overlord, a plain
     session); unreadable is `unmeasured`;
  6. the stored entries for the key (`workStateEntriesOf`), folded, then `workStateVerdict`;
  7. mask each text field with `deps.masker`, then `appendWorkStateEntry`; `202 { ok, id }`.
  Everything after the attribution is synchronous, as the note door's is. Not an Overlord door: like the hook report door,
  it serves the session's own bookkeeping (Q4).
- `GET /api/sessions/:id/work-state[?byId&byUuid][&form=hook]`, dual credential (the goals read's pattern):
  - a live console session: `200 WorkStateView` for any session (the console card), `form=hook` refused `bad-request`;
  - otherwise the box token, then the token arm's identity checks (`not-owner`, attribution), the path's own session only;
  - `form=hook`: the hook answer. Row `work-state` shadow: the door renders, logs the size once per distinct text
    (`ccrc-server: work-state shadow: …`, the anchor's dedupe), and answers `{ ok, part, dark: true }`. Live and printable:
    `{ ok, part, text }`. Live and not printable: `{ ok, part, empty: true }`.
  - The thread note: the caller's newest live `thread` note keyed to the session's open run (`liveNotes`), else none. A
    coordinator's or the Overlord's next step stays on their card; the hook text names no note for a session with no run.
- `work-state-v1`: this server answers both doors and the hook form as above. Added by this change, cut after the hook
  answer and the client rows.

- [ ] **Red first** (route test, in-memory store and fake registry, as `continuity-notes` tests build them):
  - every refusal of §3.3 with its HTTP code (`phase-needs-reason` 400, `bad-phase` 400, `too-large` 400, `not-owner` 403,
    `run-closed` 409), `unauthenticated` 401 with no token, and a cookie alone refused on the POST;
  - a token-shaped string in `tried` is stored masked (§3.5), and so are `goal`, `reason` and an artifact's `ref`;
  - a worker's second wave (a new open run) reads an empty state (§3.5);
  - a reused session id under a new incarnation reads empty;
  - the GET on the token arm for another session: `not-owner`; the console arm reads any session;
  - `form=hook` shadow: `dark`, one log line for two identical reads, no `text` key; live: the text, under 2048 bytes;
    `done` or a closed run: `empty`;
  - the server word is listed in `/health`'s caps.
- [ ] Measure the mask census: if `secret-mask.test.ts` requires every GET that serves session text to be in
  `MASKED_GET_ROUTES`, add the read there (packet to 9518) and the census line (packet to 9521); if the census exempts a
  route whose text is masked at write, record that reading in the note.
- [ ] Commit: `Collaboration section 3, task 4: the work-state doors`.

**Mutation rows:** skip the `not-owner` check (the other-session case). Answer `text` while shadow (the shadow case).
Skip the masker on `tried` (the token case). Key the read without the run (the second-wave case). Accept a reason-less
phase move (the verdict case, through the door).

### Task 5: A run's worker keeps a `thread` note keyed to its run

**Files:** Modify `server/src/continuity/noteKeys.ts` and `server/src/continuity/notes.ts`, and their callers in
`routes.ts` and `cardFacts.ts`. Test `server/test/continuity-notes-worker.test.ts` (new) beside the existing notes tests.

**Interfaces:**
- `NoteKeysCoord` gains nothing new: `bindingsOf` and `run` are there. The reader takes the caller's binding incarnation
  (`incarnationOfMark` over the child mark the door reads), and the `run` reading gains
  `workedByCaller: boolean | 'unmeasured'`, from `bindingsOf(caller).worker({ incarnation })`, read once per reader.
  A run's reviewer is that review run's worker, so the same read covers it.
- `noteKeyFact(r, caller, kind?)`: a `run` key is `live` when the caller claims it (as today), or when the caller works it
  and `kind` is `thread`. Every other case is as today. The card and the note list pass the note's own kind.

- [ ] **Red first**, from §3.5:
  - a worker writes a `thread` note keyed to its own run: accepted;
  - a worker writes a `thread` note keyed to another run: refused `note-key-unknown`, as today;
  - a worker writes a `caution` note keyed to its own run: refused, as today (departure `worker-note-is-thread-only`);
  - a reused session id under a new incarnation writes a note keyed to the old run: refused (the binding read is by
    incarnation);
  - a coordinator's notes keyed to the runs it claims behave exactly as before (the existing suite unchanged);
  - an unreadable binding answers `unmeasured`, never `live`.
- [ ] Commit: `Collaboration section 3, task 5: a run's worker keeps a thread note on its run`.

**Mutation rows:** `workedByCaller` read without the incarnation (the reused-id case). The worker arm ignores the kind
(the caution case). The worker arm reads `claimant()` (the own-run case).

### Task 6: The continuity card carries the state (long-lived roles)

**Files:** `shared/continuity-card.ts` (a `CardWorkState` and the facts field), `server/src/continuity/cardFacts.ts`,
`server/src/continuity/card.ts`. Test: the card tests that pin the render (`continuity-card*.test.ts`, extended).

**Interfaces:** `CardFacts.workState: Fact<WorkState | null>`, gathered with the key the door uses (incarnation stamp and
open run). The renderers draw one section, "Work state", inside the card's untrusted block, after the notes, with the
phase, its reason, the goal, the tried list and the artifacts. An unreadable read is an `unmeasured` line, never an empty
section. An empty state draws nothing.

- [ ] **Red first:** a coordinator's card after a renewal shows its phase, reason and tried list inside the block; an
  unreadable store gives the unmeasured line; an empty state adds no line and leaves the card's hash as `main`'s for the
  same facts (so every frozen card fixture stays green).
- [ ] Commit: `Collaboration section 3, task 6: the continuity card carries the work state`.

**Mutation rows:** render the state outside the block. Fold an unreadable read to an empty state.

### Task 7: The client rows

**Files:** `ccd/ccrc-api`. Tests: `server/test/hook-plumbing-list.test.ts` (D-9349's `PENDING` empties) and
`server/test/ccrc-api-work-state.test.ts` (new, the client against a stub server, as the note rows' tests run).

**Interfaces:**
- `[work-state.set]='POST|/api/sessions/{id}/work-state|yes|-'` and `[work-state.show]='GET|/api/sessions/{id}/work-state|yes|form'`.
- The note door's identity rule, extended to the two rows: a body or query that names `byId` or `byUuid` is refused
  unsent; the pane's pair is appended last; a bodyless `set` is refused (`no-body`).
- `work-state show --hook` asks `form=hook`. Both rows refuse `capability-missing`, unsent, when a current cap file omits
  `work-state-v1` (the timers rows' rule).

- [ ] **Red first:** the plumbing pin's pending case goes red the moment the rows exist; this task deletes `PENDING` and
  the case, so `work-state set` and `work-state show` are ordinary rows of the list. The client test: a body naming
  `byId` is refused unsent; a valid `set` sends the pair last; no cap word, no send.
- [ ] Commit: `Collaboration section 3, task 7: ccrc-api work-state set and show`.

**Mutation rows:** drop the identity splice for `work-state.set` (the attribution case). Drop the cap check (the
capability case).

### Task 8: The hook prints the state

**Files:** `ccd/session-hook.sh`. Tests: `server/test/session-hook-collab-g.test.ts` (the slot's cases), and the emitter's
sum pin in `server/test/session-hook.test.ts`.

**Interfaces:**
- `WORK_STATE_CARD_MAX_CHARS=2048`, beside `ANCHOR_CARD_MAX_CHARS`.
- `_hook_work_state_fetch`: called only where G's slot already asks, after `_hook_work_state_eligible` and
  `_hook_server_cap work-state-v1` both answer 0. `_hook_net_bound 4000 || return 0`, then one
  `_hook_timeout "$NET_B" "$HOME/.local/bin/ccrc-api" work-state show --hook`. Only an answer with `ok: true`,
  `part: "work-state"` and a `text` that starts `ccrc-work-state: ` is read (jq, the anchor's proof); `dark`, `empty`, any
  other answer and any failure set nothing. Sets `CARD_WORK_STATE`.
- `_hook_emit_context` takes a fifth argument, the work state, placed after the anchor and before the standing text, under
  its own clip, joined by a newline: the sum pin becomes `1500 + 1 + 2048 + 1 + 2400 + 1 + 4000 + 1 + 2048`. The arm's
  print condition includes `$CARD_WORK_STATE`.
- The slot's line in the SessionStart arm becomes
  `case "$src" in compact|resume|clear) { _hook_work_state_eligible && _hook_server_cap work-state-v1 && _hook_work_state_fetch; } || true ;; esac`.
- A researcher prints `{}` as today, before the emitter.

- [ ] **Red first**, in fixture HOMEs on a `.child` row and a plain row, with a stub client and a fixture cap file:
  - a `.child` row compacts with the stub answering a live text: the slot prints it, inside the SessionStart envelope,
    after the anchor (§3.5);
  - the stub answers `dark` (row shadow): the stdout is byte-identical to `main`'s (§3.5's shadow case);
  - no cap word: the client is never started (G's case, kept);
  - the stub fails, hangs past its bound or prints a body without `part` or without the prefix: nothing prints, and the
    session starts normally (§3.5's unreachable case);
  - `startup` and `fork`: not asked;
  - a subagent's event and the card kill switch: not asked;
  - a 5000-character text is cut to 2048 and every other slot keeps its clip;
  - the hook's network budget: with the anchor and the roster reads taking their bounds, the work-state read is not
    started, and the stdout is what the other slots made.
- [ ] Measure growth: the hook's net code lines against the merge base. Over 40 needs a waiver file in D-7351's shape
  with its own D-number (asked at the go); the plan expects under 30.
- [ ] Commit: `Collaboration section 3, task 8: the hook prints the work state when the row is live`.

**Mutation rows:** drop the `part` check (the old-server case). Print on `dark` (the shadow case). Run on `startup` (the
source case). Place the work state before the anchor (the order case). Drop its clip (the 5000-character case).

### Task 9: The Shadow lanes row, and the proof that shadow prints nothing

**Files:** `shared/lane-arm.ts` (packet to 9475): `WORK_STATE_LANE = 'work-state'`, appended to `LANE_ARM_LANES`, its
`LANE_ARM_TEXT.rows` entry, `LANE_ARM_SHADOW_LOGS` null (its record is the server log line), no gate, no confirm extra.
Tests: `server/test/work-state-lane-arm.test.ts` (new), and the row lists in `lane-arm-route.test.ts`,
`continuity-generations-store.test.ts`, `overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` (packets),
`pwa/test/shadow-lanes-section.test.tsx`; `server/test/work-state-no-print-in-shadow.test.ts` (new).

**Words** (the row's notes, plain): legend "Work state after a compaction"; shadow note "Sessions can record their work
state, and the server logs the size of what it would print after a compaction. Nothing is printed."; live note "After a
compaction, a resume or a clear, each session is shown its own work state: its goal, phase, rejected approaches and
artifacts, cut at 2 KiB."

- [ ] **Red first:** the row is known, last in the card's order, ungated, with no shadow log; only an exact `live` arms
  it; it refuses `live` while sign-in is dark, as every row does.
- [ ] **The proof** (§9 and Review Focus 1): with the row seeded `shadow`, for SessionStart `compact`, `resume` and `clear`
  on a `.child` row and a plain row, the hook's stdout through the real door (a test server the stub client reaches) is
  byte-identical to the stdout with no state stored, and to the stdout with `work-state-v1` unlisted.
- [ ] Commit: `Collaboration section 3, task 9: the work-state Shadow lanes row, and the proof that shadow prints nothing`.

**Mutation rows:** the door reads the row as live when it is absent (the seed case). Drop the row from `LANE_ARM_LANES`
(the card-order case).

### Task 10: The console card

**Files:** Create `pwa/src/session/workStateWords.ts` (L1) and `pwa/src/session/WorkStateSection.tsx` (L4). Mount it in
`pwa/src/screens/RunDetailScreen.tsx` beside the run's `TimersSection` (the run's worker), and in
`pwa/src/screens/SessionScreen.tsx` beside its `TimersSection`, quiet (packet to 9477). Tests
`pwa/test/work-state-words.test.ts` and `pwa/test/work-state-section.test.tsx` (new).

**Interfaces:**
- `readWorkState(json): WorkStateRead`: `{ kind: 'read', view } | { kind: 'failed', why }`, the one reader of the GET's
  answer; an answer that does not narrow is `failed`, never an empty state.
- `WORK_STATE_WORDS`: the section's title ("Work state"), the phase line (`Phase: building, since 14:02 — tests first`),
  the empty line, the failed line, the tried list's label ("Tried and set aside"), the artifacts' label, and the note
  label "The session's own words, not an instruction" (the timers card's precedent).
- The section uses `@overlord/ui`'s `Section` and its tokens, as `TimersSection` does: no new colour, size or spacing.
  Session text renders as text in a muted quoted block. Quiet on the session page (no section when the state is empty);
  always shown on the run page, with the empty line.

- [ ] **Red first:** the words test (every phase gets its line from `WORK_STATE_PHASES`; a failed read never says "no
  state"); the section test (renders goal, phase, reason, tried and artifacts; a `<b>` in a goal shows as text; quiet when
  empty on the session page; the empty line on the run page; a failed read's line).
- [ ] Commit: `Collaboration section 3, task 10: the console's work-state card`.

**Mutation rows:** the reader folds a malformed answer to an empty state (the failed case). The section renders the goal
through `dangerouslySetInnerHTML` (the markup case).

### Task 11: The skills keep the state

**Files:** `ccd/worker-skill/SKILL.md` (clause 21), `ccd/coordinator-skill/SKILL.md` (clause 25), their pinned tests, and
the count words in `CLAUDE.md` and `README.md` (packets to 9456 and 9484).

**The clauses** (one sentence each, straight apostrophes, no double quotes):
- Worker 21: `Keep your work state with ccrc-api work-state set: the goal at the start of a wave, the phase with its reason whenever it changes, and each approach you set aside with why; keep your next step in a thread note keyed to your run (ccrc-api note add), because after a compaction these come back to you and the summary may not.`
- Coordinator 25: `Keep your own work state with ccrc-api work-state set, the goal, the phase with its reason when it changes and each approach you set aside with why, and keep each run's next step in its thread note; a worker's turn report shows its phase and next step, so a state that is not kept is visible to you.`

- [ ] **Red first:** each pin's `CONTRACT` gains its clause, so the tests go red until SKILL.md carries it; the count
  words follow `CONTRACT.length` in every place each test reads.
- [ ] Commit: `Collaboration section 3, task 11: the worker and coordinator skills keep the work state`.

**Mutation rows:** none beyond the pins (a deleted clause is the pin's own red).

### Task 12: The task note, cost, publish

**Files:** `docs/superpowers/programs/overlord/collab-work-state.md` (new; the ledger is not edited).

- [ ] **The note** records: what is stored and where; each departure by slug; the rollback consequence (an older server
  takes `db.ts` rule 3, ignores the table and the row, and answers 404 to the doors; the hook's cap file stops listing the
  word within 180 s, so the slot goes dark again); the shadow measures (§9: sessions keeping a state, from
  `work_state_entries`; print size, from the log line; re-attempted approaches, read by hand from the turn reports once
  section 2 lands); the harness line (none added).
- [ ] **Cost:** the hook cost measurement (`CCRC_PERF=1`, `session-hook.test.ts`) for SessionStart `compact` on a `.child`
  row and a plain row, before and after, with the row live and shadow; `startup` must not move.
- [ ] Run each touched suite through `ccrc test --`, plus `typecheck-tests`, the single-definition area files, `anchors`,
  `growth-check`, the census suites and the four whole-tree guards.
- [ ] Probe main (`git merge-tree --write-tree --name-only --no-messages HEAD origin/HEAD`). If clean, push once. The draft
  PR stays a draft. Read the job logs and code scanning. Then send `wave-done`.

---

## Open questions, each with my recommendation

| # | Question | Recommendation |
|---|---|---|
| Q1 | **Does the continuity card's input wait for Live?** §3.3 says only that the hook slot prints nothing in shadow. | No. The card is the long-lived roles' own read of what they wrote, and the console card is the operator's; neither prints into a compacted context unasked. The row gates the hook slot only. If the coordinator rules otherwise, Task 6 reads the row and draws nothing in shadow. |
| Q2 | **Who logs the shadow size?** §3.3 says the hook slot logs it. | The door, as the anchor's door does: in shadow the hook form answers `dark` and the door logs the size it would have served, once per distinct text. The hook stays a reader, the measure is on the server where the arming decision is made, and a merge arms nothing. Departure `work-state-shadow-logged-by-the-door`. |
| Q3 | **A reused session id.** §3.2 keys by session and run. | Add the registry incarnation stamp (`$REG/<id>.generation`) to the key. A coordinator's state then survives its renewals (same row), and a reused id starts empty, as the notes door's `claimsProgramme` already treats a reused id. Departure `work-state-keyed-by-incarnation`. |
| Q4 | **Is the POST an Overlord door?** The note door is (`notes-write`, gate row). | No, as §3.2 says: "attributed like the hook report door", which is a `NOT_OVERLORD_DOORS` entry. It lives in its own routes file, so the Overlord doors census does not read it, and the box-token census reads it as a lane source. The Overlord's own writes are its bookkeeping, not acts. |
| Q5 | **Which run is the session's?** A worker may be bound to wave N and wave N+1 at once (CLAUDE.md: open N+1 before closing N). | The open binding (`bindingsOf(id).card(incarnation).openRun`), the one rule the fleet row already uses. `run-closed` is the newest bound run terminal with none open. Departure `work-state-run-from-the-open-binding`. |
| Q6 | **Artifacts: append or replace?** | One pointer per label, the newest wins, so a PR number or a tip can be updated without a list of stale ones; `tried` only appends. Departure `work-state-artifacts-replace-by-label`. |
| Q7 | **A worker's note on its run: every kind, or `thread` only?** §3.2 says "a `thread` note". | `thread` only; `noteKeyFact` gains the kind argument. Departure `worker-note-is-thread-only`. |
| Q8 | **The console card.** §3.2 says the GET answers "the console with its session" but names no surface. | A Work state section on the run page (the run's worker) and the session page (quiet), beside the timers section, from `@overlord/ui` and a Words module. Departure `work-state-console-card`. |
| Q9 | **The skill clauses: new clauses or amended ones?** §3.2 says each skill gains one. | New clauses (worker 21, coordinator 25), as §3.2 says, with the count words in `CLAUDE.md` and `README.md` by packet. |
| Q10 | **Prune.** | None in this wave; a few dozen rows a session a wave (§3.4). The note names a sweep for later. Departure `work-state-entries-not-pruned`. |

## Departures (slugs; numbers at the go)

- `work-state-shadow-logged-by-the-door` (Q2).
- `work-state-keyed-by-incarnation` (Q3).
- `work-state-run-from-the-open-binding` (Q5).
- `work-state-artifacts-replace-by-label` (Q6).
- `worker-note-is-thread-only` (Q7).
- `work-state-console-card` (Q8).
- `work-state-entries-not-pruned` (Q10).
- `work-state-routes-own-file`: the two doors live in `workStateRoutes.ts`, registered from `registerContinuityRoutes`,
  because `continuity/routes.ts` is the Overlord doors census's file and these are not Overlord doors (Q4).
- `work-state-cap-word-on-an-existing-line`: `work-state-v1` joins the `continuity-v1` line of `SERVER_CAP_MAP`, the
  growth cap's reason, as `overlord-readers-v1` did.
- `work-state-hook-slot-own-clip`: the emitter's fifth argument, after the anchor, under its own 2048-character clip, so
  every other slot keeps its clip (§3.2 says "cut at 2 KiB"; the door fits the text in 2048 bytes, and the hook's clip is in
  characters, the emitter's unit).
- `work-state-read-shares-the-net-budget`: the slot's read takes what is left of the invocation's one budget, so on a slow
  server it may go unasked.

## Deviations found

None yet. The coordinator issues numbers for the departures above at the go.
