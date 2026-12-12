# Run 5775 (`w8-capture-minors`): the six minors of the attached-issues capture's last review

Linear hierarchy wave 8, follow-up to the one attached-issues capture (#4759, Refs #3123). That pull request reached its
review cap after three rounds. Its third review (run 5770) found nothing important, and it landed with six minors
recorded as known limits. This run fixes them. F7 of that review is by design and is not in scope.

The review report the brief named had been removed from disk by the time this run started (its workspace was
reclaimed). The coordinator then mailed the report's evidence for each finding in full, and the work was checked against
it before the push. That check changed two rows below: F2's comments also name the rate limit, and F5 takes the review's
reading of the sweep's selection.

## What each finding became

| Finding | Kind | Where | What changed |
|---|---|---|---|
| F1: a code holding a known word joined by an underscore was kept verbatim | Behaviour (privacy) | `server/src/linking/attachedCapturePolicy.ts`, `StandIns.code` and `knownWords`; `scrubCall` calls `code` | `_` is a word character, so the known-word pattern's border never fell inside a GraphQL error code: `ENG_LIMIT` with team key `Eng` kept the key. A code now goes through `code`. If any run of its underscore-separated segments equals a known word (case-insensitive, longest word first), the code is replaced whole by that word's stand-in, exactly as a code that is the word whole already was. Nothing partial of the key survives. Runs of segments, not single segments: a team key with an underscore of its own (`MY_TEAM`, which the identifier grammar allows) is matched inside `MY_TEAM_LIMIT` too. Any other code goes through `text` as before. The known-word list is now one private method that both the code path and the pattern builder read, so the two cannot drift. |
| F6: a throw from a later slot's hold kept an earlier slot's grant | Behaviour | `server/src/linking/attachedCapture.ts`, `holdCapture`; `server/src/linking/routes.ts`, the capture door | The brief's fix (declare `holds` before the `try`, move the `holdCapture` call inside it) is done, but on its own it releases nothing. That was measured, see below. `holdCapture` built its list with `slots.map`, so a throw on the second slot left the function before it returned anything, `holds` stayed empty and the `finally` had nothing to release. `holdCapture` now pushes each hold as it is taken, and on a throw gives back every hold taken before it, then rethrows. The door's `finally` still releases every hold it got back. |
| F2: "except a 401 or 403" should be "4xx" | Comment | `shared/linking.ts` (`AttachedCaptureCall`); the head comment of `attachedCapturePolicy.ts` | Both now say that codes come only from a 200 the table refused or a 4xx other than a 401, a 403 or a 429. A rate limit (a 429, or a `RATELIMITED` code on any status), a 5xx, a 401 and a 403 carry none, because `callLinear` answers those by status alone with no body. This matches `server/src/linear/ccrcCall.ts` (`keepBody`) and `client.ts`. |
| F3: `hold` "exactly as take does" left out the session | Comment | `server/src/linear/rate.ts`, `hold` | The comment now says a hold takes no session: it is for ccrc's own calls, its ask names none, and every call its taker draws is a grant with no session (an ask that names one goes to `take` as it is). So a drawn call that is never sent goes back to the lane only, and a hold whose ask named a session would keep that call charged to the session. No behaviour change; the one caller, `holdCapture`, names no session. |
| F4: the no-dot check claimed to be the linking doors' identity grammar | Comment | `attachedCapturePolicy.ts`, `NAME_RE` | The comment now says what the check is: one grammar for all four body fields (letters, digits, `_`, `-`, at most 128). It is the doors' `IDENTITY_RE` for `byId` and `byUuid`, and stricter than their project check `isWsProject` (which allows a dot) for `project` and `programme`, so a project whose name has a dot cannot take the capture through this door. No behaviour change. |
| F5: the wave-8 note's sweep count did not reproduce | Note | `w8-attached-capture.md`, the measured-runs table | The row now gives the count measured at this run's tip, 57 files and 2139 passed (the review's 57 files and 2137, plus this run's two new cases), with the selection and the command, and says it corrects the earlier figure. The difference from 54 is in how the selection is read. Taking "names" as "imports" (a quoted module path) gives 53 files. Taking it as any mention in the file's text, which is what the note's words say, gives the review's 57: the four extra files are three `single-definition` scans of the Linear modules and one launcher test that mentions `ccrcCall`. This edit to an existing note is the brief's own instruction. The head commit carries a `Ledger-Edit` trailer for it, so the ledger guard's edit arm passes. |

Free-text body strings are out of F1's scope, and `code` does not cover them: the query selects no field where they
occur, and `text`'s word border is right for free text, where `_` really is part of a word. Using `code`'s rule there
would not be free; it would change what `text` replaces in every string of a body.

## Red, then green

Every run went through the fleet test slice (`ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <file>` from
`server/`).

**F1.** The new case in `server/test/linking-attached-capture.test.ts` ("a code holding a known word joined by
underscores, at its start, middle or end, is replaced whole by the word's stand-in") covers a team key at the start
(`ENG_LIMIT`), in the middle (`RATE_ENG_LIMIT`) and at the end (`LIMIT_ENG`) of a code, the whole word (`ENG`), a URL
key (`WSKEY_DOWN`), a team key with an underscore of its own (`MY_TEAM_LIMIT`), a near miss that must stay (`ENGINE_LIMIT`)
and a plain code (`INPUT_ERROR`).

- Before the fix: red. `WSKEY_DOWN` and `MY_TEAM_LIMIT` (and the three `ENG` forms) came back verbatim.
- With the fix: the file is green, 20 of 20.
- With the fix reverted at its one call site (`scrubCall` calling `s.text` again, everything else kept): red, 1 failed
  and 19 passed. The call site was then restored.

**F6.** The new case in `server/test/linking-attached-capture-door.test.ts` ("a hold that throws on the second slot
gives the first slot's grant back, and creates nothing") wraps the one rate service's `hold` through the door's
existing `call` dependency, so no new port was needed. The second call throws. The case expects a 500, no Linear call
and no record, and then both slots' sync lanes whole.

- Before any fix: red at the first slot's lane check (`expected false to be true`).
- With only the brief's routes change (the `holdCapture` call moved inside the `try`): still red, at the same
  assertion. This is the measurement behind the F6 row above, and it is also the state with the `holdCapture` fix
  reverted.
- With `holdCapture`'s fix: green.

## Suites run

| Run | Result |
|---|---|
| The three capture files (`linking-attached-capture`, `-door`, `-reach`) | 3 files, 49 passed |
| The sweep F5 corrects: `test/linear-*.test.ts`, `test/linking-*.test.ts` and every `test/*.test.ts` or `test/*/*.test.ts` whose text names `linear/rate`, `ccrcCall` or `linearServicesFake` | 57 files, 2139 passed (the narrower, import-only reading: 53 files, 2092 passed) |
| Tree guards, as they ran: 13 top-level files (`anchors`, `auth-gate`, `box-token-census`, `ccd-contexts`, `citations`, `deviation-refs` after `git fetch origin main`, `dtbd`, `growth-caps`, `growth-check`, `linking-door-refusals`, `oss-metadata`, `ownership`, `refusal-status`) and the 62 files of `test/single-definition/`. The first run's list also named `rings*` and `census-*`, but those are directories, so its globs did not run them (review 5786's F5) | 75 files, 2828 passed, 4 skipped |
| Fix round 1: the two directories, `test/rings/` and the seven `test/census-*/` | 28 files, 366 of 367 passed; the one red, `rings/fastify-l4`, was `Test timed out in 20000ms` under load (no assertion failed), and it passes alone (5 passed) |
| After the notes were committed: `topology-clean`, `anchors`, `citations`, `dtbd`, `deviation-refs`; and `.github/ci/ledger-guard.mjs --base origin/main` with this branch as the head | 5 files, 114 passed; the ledger guard passes its edit arm by the head commit's `Ledger-Edit` trailer, and its layout arm |
| Server `tsc --noEmit -p tsconfig.json` and `-p test/tsconfig.tests.json` | both exit 0 (the tests config also reads `agent/`, whose dependencies had to be installed in this fresh workspace first) |

## Departures from the brief

One, for the coordinator's ledger, which numbers it in the plan on its own pull request (a number written here before
the plan defines it reds `deviation-refs`, measured in fix round 1): **F6's fix is in `holdCapture`, not only in the
door.** The brief
said to move the `holdCapture` call inside the `try` so the `finally` covers it. That move is made, but measured alone
it does not give the first slot's grant back, because the throw leaves `holdCapture` before it returns a list. The fix
that does is in `holdCapture` itself (`server/src/linking/attachedCapture.ts`). The finding is latent either way: `hold`
and `take` do no I/O and parse nothing, so neither throws today, and a leaked grant would cost a lane up to an hour's
refill, not the record.

## Fix round 1 (review 5786)

Text only; no behaviour changed and no test was added, as the ruling said.

| Finding | Fix |
|---|---|
| F1: the wave-8 note still gave the one-pass, word-border rule for error codes | `w8-attached-capture.md` now says a code is scrubbed whole by `StandIns.code` (underscore-bounded runs, longest known word first) and points at this note's F1 row. |
| F2: the wave-8 note's A4 row still called `NAME_RE` the doors' `IDENTITY_RE` for all four fields | The row now says what the F4 comment says, and points at this note's F4 row. |
| F3: no commit cited the wave's D-number | This round's commit cites D-8808 (Task 8.3); the earlier commits are not rewritten. |
| F4: `attachedCapture.ts`'s header said the door releases every hold and the file never throws | The header now says `captureAttached` never throws, and `holdCapture` gives back the holds it took and rethrows. Comment only. |
| F5: the tree-guards row named two directories its globs did not run | The row names what ran, and the two directories were run in this round (row above). |
