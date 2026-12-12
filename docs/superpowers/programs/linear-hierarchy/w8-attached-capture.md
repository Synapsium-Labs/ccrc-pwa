# Run 5745 (`w8-attached-wire`): the one attached-issues capture, built and not wired

Linear hierarchy wave 8, the step the attached-issues read (D-8808) has waited on since it was built. The team link
should one day also weigh which Linear issues are attached to a repository's merged pull requests. That read stays OFF
until one live capture of Linear's answer exists to build its fixture from, and the operator allowed that capture once
(#3123). This run builds the door that takes it, and nothing else. It wires no evidence: no team link decision changes,
and the off guard's pins (`server/test/linking-attached-off.test.ts`) stand exactly as they were.

## What was built

| Piece | Where | Ring | What it does |
|---|---|---|---|
| URL source | `server/src/linking/attachedUrls.ts` (`mergedPullUrls`, `ATTACHED_URLS_MAX` = 10) | L1 | A project's recent merged pull request URLs, read from the rows the PR sweep already reads. It keeps rows in state `MERGED` whose URL has GitHub's pull request shape, counts a pull request once, puts the newest merge first (a row with no merge time last, ties by URL) and keeps at most ten. `attachedIssues.ts` now takes its bound from here and re-exports it, so the reader and the capture share one number. |
| The sweep keeps them | `server/src/watch.ts` (`mergedPulls`, `mergedPullUrlsOf(project)`) | L4 | Each PR pass stores the project's list beside its ticket tallies, from the same full lines. `null` means the sweep has not read the project yet. The wiring wave reuses this reader. |
| Capture | `server/src/linking/attachedCapture.ts` (`captureAttached`) | L4 | Asks every routable slot about every URL, one call each, in order, through `runCcrcOp` with op `attachmentsForUrl`. That is the central key, the one rate service and the reader's own ask (`attachmentsAsk`, now exported from `attachedIssues.ts`). Each call keeps the nodes, or `runCcrcOp`'s failure word with its own fields (`retryAfterS`, `from`, `maybeSent`, `outsideTable`). A success with no node list is kept as `malformed`. A failure never stops the slot's next URL; a slot Linear rate-limited answers its later URLs `rate-limited` with `from: 'share'`, which is kept too. |
| The raw body and status | `server/src/linear/ccrcCall.ts` (`keepBody` on `CcrcOpAsk`); `server/src/linear/client.ts` (`keepStatus` on `LinearNet`) | L3 | The body Linear sent rides back beside the outcome when the ask sets `keepBody`, on a success, on a refused 200 and on a 4xx Linear answered, and so does the HTTP status of every answer a response produced (fix round 1). It is the same `callLinear` path, not a second caller. Only the capture sets either; no other caller's answer changes. |
| Scrub and decisions | `server/src/linking/attachedCapturePolicy.ts` (`scrubAttachedCapture`, `captureOwnerVerdict`, `captureOnceVerdict`, `captureReadyVerdict`, `parseAttachedCapture`, `urlsStayFor`) | L1 | Pure decisions (below). |
| Store | `server/src/linking/attachedCaptureStore.ts` (`readCapture`, `reserveCapture`, `completeCapture`, `captureProjectKey`) | L3 | The one writer of `~/.ccrc/linking-attached-capture.json` (mode 0600). |
| Door | `server/src/linking/routes.ts`, `POST /api/linking/attached-capture`; wired in `server/src/server.ts` | L4 | Box-token gated in its own `onRequest`, then the attribution check, then ownership, then the once rule, then the readiness verdict, then the act. Every refusal it answers is a decider's word, a parser's, or the word of what an act answered (below). |
| Client verb | `ccd/ccrc-api`, row `linking.capture` (`overlord-api linking capture --json -`) | | The suggest door's form: the body names `project` and `programme`, the pane's `byId`/`byUuid` are appended last, and a body naming either is refused unsent. |
| Wire types | `shared/linking.ts` (`AttachedCaptureBody`, `AttachedCapture*`, `ATTACHED_CAPTURE_REFUSALS`); `shared/refusal.ts` (`ATTACHED_CAPTURE_OWN_REFUSALS`: `no-urls` 409, `capture-taken` 409) | L0 | Its own refusal family, so the PWA's linking words are untouched. |

The fixed costs of a new box-token door are paid: the EXEMPT row in `server/src/auth/gate.ts` and its counts (409 HTTP
routes, 143 exempt), the box-token census (`LINKING_LANES`, one hundred and thirty-one lanes in all, one hundred and
twenty-eight machine lanes) with the README, gate and auth-gate count words, the other-lanes census row (`stays-open`),
the linking door refusal pin (now file-aware, for `captureOwnerVerdict`), the `ccrc-api` row tables and counts (127
rows), and a paragraph in the manual's "Linking PRs to Linear". No CLAUDE.md sentence is owed: see "No CLAUDE.md sentence" under Deviations found.

## What the capture answers, and where it is stored

`POST /api/linking/attached-capture` with `{byId, byUuid, project, programme}`. The body is closed: no URL, nothing
else. It answers `{ok: true, capture, stored}`, where `capture` is
`{project: 'project-1', at, by: 'session-1', urls, slots: [{workspace, teamKeys, calls: [{url, ok: true, nodes, body?} | {url, ok: false, word, retryAfterS?, from?, maybeSent?, outsideTable?, status?, codes?}]}]}`
and `stored` says whether the finished record was written. A success's `body` is `{data}`, the `data` member of the body
Linear sent; a failure keeps no body.

Refusals, in the door's order:

1. `unauthenticated`: the box token is missing or wrong.
2. `bad-request`: the body is outside its closed shape (`parseAttachedCapture`).
3. `unavailable`: the server has no coordination store, attribution or capture wiring.
4. The attribution check's own words, for example `stale-uuid`.
5. `run-unreadable` or `not-your-programme` (`captureOwnerVerdict`): the caller must coordinate the programme
   (`claimsProgramme`), and that programme must be homed in the project (`programHome`). A read that threw is
   `run-unreadable`, and its detail says the read failed, never that the caller does not coordinate it.
6. `capture-taken` (`captureOnceVerdict`): a capture was taken. The refusal names when and by whom (`session-1`), and
   carries the stored capture once it is finished, to a coordinator of the project it was taken for only.
7. `unavailable` (`captureOnceVerdict`): the record is unreadable.
8. `no-urls` (`captureReadyVerdict`): the sweep has read no merged pull request of the project.
9. `unavailable` (`captureReadyVerdict`): the project's linking reading could not be read. It is read before the record
   is created, beside the ownership read, so a throw there takes nothing.
10. `unavailable` (`captureReadyVerdict`): no Linear store could be read.
11. `not-configured` (`captureReadyVerdict`): no routable slot.
12. `unavailable` (`captureReadyVerdict`): no Linear services.
13. `rate-limited` (`captureGrantVerdict`): every slot's calls (one per URL) are held from the one rate service at once,
    before the record exists. A slot Linear closed after its own rate limit, or one whose lane has fewer calls left, is
    refused with the longest wait, and every hold is given back.
14. `capture-taken` or `write-failed` (`captureOnceVerdict`, asked again with the exclusive create's answer and a re-read
    of the record): a racing call won, or the record could not be created. A race lost carries what the re-read shows, and
    the stored capture to a caller of the same project, as word 6 does.

Up to word 13, nothing asks Linear and nothing is taken. Only the exclusive create before word 14 takes the capture.

The door still writes two refusals itself, and neither decides anything. Word 2 translates what the parser answered (the
field it named). Word 3 is a wiring check: an option the server did not pass. Since fix round 2 the create's answer is
ruled in `captureOnceVerdict` (review 5767's A3), so the door no longer translates it.

The record is one file in the ccrc home, `linking-attached-capture.json`, written twice at most:

- `{state: 'taking', at, projectKey}` is created with an exclusive create (`wx`) once the calls are granted and BEFORE
  Linear is asked;
- `{state: 'taken', at, projectKey, capture}` replaces it, once the scrubbed capture is ready, through the box-token
  module's atomic writer (`writeValueFileAtomic`, `server/src/token/files.ts`): a 0600 temp file, fsynced, renamed over
  the record, the directory fsynced, and the temp file removed on a failure.

`projectKey` is a SHA-256 digest of the project's name (`captureProjectKey`, through the same module's `valueDigestHex`).
The once rule compares the caller's key with it, so neither the project's name nor the taker's session name is in the
record or in the capture.

Two real values do reach an answer, both by design (review 5767's A7):

- A repository measured public keeps its `owner/repo` in its URLs, because the repository is public already.
- The `not-your-programme` detail repeats the caller's own `byId`, `project` and `programme` back to that caller, who
  sent them.

Neither is in the record.

No migration was needed. A coord.db table for one row written at most twice in a box's life would cost a schema
migration for nothing, and the exclusive create is itself the once-only lock: two racing calls both read "absent", and
only one creates the file.

## How the scrub maps values

Everything is scrubbed on the server, in one pass, before anything is stored or answered. Nothing unscrubbed is logged
and nothing reaches a feed row. One scrub maps each real value to one stand-in, in the order the capture meets it: the
slots' workspaces and team keys first, then the URLs, then each call (its nodes, then its body or its error codes).

| Real value | Stand-in |
|---|---|
| The project | `project-1` |
| The session that took the capture | `session-1` |
| Workspace id | `workspace-1`, `workspace-2`, … |
| A workspace's URL key | `workspace-1-key` |
| Team key | `TEAM-A`, `TEAM-B`, … (`TEAM-AA` after `Z`); either case, so `eng` is `ENG` |
| Issue identifier (`KEY-123`, either case) | `TEAM-A-1`, `TEAM-A-2`, …, under its team's stand-in, counted per team; `key-123` and `KEY-123` are one issue |
| An issue a node names | `issue-1`, `issue-2`, … |
| Any other UUID in a string | `id-1`, … (a UUID that is a known workspace or issue keeps that stand-in) |
| A pull request URL | unchanged only for a repository the visibility lane MEASURED `public`; otherwise `https://github.com/owner-1/repo-1/pull/<n>`. An operator's override of `public` on a repository measured private or never measured does not count. |

An error code is scrubbed whole by `StandIns.code`: a code holding a known word as an underscore-bounded run (longest
known word first) becomes that word's stand-in, entire (see `w8-capture-minors.md`, its F1 row). A string of a kept body
is scrubbed by ONE regular expression in one pass over the original string.
It matches a UUID, an issue identifier or a known word (URL keys, private slugs and team keys, longest first, bordered by
non-word characters). So a stand-in is never scrubbed again: a team key `A` does not eat the `A` of `TEAM-A`. The
identifier alternative is the shaper's own grammar, `LINEAR_IDENTIFIER_SHAPE` in `server/src/linear/ops.ts`, unanchored
and derived at load. It is one definition, so a key in either case, with underscores and up to sixteen characters, is
found whether or not a node named its team. An identifier is tried before a known word at each place, so a URL key shaped
like an identifier (letters, then a hyphen and digits) takes an identifier's stand-in. It is still a stand-in.

Since fix round 2 (review 5767's F2), known words are matched in either case, and their stand-ins are looked up in the
case they are keyed in. Each string's identifiers are also met before its one pass, so a team first named by an
identifier is a known word for the whole string. The pass stays one pass.

No free text is kept, because a scrub of four kinds of value cannot show free text clean:

- **A success** keeps its parsed nodes and the `data` member of its body. GraphQL answers in `data` exactly the fields
  the query selects (`issue { id identifier team { key } }`), so every string there is one of the four kinds. Any other
  member Linear adds beside `data` (`extensions`, a partial `errors`) is dropped.
- **A failure** keeps its word and `runCcrcOp`'s own fields, plus the HTTP status of the response when one arrived. It
  also keeps the GraphQL error codes its body named (`errors[].extensions.code`), at most ten. A code must match
  `^[A-Z][A-Z0-9_]{0,63}$`; it is scrubbed, then cut to 64 characters. Linear's message, and every other string of the
  body, is never kept.

What that loses is under "Free text is never kept" in Deviations found.

## What "once" means

There is one capture per server home, for its whole life, and the first caller to reserve the record takes it:

- A capture whose every call failed is still taken. A second try is the operator's decision, not a retry.
- So is a capture whose completion failed, or that a process crash cut short: the `taking` record stays, and every later
  call answers `capture-taken`, naming when and by whom (`session-1`), with no capture to carry.
- A record that cannot be read refuses `unavailable` and never takes a second capture over it.
- Two racing calls both pass the first read. One wins the exclusive create; the other answers `capture-taken`, with what
  the record shows, and the stored capture once it is finished, to a coordinator of the same project.
- A call refused `rate-limited` creates no record, so it takes nothing, and a later call can take the capture.
- A coordinator whose own call timed out on the client (`ccrc-api`'s 30 s) reads the stored capture by calling again: the
  `capture-taken` refusal carries it. Only a coordinator of the same project gets it; any other caller is told when and
  by whom, without the capture.

To allow a second capture, the operator removes the file by hand. No door does.

Limits:

- No backup snapshots the file, and no restore brings it back. A box that loses its ccrc home loses the record, and a
  new capture becomes possible.
- The exclusive create is not fsynced (review 5751's F14, accepted). A process crash cannot lose it: the file is written
  before Linear is asked. A record left empty or torn reads as unreadable, which refuses `unavailable`. But a power loss
  of the box while the capture is being taken can lose the create itself. The record then reads absent, and the box
  allows the capture once more. The ruling accepted F14 on the ground that a lost record never allows a second capture.
  That holds for a process crash but not for a power loss, so it is stated here as it is. Once completed, the record is
  fsynced (`writeValueFileAtomic`, above).

## What the wiring wave needs from it

- The URL source: `FleetWatcher.mergedPullUrlsOf(project)` (`null` = not read yet) and `mergedPullUrls` with
  `ATTACHED_URLS_MAX`, already shared with the reader.
- The ask: `attachmentsAsk(slot, url)` in `attachedIssues.ts` is the reader's own ask, which the capture reuses. The
  capture never names `readAttachedIssues`, which is why the off guard's first pin is unchanged.
- The fixture: the stored capture's scrubbed nodes, success `data` bodies, and failure words, codes and statuses are
  Linear's real answer shapes, with no free text, safe for a public repository. Build the reader's fixture from them, at
  `callLinear`'s FetchLike. A failure's message has to be written for the fixture; none is kept.
- The reach: the capture is reached from its door only (`server/test/linking-attached-capture-reach.test.ts`). The
  wiring wave reuses the URL source and the ask, never `captureAttached`.
- The go: the wiring wave lifts both off-guard pins in its go-ahead commit, as the guard's own message says.

## What was measured

Every run went through the fleet test slice with `--maxWorkers=2`.

| Run | Result |
|---|---|
| First full run of the new tests (URL reader, capture, scrub; the door file ran 12 of 12 on its own) | 25 of 26 green. The red-first proof of each guard is the mutation rows below, each measured red and then restored. The one red: the rate-limit case expected four calls and got three, because a `RATELIMITED` answer closes the slot's lane. The answers were reordered and a separate share-refusal case added. One scrub expectation named the wrong stand-in (`TEAM-A-3` for `TEAM-A-5`) and was corrected in the test. |
| Off guard after the build | pin 1 red once: a comment in `attachedUrls.ts` named `readAttachedIssues`. Reworded; green since. |
| Off guard, mutation: `watch.ts`'s `teamLinkInputs` passes `attached: (project) => readAttachedIssues(project)` | both pins red (`no server/src file but its own names readAttachedIssues`, `no file that builds the team link's inputs passes an attached input`); reverted, green |
| Mutation: the scrub's `text` returns its input | 2 red (no leaks, and the door's stored record); reverted |
| Mutation: `captureOnceVerdict` passes a `taken` record | 2 red (the verdict case and the door's second call). The door still refused, because the exclusive create is a second guard; only the missing `at`/`by` showed. Reverted. |
| Mutation: every failure folded to one word | 6 red (each failure-word case, the kept body, the leak case and the all-failed capture); reverted |
| Mutation: ownership passes either half (`||` for `&&`) | 1 red (not your programme, and a programme homed elsewhere); reverted |
| Door censuses and client (`box-token-census`, `auth-gate`, `linking-door-refusals`, `overlord-other-lanes-census`, `ccrc-api`, `ccrc-api-closed`) | 1221 passed |
| Guards (`linking-*`, `anchors`, `citations`, `deviation-refs`, `dtbd`, `growth-*`, `ownership`, `refusal-status`, `rings`, `single-definition`, `census-*`, `watch*`) | 2 red on the first run, both fixed: the URL test's `FleetWatcher` was not quieted (`watcher-quiet-census`; it now uses `quietAtTestEnd`), and the manual's span broke across a line and named the old client name (`docs-command-names`; now one line, `overlord-api`). Then green. |
| Every server test that names `manualText` (44 files) | 5924 passed, 2 failed. Both are in `session-hook.test.ts`'s real-tmux "exact-pane hook ownership" cases. They failed again with the file run alone, and the same two fail on a clean checkout of `origin/main` on this box, so the box's tmux causes them, not this change. CI rules on them. |
| Server `tsc --noEmit -p tsconfig.json`; the test tree (`-p test/tsconfig.tests.json`) | both exit 0. The test tree first found one excess field in this run's own URL test, which was fixed. |
| PWA `tsc --noEmit`; `kit-words`, `project-linking-card` (the PWA tests that read the refusal words) | exit 0; 204 passed |

`ccrc-api.test.ts`'s byte-identical case sends about two hundred and forty real client requests. It measured 14 s on its
own and timed out at the suite's 20 s beside the rest of the file once this run's row was added. It now carries a
60 s budget of its own, and no assertion changed.

The full-suite word in the wave-done mail is the pull request's own fast run on the pushed head.

## Fix round 1 (review 5751, the coordinator's rulings)

Each item has a test written before its fix and measured red against the unfixed head (`c5b0890149`; squashed away by
the coordinator, so fetch it from origin by sha), then green. The
first run of the new and changed cases, against the unfixed code, had 20 red of 42. The red also includes the
`keepStatus` reach pin, whose name did not exist yet:

| Item | What changed | Its red, measured |
|---|---|---|
| 1. URLs read the measurement only (F1, F4) | `urlsStayFor` takes the linking reading, not the mode: a repository measured public keeps its URLs, and nothing else does. The override door is unchanged. | The door cases "an override of public on an unmeasured repository" and "measured private with an override of public" were both red (real URLs answered), as was the `urlsStayFor` case. |
| 2. Other projects, and the project and taker (F5) | `capture-taken` carries the stored capture only when the record's project is the caller's. The capture's `project` and `by` are `project-1` and `session-1`. The record keeps the project as a digest (`projectKey`), and no session name. | The door's other-project case was red (it got the capture), and so were the first-call case (`project-a` and the session name in the answer and the record) and the second-call case (the real `by`). |
| 3. Identifier grammar (F2) | The scrub's identifier alternative is `LINEAR_IDENTIFIER_SHAPE` (`ops.ts`), unanchored at load: one definition. Identifiers are keyed in upper case, so `eng-12` is `ENG-12`. | The case with `PLATFORMOPS-42`, `MY_TEAM-42`, a sixteen-character lower-case key, `eng-12` and a team no node named (`INFRASTRUCT-7`) was red: the long key came out `TEAM-A-42`. |
| 4. One pass (F3, F6) | The one-pass case now compares the whole kept body, with a team key `A` and a string `A-1 in A`. | Held on the unfixed code, which is one-pass. Under the mutation that applies `text()` twice, 4 cases go red, this one showing `TEAM-TEAM-A-1 in TEAM-TEAM-A`. Reverted. |
| 5. Free error text | A failure keeps its word, `runCcrcOp`'s fields, the HTTP status (`keepStatus`, new on `callLinear`) and Linear's error codes, scrubbed; no message and no body. A success keeps its body's `data` only. | The failure case and the success-body case were red (`errors` and the body kept), and so were the raw-capture cases that expect a status. |
| 6. The linking reading before the reserve (F7) | The door reads the project's linking reading beside the ownership read, in a `try`; a throw is `unavailable` from `captureReadyVerdict`, before the record exists. | The door case with a throwing `linkingOf` was red: a 500, with the record created and Linear asked. |
| 7. Scrub, then cut (F8) | No message is kept any more (item 5), so no message is cut. The codes are scrubbed, then cut to 64 characters. | No test can go red here: a code passes its grammar (at most 64 characters, no hyphen) before the scrub, and the scrub can only replace a whole code, so the cut never splits a stand-in. |
| 8. The ownership detail (F9) | `captureOwnerVerdict` answers the detail: `run-unreadable` says the coordinator or the home could not be read. | The door case with a throwing `claimsProgramme` was red (the detail said "does not coordinate"), and so was the verdict's unit case. |
| 9. Reached from the door only (F10) | New `linking-attached-capture-reach.test.ts`. `captureAttached` is named only by its file and `routes.ts`, the record's writers only by the store and `routes.ts`, `keepBody` only by the call layer and the capture, and `keepStatus` only by `client.ts` and `ccrcCall.ts`. Every call of the three in `routes.ts` sits inside the door's handler. | A local wiring in `watch.ts` (an import of `captureAttached` and `reserveCapture`, and a function calling both) turned 2 pins red. Reverted; `watch.ts` is byte-equal to the tip. |
| 10. Refusals in L1 (F11) | `captureReadyVerdict` decides `no-urls`, `not-configured` and the three `unavailable`s (the linking reading, the Linear store, the Linear services). The refusal pin reads its words (`ready.error`), and now refuses `no-urls` or `not-configured` as a literal in the door. | The new literal check was red on the unfixed door, and so was the verdict's unit case. What the door still writes itself is listed under "What the capture answers": none of it decides. |
| F14 | Accepted. The completion uses `writeValueFileAtomic` (fsynced, temp removed on failure); the reserve is not fsynced, and the note's limits say what a power loss can do. | |

Measured after the fixes, every run through the fleet test slice:

| Run | Result |
|---|---|
| The four capture files (capture, door, reach, refusal pin) | 42 of 42. The first green run found one more name: `client.ts`'s new comment named `keepBody`, which the reach pin counts. It was reworded. |
| Server `tsc` and the test tree; PWA `tsc` (the PWA imports `shared/linking.ts`) | all exit 0 |
| The Linear call layer, the linking suites, the door censuses, `ccrc-api`, and the whole-tree guards (`rings`, `single-definition`, `census-*`, `anchors`, `citations`, `deviation-refs`, `dtbd`, `ownership`, `growth-*`, `refusal-status`, `watcher-quiet-census`): 157 files with `--maxWorkers=2` | 5769 passed and 14 failed, every failure a timeout (`Test timed out in 20000ms`, one hook at 60000ms) in a whole-tree scanner, at a load average near 8. All 13 files passed when re-run, 12 of them as two groups. `advance-switches` timed out again in its group and passed alone, 53 of 53 in 46 s. |
| Every server test that reads the manual (42 files, as counted then; corrected below under fix round 2) | 5017 passed and 2 timed out (`ccrc-install-graphify`, `ccrc-update-fetch`) at a load average near 9. Both passed when re-run together on a quieter box: 238 passed and 9 skipped (`ccrc-install-graphify` 98 tests, `ccrc-update-fetch` 149). |

## Fix round 2 (review 5767, the coordinator's rulings)

Each item's test was written before its fix. The first run of the five test files against the unfixed head
(`4f81c5f49f`) had 24 red of 57:

- 6 were the hold's cases (`linear-rate-hold.test.ts`), whose service method did not exist yet.
- 7 were the capture's raw cases, red on `captureAttached`'s new argument (each slot with its held taker), not on a guard.
- 11 were the items' own cases, listed below.

| Item | What changed | Its red, measured |
|---|---|---|
| F2. Case (privacy) | The scrub's known words match in either case (the pattern's `i` flag). URL keys and slugs are keyed in lower case, team keys in upper case as before. Found while fixing it: a key first named by an identifier in the same string (`INFRASTRUCT-7 of INFRASTRUCT`) stayed verbatim, because the pattern was built before that identifier was met. Each string's identifiers are now met before its one pass. | The item-3 case was red: `eng` and the second `INFRASTRUCT` came through verbatim. It now has a node of team `eng`, and `eng-12`, `ENG-12 of team eng` and `INFRASTRUCT-7 of INFRASTRUCT` in one string. Two mutations each turn it red again: dropping the `i` flag, and dropping the identifier pass. |
| A5. The grant before the record (the design's §15 item 13) | See "The grant" below this table. | Door cases, all three red: a closed slot (now a 429 with the wait, no record, Linear not asked, the other slot's calls given back, and a later call takes it), a short lane, and a held slot that another caller drains mid-capture. The grant verdict's unit case was red. Mutations, each red: the record created before the grant (red in 2 cases, the closed-slot case first), the verdict passing a partial grant, no release, the taker taking afresh, the hold not checking a closed slot, and release giving back every call. |
| F1. The no-decision case | Renamed, and re-commented, to what it pins: the door writes no linking row. The lane run and its import are gone. The off guard and the reach pin are what turn red for a wiring, and the comment names them. | The ruling's second option. This case cannot go red for a wiring, which is why it was renamed. |
| A3. The race, decided in L1 | `captureOnceVerdict` also takes the exclusive create's answer (`reserved`, `taken`, or a failure) and a re-read of the record. `taken` is `capture-taken`, carrying what the re-read shows, with the stored capture for a caller of the same project. A failure is `write-failed`. The door re-reads after every create and decides nothing there. | The verdict's race arms were red: it took no answer. The door's race lost to a finished capture of the same project was red: the old branch answered only `at` and `by`. Mutations, each red: the race not counted as lost, the door not re-reading, and a literal `write-failed` in the door. The last is red in the refusal pin, which now refuses every literal but the parse word and the wiring check's. |
| A1. The capture never counts | A reach row: no capture file names `tallyAttached` or `attachedAnswer`. Its control finds both in `teamLink.ts`, where they are defined. `attachedCapture.ts`'s header cites the row. | Green on the unfixed code, since no capture file names them. A mutation that names one in `attachedCapture.ts` turns it red. |
| A2. Codes on a 401 or a 403 | Documentation only: the policy's head comment, `keepBody`'s doc and `AttachedCaptureCall`'s doc now say a 401 and a 403 keep no codes, since `callLinear` answers them by their status alone. | No behaviour changed. |
| A4. No dot | `NAME_RE` is one grammar for all four body fields: `[A-Za-z0-9_-]`, 1 to 128 characters. For `byId` and `byUuid` it is the linking doors' `IDENTITY_RE`; for `project` and `programme` it is stricter than the doors' `isWsProject`, which allows a dot (corrected by `w8-capture-minors.md`, its F4 row). | The unit case was red: each of the four names with a dot parsed. The door case was red: a `byId` with a dot answered `unknown-sender`, from attribution, instead of `bad-request`. |
| A6, A7, A8, the old head | Text in this note: CLAUDE.md's passing mention of the linking confirm, the two real values an answer carries by design, the manual readers recounted (below), and the note that `c5b0890149` was squashed away. | |

**The grant.** `LinearRateService.hold` is a new method of the one rate service:

- It takes a caller's worst case at once, as `take` does: all of it or none, and refused while the slot is closed.
- It hands back a taker. The taker's `take` of the held slot and lane draws from the hold and asks no bucket again, so
  nothing else can spend the held calls. A slot closed by Linear's own refusal still refuses it, whoever met that refusal.
- Each drawn call is settled through the service's own `settle`, and `release` gives back what was never drawn.

`holdCapture` holds each slot's calls, one per URL. `captureGrantVerdict` (L1) answers `rate-limited`, with the longest
wait, when any slot was refused, and the door then releases every hold in a `finally`. `runCcrcOp`'s `rate` is now typed
`LinearRateTaker`: the service and a hold's taker are both one. The order is every read, then the grant, then the record,
then Linear.

The hold is not a departure. It is the central-key design's §6.7 rule ("a route takes its worst case … from every bucket
before its first call and gives back what it did not spend") for a caller whose calls go out one at a time through
`runCcrcOp`. It is one method of the one service, not a second mechanism. The number issued for this round is unused.

Item 10's other translations are not owed. One went with A3: the door's race translation.

**The manual readers, recounted (A8).** Fast-plan's `manualReaders` takes a server test whose source imports
`manualText`, by `MANUAL_TEXT_IMPORT` in `.github/ci/fast-plan.mjs`: 43 files. 44 name it, and the 44th,
`ci-reach.test.ts`, names it without importing it. Both counts are the same at `4f81c5f49f`. The first round's run took
the 44 that name it, and fix round 1's 42 was a miscount of that tree. This round ran the 44.

Measured after the fixes, every run through the fleet test slice:

| Run | Result |
|---|---|
| The six capture files (capture, door, reach, refusal pin, hold, off guard) | 60 of 60. The first green run found one more name: the policy's comment on the create's answer named the store's writer, which the reach pin counts. It was reworded. |
| Mutations of the guards above, each applied, run and restored (13) | 13 red; every file byte-equal to the fix after the run |
| Server `tsc` and the test tree; PWA `tsc`, `kit-words` and `project-linking-card` (the PWA reads `shared/linking.ts`) | all exit 0; 204 passed |
| Every `linear-*` and `linking-*` suite, and every other suite that names the rate service, `runCcrcOp`'s file or the services fake | Corrected by the follow-up (review 5770's F5): the "54 files, 2121 passed" first written here does not reproduce. The review measured 57 files and 2137 passed at this run's head. Re-measured at the follow-up's tip, which adds two cases to these files: 57 files, 2139 passed. The selection, from `server/`, is `test/linear-*.test.ts`, `test/linking-*.test.ts` and every `test/*.test.ts` or `test/*/*.test.ts` whose text names `linear/rate`, `ccrcCall` or `linearServicesFake` (`grep -lE`), run as one `ccrc test -- ./node_modules/.bin/vitest run --maxWorkers=2 <files>`; see `w8-capture-minors.md`. |
| Tree guards (`anchors`, `box-token-census`, `ccd-contexts`, `citations`, `deviation-refs`, `growth-*`, `ownership`, `refusal-status`, `oss-metadata`, `rings`, `census-*`, `single-definition`) | 100 files: 2686 passed, 3 skipped |
| Every server test that names `manualText` (44 files) | 5929 passed, 18 skipped |

## Deviations found

The coordinator issued this wave a block of three numbers. The two departures below carry no number in this note,
because `deviation-refs.test.ts` refuses a number above the plans' defined high-water and `dtbd.test.ts` refuses a
placeholder. The coordinator defines them in the ledger: the first two numbers of the block, in the order below. The
third is not used.

- **No CLAUDE.md sentence (`no-claude-md-sentence`).** The brief lists "the CLAUDE.md sentence that census checks" among a box-token door's fixed costs. For this
  door there is none:
  - The census's CLAUDE.md check (`CLAUDE.md's box-token bullet is TRUE`) derives the lanes it must name from
    `requireMailToken` in the coordination routes.
  - The linking doors check the token in their own `onRequest`. CLAUDE.md names the linking confirm once, in passing
    (the Overlord inbox doors "sit in `auth/gate.ts`'s EXEMPT table like the linking confirm"), as a comparison, not as a
    lane it counts or a sentence the census checks. It does not name the suggest door. (Review 5767's A6 corrected the
    first version of this line, which said CLAUDE.md names neither. The conclusion stands.)
  - It states no lane count.

  No sentence was added, so CLAUDE.md carries no prose that nothing pins. The census is green with the door counted in
  `LINKING_LANES` and in every count word it reads.
- **Free text is never kept (`free-text-dropped`; it replaces the first round's `free-text-scrub-limit`, by fix round 1's
  ruling).** The brief asked for each call's raw body to be kept. A scrub of four kinds of value cannot show free text
  clean, so free text never reaches the capture, and the raw body is not kept whole:
  - A success keeps its body's `data` member only (the query's selection).
  - A failure keeps no body. It keeps its word, the HTTP status of the response, and Linear's error codes, scrubbed.

  What is lost, and kept nowhere:
  - Linear's error message, which is the human-readable reason a call failed.
  - Every other string of a failure body: `extensions` beyond `code` (such as `type` or `userPresentableMessage`) and
    `locations`/`path`.
  - Any member of a success body beside `data`.

  So the fixture cannot show how Linear words a failure. The wiring wave writes a neutral message where its fixture needs
  one.
