# Kit wave 10: Flows wave 3b landing on main

Plan: `docs/superpowers/plans/2026-11-20-flows-w3b.md` (its "Landing on main" section).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§5 the outcome door, §10 item 3).

## In short

The built Flows wave 3b (draft #3114, branch `flows-w3b`, stacked on `flows-w3`) is brought onto main by cherry-pick, on
top of main's waves 1, 2 and 3a (#3904, #3936, #3947, each with its review fix rounds), which are authoritative. A
programme's bound coordinator reports the outcome of an instruction or skill block of its pinned flow through one new
box-token door, `POST /api/coord/programmes/:slug/flow-outcome`. The server checks it against the pinned version, records
it with the block the flow leads to and what the engine would do there, and **sends nothing**: no mail, no prompt, no run
state. The flow's page shows each programme's newest outcome reported against that flow. coord.db takes **one migration,
by position** (`flow_outcomes`, §3). Wave 9's two round 2 minors are fixed here. This PR supersedes #3114; `flows-w3b`, #3114 and the PRs
stacked on it (#3115, #3116) are untouched.

## 1. What was brought over, and how

`git log origin/flows-w3..origin/flows-w3b` lists six commits, all wave 3b's own:

| On `flows-w3b` | What it is | How it came over |
|---|---|---|
| `001fd2d051` | the decider, the store, the door, the census and gate counts, the console line, the plan | cherry-picked (`-n`); eleven files conflicted (§2); files other runs held were set back to main and re-applied by the edit tool once their holders landed (§6) |
| `aa09338704` | the plan's placeholder numbered with a self-assigned number | not brought: superseded by `0c14af859b` |
| `55e2ae2f25` | the mask case for the programmes read | re-applied from a peer packet (§6), not picked |
| `c0280a2962` | the migration renumbered to 126, and the counts after a rebase | **re-derived** for today's slot (§3), not brought |
| `1cee3a5859` | the reopen replay recounted for 126 | **re-derived** (§3), not brought |
| `0c14af859b` | the operator's block replaces the self-assigned numbers | its wave 3b hunk only, by the edit tool: `D-8896`. Its wave 1, 2 and 3a hunks are already on main |

Every commit on this branch carries the repository's neutral noreply identity as author and committer; the picked
commit's original author line was not kept.

## 2. Conflicts and how each was resolved

| File | Main | `flows-w3b` | Resolution |
|---|---|---|---|
| `server/src/auth/gate.ts` | header 369 routes; 111 machine lanes, 114 in all; the request doors in EXEMPT | 311; 100 and 103 | **370** routes; **112** machine lanes, **115** in all; the flow outcome door named in the lane list after the remaining-work door; its EXEMPT row after the request doors'. |
| `server/test/auth-gate.test.ts` | the route ledger to 372; HTTP 369, gated 244, exempt-HTTP 125 | to 314 | Main's ledger kept whole; one new entry: **373** routes, HTTP 370, gated stays 244, exempt-HTTP 126, and `scanRoutes('flows/outcomeRoute.ts')` is 1; the title's lane words say one hundred and fifteen and name the door; the two "all N HTTP routes" comments say 370 and 126. |
| `server/test/box-token-census.test.ts` | the request doors' lanes (`REQUEST_LANES`), the Overlord lanes, the act and frames reads; words to one hundred and fourteen | `FLOW_OUTCOME_LANES` beside the remaining-work door; words to one hundred and three | Main's census kept; `FLOW_OUTCOME_LANES` added after `REQUEST_LANES` in `ALL_LANES`, `MACHINE_LANES` and the count; a new pin that the file registers exactly the one lane; the own-file lanes that CLAUDE.md's bullet must name now include it; the word list gains **one hundred and fifteen**. |
| `server/test/routeRegistrations.ts` | `REQUEST_SRC` | `FLOW_OUTCOME_SRC` | Both, in that order. |
| `server/test/overlord-other-lanes-census.test.ts` | the request doors' four rows | the outcome door's row | Both; the outcome door after the request doors. |
| `server/test/single-definition/writers-map.test.ts` | the Overlord tables, then `flows`, `flow_versions`, `flow_settings` | `flow_outcomes` after `flow_settings` | Main's list plus `flow_outcomes`; its writer is `flowsStore.ts#recordFlowOutcome` alone. |
| `server/test/flows-routes.test.ts` | the position carries `blockTitle` (review 4528 F6) | wave 3b's outcome expectations without it | Main's expectations kept; the outcome expectations rewritten for this landing's read (§4: per flow, titled). |
| `pwa/src/flows/FlowsScreen.tsx` | `ProgrammesOnFlow({ id })`, no draft; `pos` guarded; the pinned title | the outcome line titled from the draft (`doc.blocks`) | Main's section kept; the outcome line added under the position's reason, titled from the server's `blockTitle` (never the draft, as F6 ruled for the position); both guards `== null` (§5). |
| `pwa/test/flows-screen.test.tsx` | programme C, an older server's row; the loading and error cases | an outcome on programme B, titled from the draft | Main's rows kept; the outcome moves to a case of its own (titled, and an older server's untitled outcome); a null case (§5). |
| `README.md` | one hundred and fourteen machine lanes | one hundred and three | **one hundred and fifteen**, and the programme doors' sentence names the outcome door. |
| `server/src/coord/routes.ts`, `CLAUDE.md`, `server/test/coord-db.test.ts` | — | — | Held by other runs at the pick: set back to main, then re-applied (§6). |

## 3. The migration number

**By position: the entry after main's last.** The coordinator first expected 150 (148 the Linear rollout #3952, 149 the
Native Docs reader's SC2), then ruled that the slot is positional: decided by landing order, so whoever lands later merges
main and renumbers its entry, its comment and the counts by position. Measured with the command the schema's own migration
comments give, `git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`:

- at the start of the wave: 147, so this branch's entry is 148;
- before the push: 147 at `a2af1d0f24`; the branch still adds 148.

The index is `(program, flowId, at)`, because the programmes read asks for a programme's newest outcome on one flow (§4).

The built wave counted 112, then 125 and 126 on the stacked branch; none of those slots is this one, so the two commits that
renumbered and recounted (`c0280a2962`, `1cee3a5859`) were re-derived, not brought: the slot comment, `coord-db`'s version
pins, and the reopen replays in `run-close-switch` and `limit-samples-store` account for the added table.
The latter replays 23 migrations from immediately before `limit_samples`.

## 4. Rules the branch was brought up to

- **Ownership is the binding (D-8985).** Main's `claimsProgramme(id, slug, uuid)` asks whether the caller is the
  programme's bound coordinator, this incarnation by its uuid; the built door asked "holds an open run". The door now passes
  `byUuid`, and its refusal says "is not the coordinator of programme".
- **No overloaded null at a seam.** The built door folded a store that could not be read into the 409 "the pinned version
  cannot be read". Now a throw reading the pin, a failed version read and a throw on the insert are each 503
  `unavailable`; an absent or unparseable version stays the decider's 409. A case renames the versions table to prove the
  503 and empties it to prove the 409.
- **The programmes read.** `lastFlowOutcome` was a bare read that threw into a 500; it is now a `FlowsRead` like every
  Flows read, and the route refuses `unavailable` on a failure rather than answering "none reported". It is **scoped to
  the flow**: a programme that moved to another flow never shows the old flow's outcome on the new one's page (a case
  records one against another flow id). The outcome's block is titled from the version it was reported against
  (`position.ts#flowBlockTitleOf`, which `flowPositionOf`'s own title now uses too: one spelling of "a block's title in a
  version"), so the console never titles it from the draft.
- **The auth gate's table:** the door is a box-token machine lane IN EXEMPT, with its reason, after the request doors.
  The counts are §2's.
- **The box-token census and CLAUDE.md:** the door is a lane source of its own (`FLOW_OUTCOME_SRC`); the census pins that
  the file registers exactly one lane, and that CLAUDE.md's box-token bullet names it, beside the call record and
  remaining-work doors, in their style (the coordinator's word, call 2574).
- **Rings:** `outcome.ts` L1 (imports `shared/` only), `flowsStore.ts` L3, `outcomeRoute.ts` L4 (it parses, asks the
  decider, records and answers); the fastify L4 allowlist names the new file.
- **Single definition and writers:** `flow_outcomes` has one writer; `flowBlockTitleOf` is the one title lookup.
- **The secret mask:** the programmes read is in `MASKED_GET_ROUTES`; a case plants assembled credentials in a recorded
  outcome and proves those strings are masked in the reply. The outcome door's **success** reply carries the row id,
  the pinned flow's next block id and a shadow description, never rendered prompt text or variable values. The reported
  outcome must be declared in that pinned version before anything is recorded. Refusal details can describe invalid
  inputs, so the POST uses the existing write-answer mask. A route test proves the refusal masks an assembled
  credential in an invalid outcome and leaves the outcome table unchanged.
- **Shadow only:** a case compares the run rows and counts mail, deliveries, feed, run and programme events, and rejections
  before and after a report. Those are unchanged, and one outcome row is added.

## 5. The carried fixes (wave 9's round 2 review)

1. **The `open` column goes red on mutation.** The route fixture gains a wave (programme e) with an open work run and a
   newer closed run of the same wave; the open run must stand for the wave. Measured by hand with the edit tool, the
   mutant `(state NOT IN …) AS open` → `1 AS open` in `flowsStore.ts#flowProgrammes` passed 16/16 without fixture e.
   With fixture e it failed only that assertion: the read selected `close-wave` for the newer `done` run instead of
   `build` for the older `working` run. Restoring the SQL passed 16/16.
2. **A JSON null position.** The console guarded `r.position` with `=== undefined`; a null threw. It is `== null` now,
   and the new outcome line is guarded the same way. Measured: with `=== undefined` put back, the new case "a null
   position and a null outcome draw as not arrived, and nothing throws" fails with `TypeError: Cannot read properties of
   null (reading 'blockId')`; with the outcome guard put back to `!== undefined`, it fails reading `blockTitle`; with
   both fixes, `flows-screen` is green (22 of 22).
3. **Wave 3a's plan.** Its interface line said `waveOf: number`; it says `number | null`, with a landing remark that the
   facts type landed as `FlowRunFacts` with `works`. That is an existing plan file, so the head commit carries a
   `Ledger-Edit:` trailer explaining the nullable `waveOf` correction.

## 6. Peers

| File | Holder | How |
|---|---|---|
| `server/src/server.ts`, `server/test/secret-mask.test.ts`, `server/test/rings/fastify-l4.data.ts` | the section comments wave (SC2, run 4534) | one packet (a unified diff against `b7ef983929`): yes, as sent. Applied by the edit tool and compared byte for byte. SC2's branch adds two `MASKED_GET_ROUTES` lines after the comment destination read; whoever lands second puts the two blocks one after the other. |
| `server/src/coord/routes.ts`, `CLAUDE.md` | the kit live-arm wave (#3913) | waited for it to land (the coordinator's word); once its claims ended, claimed and edited. My probe against its merge was clean, so main was not absorbed then (the worker contract's absorb rule). |
| `server/src/coord/schema.ts`, `server/test/coord-db.test.ts`, `server/test/run-close-switch.test.ts` | the Linear rollout (#3952) | #3952 went back to a fix round, so by the coordinator's word one packet (a unified diff against `e5310255d6`): approved as sent and checked byte for byte after applying. The same approval specified the exact companion replay adjustment in `limit-samples-store.test.ts`. Its holder's own packet for its route count in `gate.ts` and the gate test, which my claim held, I approved as sent. |

## 7. Known limits

- **Shadow only.** Nothing reads `flow_outcomes` to act. Going live (sending what `wouldSend` names) is the operator's arm
  after the shadow has run, and is not this wave (plan Decision 4).
- **Only the bound coordinator reports.** A worker's outcome reaches its coordinator by mail as today; a worker reporting
  directly would need its own ownership rule (plan Decision 2).
- **Deletion keeps history.** A deleted flow's outcomes remain in `flow_outcomes`; `flows.id` is `AUTOINCREMENT` and is not reused.
- **The read is one query per pinning programme** for its newest outcome, beside wave 3a's per-programme run reads; fine
  at today's counts.
- **The Flows writes still ask no account gate** (wave 7's limit, follow-up `flows-doors-account-gate`). The outcome door
  is a box-token lane and asks none by design.

## 8. Proof

- Focused server run on Linux: all 10 files passed (406 tests passed, one skipped), covering Flows, the three migration
  and replay files, and response masking. The first run exposed an invalid fixture state: `abandoned` is not a terminal
  run state. Using `done` for the newer closed run made the unmutated read pass.
- Final route, auth-gate and box-token census run: 583 passed, including the POST refusal mask. The route and census
  assertions measure 373 scanned routes, 370 HTTP, 244 gated, and 126 exempt HTTP on this branch. Server source and
  test typechecks exited zero; the latter required installing the agent package's locked dependencies.
- The 77-file guard run included rings, single-definition, writer census, anchors, growth, ownership and deviation
  references. It passed 76 files (2,698 tests passed, three skipped); `advance-switches` hit its 20-second limit while
  the shared slice logged a memory kill. That file passed 53/53 alone. The restored Flows route suite passed 16/16.
- PWA typecheck passed; console unit suite 22/22; the changed Flows browser file passed 13/13. The case checks the
  shadow label, vertical wrapping without page overflow and no page errors at 390 and 1440 px. Screenshots:
  `flows-editor-outcome-390.png` and `flows-editor-outcome-1440.png`. Neither bar changed, so the separate bar suite did
  not run. The whole suite was not run.

## 9. Fix round 1

- **The coordinator can report.** `ccrc-api programme outcome <slug> --json -` sends `block` and `outcome` through the
  closed client table. It rejects caller-supplied identity and appends the pane's ID and UUID last, like `programme remaining`.
  The client, its tests and both prose counts were edited by exact peer approval (the main packet and its one-line addendum).
  There is no new capability or shared API change: an older server's 404 is returned unchanged and records nothing. The two
  client cases first failed with `unknown-verb`; both pass with the new row. The coordinator reference now documents the lane,
  and the coordinator-corpus and route parities both check its owning file.
- **The refusal pins distinguish the failures.** Omitting the UUID from the binding check turned the stale-incarnation case
  from 403 to 200; folding an unreadable latest-outcome query into null turned the programmes read from 503 to 200. Only
  those two cases failed with the mutants in place (28 others passed); both production guards were restored. Separate cases
  cover 503 on a pin-query or insert failure and 409 on an invalid pinned version. The shadow case compares complete run
  rows and the side-effect table counts, not just mail.
- **Bytes and history.** D-9215 uses the shared UTF-8 counter for the rendered prompt and any skill instruction, excluding
  the kickoff prefix. The test measures 33 bytes for a skill instruction and a multibyte prompt. The proposed flow-ID reuse
  follow-up was dropped: the creation migration uses `AUTOINCREMENT`, so retained history cannot attach to a reused ID.
- **Scoped verification.** The 31-file server review run passed 1,640 tests (four skipped) on the test box. The local client
  batch passed 691/691 across 15 files. On the test box the existing closed-stdout inbox case got empty stderr instead of
  the expected write-failure line, both in the earlier batch and in isolation (27 other cases passed); it still made one GET
  and no ack. The same file passed 28/28 locally in isolation. No inbox logic changed; this observation was not attributed
  to the wave. The console passed 22/22 and the Flows browser file passed 13/13. Server source and PWA typechecks passed.
  The server test typecheck was killed by the shared test slice's memory cap twice (exit 137), including with one checker.
  The full suite was not run.

## 10. Fix round 2

Fast pull-request CI failed in server shard 10/12: the skill autonomy guard rejects the raw programme route prefix in
`api.md`. The reference now teaches only `ccrc-api programme outcome`, as it does for the other programme reports. The
autonomy guard is unchanged. With the prose change alone, the autonomy suite passed 32/32 and the coordinator suite failed
only its raw-route completeness check, showing where the client-only documentation needs a different parity check.

The literal-route check now exempts this one client-only entry; the route's owning file stays in the registration
inventory. The closed-table test, added as sent after the claim holder approved both hunks, checks that the reference
teaches the command and that the client row's method and path match the server registration. Removing the command
from the reference made that test fail at the documentation assertion. After restoring the command, all three files
passed together on the test box (376 tests: 32 autonomy, 291 coordinator skill, 53 closed client). Neither client nor
server runtime code changed in this round. The full suite was not run.

## 11. Conflict sync after section comments

Section comments #3961 landed at `26fd3fcb88` and occupied slot 148. The sync keeps `doc_comments` at 148 and appends the
unchanged `flow_outcomes` SQL at 149. Both rewind tests drop both tables before the reopen; `limit-samples-store` now
replays 24 migrations and `run-close-switch` replays 54 through 149. The four schema and replay files and the one
composition comment match the exact changes approved by their holders. Both landed comment read-mask entries and the
Flows programmes read-mask entry remain in place.

The gate and census preserve the landed account-gated comment send and list and Flows' exempt box-token outcome
route. The merged-tree tests measured **375 scanned routes, 372 HTTP, 246 gated and 126 exempt HTTP**, with **112
machine lanes and 115 box-token lanes in all**. The closed client has 111 rows (110 on the named base); a focused
count test checked both prose anchors.

The 15-file migration, gate, census, outcome, masking and coordinator/client run passed **1,357 tests, one skipped** on
the test box, including all 376 tests in the three coordinator/client parity files. The focused count test passed
separately. The full suite was not run.
