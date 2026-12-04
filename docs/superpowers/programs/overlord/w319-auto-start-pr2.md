# Overlord wave 319, run 4875: the Overlord starts by itself, PR 2 of 4 (the decider)

Plan: `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md`. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`
§3.2.1 (C83 to C87). PR 1 (#4136) left no note of its own, so the ledger learns PR 1's carries from review 4869 and this note.

## What landed

- **The decider** (`server/src/coord/overlordAutoStart.ts`, L1, C3): `autoStartVerdict`, one case per row of Table 3.2a, and
  its sub-deciders `autoStartCounts` (the back-off, the ceilings, the stop, Try again), `autoStartDigestOf`,
  `autoStartNextTryOf`, `autoStartRecordOf` (the pass's next stored values), `autoStartSignInOf` and `autoStartMayAskProbe`.
  The decider asks the projected home with the class and set it chose (`homeOf`, as it asks `digestOf`), so the L4 caller
  never repeats the "consent's when never designated, the row's once designated" rule.
- **The create's steps** moved out of the doors' closure into `server/src/coord/overlordStartSteps.ts`, characterization tests
  first (`overlord-start-steps.characterization.test.ts`); `overlordDesignation.ts#createSteps` is exported and its one outside
  caller is the decider (census).
- **The row**: one positional migration adds fifteen columns to `overlord_autostart` (156 on this branch, against `main` at
  155; 157 or later once #4211 or #3952 lands first, and whoever lands later renumbers by position). Reader
  `overlordConsentStore.ts#autoStartRowRead` (a malformed column reads `unreadable` naming it); writer
  `overlordAutoStartStore.ts#recordStartPassInTx` (refuses `consent-changed` when the consent's key moved since the pass read
  it) and `consumeTryAgainInTx` with the consent store's `clearTryAgainInTx` (built and tested, not called).
- **The shadow arm** (`server/src/coord/overlordStartPass.ts`, L4, C5): once a generations sweep, on the coordination
  serialiser, after the attempt action; it records what the lane would do and acts on nothing. The lane port gains an
  optional `startPass`; `server.ts` shares the designation doors' facts and agent links with it.
- **Mutation floors** for all seven deciders (`server/test/sim/autoStartSets.ts`, cases in
  `server/test/overlordAutoStartCases.ts`): 30, 22, 10, 6, 38, 6 and 6 mutants, every one killed. The plan had missed the
  floors rule (a new L1 decider adds one MUTANT_SETS entry and one floor); added in the build.
- **Censuses** (`server/test/single-definition/overlord-autostart-census.test.ts`): the PR 2 writers' homes, nothing acts in the
  decider or the pass, `createSteps`' one outside caller.
- **Review 4869**: A1 (the consent door's no-row `off` answers `unconfirmed`, `recorded: false`), A2 (the spec's three Retire
  sentences and the two consent headers name the arm that writes nothing), A4 (the retire case on the fresh box), A8 (migration
  154's comment), A9 (a database at 154 migrates through). R1 is PR 4's.

## Departures (issued at the go, call 3257)

| D | Slug | What |
|---|---|---|
| D-9309 | autostart-signin-without-request | Row 1 under the lane reads sign-in's state without a request: `armed`, `off`, `insecure-origin`. |
| D-9310 | autostart-unreadable-row-holds | A malformed count column reads `unreadable`; the verdict answers `unmeasured`, never a fresh count. |
| D-9311 | autostart-shadow-probe | The shadow arm asks the pool-answer probe, a read, at most once a minute, bounded by the row's `probeAskedAt`. |
| D-9312 | autostart-went-live-observed | The went-live mark is the lane's own observation of a new live binding, so the row keeps one writer. |
| D-9313 | autostart-try-again-unwired | Try again's consumption is built and tested here; PR 3 calls it. |

The five numbers were first named in the Task 7 and 8 commits and defined in the plan one commit later (both before the push).

## For PR 3

- The pass records `start`, `rebind`, `restart` and `arm` verdicts; PR 3 acts on them, calls `consumeTryAgainInTx`, sets the
  row's `attemptId` when it starts a body (the fold of a failed attempt keys on it) and adds the identity port's `consent()`
  caller, which PR 1's census names.
- `recoveries` is read and never appended in PR 2 (no restart or rebind is acted on); PR 3's acts append it, and store
  `stopped: 'recoveries'` on the seventh refusal (review 4891 L1-F2's residual).
- When PR 3 wires `consumeTryAgainInTx`, re-read the consent through `consentRead` first (review 4891 L3-F3's residual).
- No operator repair for a damaged lane row is documented yet (review 4891 L3-F1's residual): a doctor line or a plan
  sentence would do. The verdict holds such a row as `unmeasured` on purpose (D-9310), and the pass now warns once per spell.
- C86's lift of a stored `ceiling` (and `recoveries`) by Retire and by the switch off, in those doors' own transaction,
  through the record's one writer (review 4897 F3, the coordinator's ruling: PR 3's, because it is acting). In PR 2 only Try
  again lifts a stored `ceiling`.
- The pass that counts an early death records `restart` with no back-off on that pass: the verdict is decided before the
  record counts the death. PR 3 reads the stored `nextTryAt` before it acts on a `restart` (review 4897 A1).
- From review 4897's dropped findings, named by its refuters as real once PR 3 acts: the lane's own go-live clears any stop
  word today (`own !== null` never holds in PR 2); in PR 3 it should clear only `third`, and clear `attemptId` on the lane's
  own go-live.

## Fix round 2 (review 4897, call 3289)

- **F1:** the record's `bodyUp` side is pinned for a bound body. The go-live and 2-hour rows now pair a real binding with real
  readings (`down`, `unmeasured`, `asleep`) and a binding that differs from the mark last seen live, or an old go-live with a
  back-off; `body: null` stands only where nothing is bound. Mutants R53 (down read as up) and R54 (unmeasured read as up).
- **F2:** the no-digest row seeds a count, a wait and a stored `third` and expects all three kept. Mutant R55 (the comparison
  on the verdict's digest, not the resolved one).
- **F3:** carried to PR 3 by the coordinator's ruling (above, and the plan's "Not in this wave").
- **A1:** carried to PR 3 (above). **A3:** the no-digest side effect is now one sentence in the plan's Task 5.
- **A2:** the log rule moved into L1 as `autoStartRecordLine`, beside the record: a first write, or a change of the stored word,
  stop or gate, answers the line's words (the word, then the gate a wait names or the stop the row holds); anything else, the
  probe's time alone included, answers null. The lane's one writer asks it of the row it replaced and the row it wrote and
  returns the words; the pass only prints them. So a `ceiling` stored over a `third` logs `failed (ceiling)`, naming the stop
  stored, not the verdict's. The plan's choice 3 says so.
- **A4:** the fold's row runs over a stored `ceiling` and a stored `recoveries`, each with a non-zero count. Mutant R56.
- **A5:** the first log test moves the wait to a new gate (sign-in armed on an insecure origin) and expects a second line.
  Mutants R57 to R62 cover the line (first write, word, stop, gate, the probe time, the words). They run in the record's set
  against the record cases, not in a set and floor of their own, because the line is the record's companion; a set of its own
  would be a new key in the floors file, which another run holds.
- **Red first:** R53 to R56 survived the floors run before the cases changed, and are killed after. The line's cases and the
  store's five line assertions failed before `autoStartRecordLine` existed. The shadow gate case passed before (the old pass
  logged a new gate); on the new code, dropping the gate clause from `autoStartRecordLine` reds it (measured, restored).

## Fix round 1 (review 4891, call 3284)

- **F1:** a failed start that is both the third on its digest and the third in 24 hours stores `ceiling`, which is
  permanent, and a fold never lowers a stored `ceiling` or `recoveries`. Before, it stored `third`, which a changed digest
  lifted once the failures slid out of the window.
- **F2:** the pass that first sees a changed digest resets `backoffCount`, `nextTryAt` and a stored `third` together with
  the digest it writes. Before, it overwrote the digest and kept the old count and stop, so the old `third` stood again on the
  next pass and one failure on the new digest counted four.
- **F3 (the coordinator's ruling: in PR 2):** the binding last seen live, read `asleep` or `gone` less than 2 hours after
  its went-live mark, is a failed start at that pass's time, counted once (the live binding is then forgotten, so a body that
  comes back up is a new go-live). `down` and an unmeasured body are not deaths. The record's facts now carry the verdict's
  own body reading instead of a boolean (a refactor commit of its own, no behaviour change), so the record decides what a
  death is in L1, not the pass. No new reader.
- **A1:** a bound body that is asleep or gone waits on the sign-in and the journal (case, and two mutants that move the
  bound arm ahead of each). **A2:** a probe answer stamped after the clock is not fresh (`now >= probe.at`). **A3:** the pass
  logs one line when its record is written with a new word or a wait on a new gate, never for a write of the probe's time
  alone (which comes once a minute while the lane would start), and warns about an unreadable row once per spell.
  **A4:** the writers' census counts call sites, not definitions, pins each file's number, and its control plants a call
  inside the store file itself.
- **Mutation rows:** seventeen new rows, every one killed: R39 to R52 for the record (the digest reset, the ceiling over the
  third, the early death and its edges), V31 to V33 for the verdict (verdict 33 rows now, record 52). Eight old rows whose text
  moved were re-pointed (R4, R5, R10, R11, R13, R22, R23, R26). The floors stay at 1 each. The new cases failed nine times before the fix; the two
  shadow cases failed before theirs, and dropping the latch's reset or the new-word rule reds them again.
- A side effect of F2, intended: a failed start folded on a pass whose verdict has no digest (an early gate) now counts on
  the stored digest, where before it restarted the count at one.

## Peer packets

Exact git diffs, each checked with `git apply --cached --check` on base `ee9b514c9f`, sent before the edit: `schema.ts` and
the db version tests to the holder of #3952 (consented), the spec's Retire sentences and the floor files to the holder of
#4212 (the floors meet #4212's at the same append points: the second to land keeps both), `watch.ts` and `server.ts` to the
holder of #4211 (no collision).

## Process slips

- The Task 2 subagent edited `overlordRoutes.ts` once with a python script; the Tasks 3 to 6 subagent created two test files by
  heredoc; the Tasks 7 and 8 subagent ran one empty shell append onto a tracked test (it wrote nothing). Every slip was
  re-checked against the diff.
- The worker's own brief told the floors subagent to apply the floors packet with `git apply`, a shell write; the result is the
  packet byte for byte.
- Two test files were edited by subagents before their claims: claimed after the fact (no holder).
- The first fast run reddened three whole-tree censuses the local full run never reported (it died out of memory before
  its summary): the run/session equality sites, the literal source pins and the other-lanes census, which read the moved
  create steps at their old file. All three were fixed in one commit before the wave-done, the last through an exact
  packet to its holder (#4211).

## Dependence on the coding harness

The decider and the pass depend on no Claude Code mechanism: they read the server's own store, the agent's pool-answer probe
and the watcher's body reading, and nothing in PR 2 runs inside a session.
