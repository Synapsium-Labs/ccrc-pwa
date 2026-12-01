# Kit wave 9: Flows wave 3a landed on main

Run 4516, ticket flows-w3a. Plan: `docs/superpowers/plans/2026-11-20-flows-w3a.md` (its "Landing on main" section).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§5 protocol blocks are observations, §10 item 3).

## In short

The built Flows wave 3a (draft #3113, branch `flows-w3`, stacked on `flows-w2`) is brought onto main by cherry-pick, on top
of main's waves 1 and 2 (#3904 and #3936, each with its review fix rounds), which are authoritative. A flow's page now lists
every programme that pins it and the protocol block each one is on, derived from the run machine's facts on every read of
one new session-gated door, `GET /api/flows/:id/programmes`. Nothing executes a flow, nothing is stored, and no flow block
drives a run. coord.db takes **no migration**. Two findings carried from wave 8's reviews are fixed here. This PR
supersedes #3113; `flows-w3`, #3113 and the PRs stacked on it (#3114 to #3116) are untouched.

## 1. What was brought over, and how

`git log origin/flows-w2..origin/flows-w3` lists the rebased copies of waves 1 and 2 as well as wave 3a's own work. Only
wave 3a's own commits were brought, by `git cherry-pick` onto `62a183136b` (main with wave 2):

| On `flows-w3` | What it is | How it came over |
|---|---|---|
| `9dea42559c` | the decider, `server/src/flows/position.ts`, and the plan | clean |
| `938986323b` | the read, the door, the census and gate counts | four files conflicted (§2) |
| `1e3cfe6cb6` | the PWA's "Programmes on this flow", the plan's Outcome, the spec's §10 note | one file conflicted (§2) |
| `59e649b2ce` | the plan's placeholder numbered | clean |
| `329c048fb9` | the mask of the new read | re-applied from a peer packet (§6), not picked |
| `393afa7687` | the operator's block replaces the self-assigned numbers | its wave 3a hunk only, by the edit tool: `D-8895` |

Not brought: everything from waves 1 and 2, including `050c48d08f` (wave 2's reopen-replay count, which main's wave 2
already carries in its final form).

## 2. Conflicts and how each was resolved

| File | Main | `flows-w3` | Resolution |
|---|---|---|---|
| `server/src/auth/gate.ts` | header: 367 routes | 310 | **368**: main's count plus the new door. |
| `server/test/auth-gate.test.ts` | the route ledger to 370, `flows/routes.ts` 8 | to 313, 9 | Main's ledger kept whole; one new line, **371** routes, HTTP 367 → 368, gated 242 → 243, exempt-HTTP 125; `flows/routes.ts` **9**; the three count sentences (371 scanned, 368 HTTP, 125 exempt). |
| `server/test/box-token-census.test.ts` | the Flows census is the kit surface's (CLAUDE.md names each door, both ways); eight doors | the test box surface's ("owes no sentence"); nine | Main's census kept, so CLAUDE.md must name the ninth door (§6); its heading and count say nine and name wave 3a's door. |
| `server/test/flows-routes.test.ts` | imports `validateFlow`, `FlowBlock` | imports `FlowProgrammeRow` | The union of both import lists. |
| `pwa/src/flows/FlowsScreen.tsx` | imports without `FLOW_ROLES`; Versions purpose names the pinned delete (D-9211) | imports `FLOW_ROLES`; the old purpose | Main's imports plus `FlowProgrammeRow`; main's Versions purpose; wave 3a's `ProgrammesOnFlow` line above it. |
| `server/src/server.ts` | `MASKED_GET_ROUTES` grew (board, chat, labels, acts, invariants, docs settings, frames, kit) | one line after the inbox | The one line after main's last entry (§6). |

## 3. The migration number

**None.** Wave 3a reads `programs` and `runs` and stores nothing, so main's 147 stays the last slot.

## 4. Rules the branch was brought up to

- **The auth gate's table:** the door is session-gated and NOT EXEMPT, so it needs no EXEMPT row; the route counts and the
  gate header are re-measured (§2), and `flows-routes` proves the door 401 when the gate is armed.
- **The box-token census and CLAUDE.md:** `FLOW_DOORS` is nine, and CLAUDE.md's Flows sentence names
  `GET /api/flows/:id/programmes` and says nine; the census checks the sentence against the file both ways.
- **The secret mask:** the read answers programme titles a coordinator wrote, so it is in `MASKED_GET_ROUTES`, and a
  secret-mask case plants an assembled credential in a title and proves only the mask leaves.
- **Single definition (D-8983):** main's programme lifecycle made `isEnded` the one end predicate every gate reads; the
  decider spelled `'done' || 'abandoned'` itself and now calls `isEnded`. A new case pins that a paused or unknown
  programme is placed by its runs, not ended.
- **One vocabulary:** main's `shared/programmeLifecycle.ts` already names a `ProgrammeRunFacts` (the lifecycle's two run
  facts). Wave 3a's own facts type is renamed `FlowRunFacts`, and `flowsStore.ts` takes it from `position.ts` instead of
  spelling the shape a second time.
- **Rings:** `position.ts` is L1 (imports `shared/` only), `flowsStore.ts` L3 (it imports the L1 type, inward), the route
  L4 (it asks the decider and answers).
- **Mutation evidence for the carried guard:** the new `dispatch-skillstate` case was run before the `dispatch.ts` move and
  failed (the decider's throw escaped and failed the dispatch), then green after it.

## 5. The carried fixes

1. **The shadow decider inside the try** (wave 8's review). `flowBriefShadowOf` in `server/src/coord/dispatch.ts` now
   wraps the decider's call as well as the reads. A throw records `flow-brief:failed` (`FLOW_BRIEF_FAILED`, spelled in
   `server/src/flows/briefShadow.ts` beside the five words so the vocabulary has one home), and the brief is still queued.
   An absent row would have read as "no brief queued", so the failure has its own word. Test: `dispatch-skillstate`, "a
   decider that throws records flow-brief:failed, and the brief is still queued", which switches a mock of the decider to
   throw for that case only.
2. **The words.** Spec §10 item 2, wave 2's plan (its goal and Acceptance 3) and wave 2's landing note (its "In short") said
   every dispatch records a shadow row; since wave 8's F7 only a dispatch whose brief was queued does. All four now say
   so. The landing note's "In short" also says 147, not 146.
3. **Wave 2's plan:** one note beside its "Landing on main" section says the slot became 147 (and 370/367/242) and points
   to the note's §4.

Wave 2's plan and landing note are existing files under `plans/` and `programs/`, so the head commit carries a
`Ledger-Edit:` trailer naming this brief.

## 6. Peers

| File | Holder | Packet | Answer |
|---|---|---|---|
| `server/src/server.ts`, `server/test/secret-mask.test.ts` | the docs comments wave (run 4486) | one `MASKED_GET_ROUTES` line, one case | yes, as sent. Its branch adds one line after the same kit entry: whoever lands second keeps the first's two lines and adds its own after them. |
| `CLAUDE.md`, `server/src/coord/dispatch.ts` | the kit live-arm wave (run 4428) | the Flows sentence; `flowBriefShadowOf` and its import | yes, as sent; no overlap with its own lines. |

Each approved hunk was applied with the edit tool and compared byte for byte with the packet.

## 7. After the first fast run

The installer case `ccrc-install-graphify` ("is idempotent: a second run finds nothing left to remove") timed out at 20 s in
shard 11/12 twice; the shard packing repeats it. By the flows coordinator's word this PR carries kit wave 5's identical fix
(#3913, `ws/kit-w2-live-arm` at `e22944ba10`, applied byte for byte from a peer packet its holder approved): an explicit
`scaled(60_000)` bound on the exclude-writer and hook-removal blocks. `horkos` stays red on `rules-mixed` (this PR changes
`CLAUDE.md` with code, and the census needs the door named in the same PR, as wave 1 recorded) and on `proof-not-built`.

## 8. Known limits

- **Positions before a wave opens, and on instruction blocks, are not observable** until wave 3b's outcome door; the answer
  says "before the first wave" or names the run fact, never a guessed block (D-8895, the plan's Decision 2).
- **The read is per flow**, one query per pinning programme for its newest work run and its open review. Fine at today's
  programme counts; a flow pinned by hundreds would want one grouped query.
- **The Flows writes still ask no account gate** (wave 7's limit, follow-up `flows-doors-account-gate`). The new door is a
  read and needs none.
- **The route builds its per-version document cache itself** (a small map in L4). It decides nothing (the decider places,
  the store reads), so it stays.
- **Process:** the cherry-picked commits keep their original author metadata (the queue squashes). The `flows-w3` commit
  `59e649b2ce` names a self-assigned number in its message and in an intermediate tree; the squashed result carries only
  the operator's `D-8895`.
