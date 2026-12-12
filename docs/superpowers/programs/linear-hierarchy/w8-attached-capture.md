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
13. `capture-taken` or `write-failed`: what the exclusive create answered (a racing call won, or the record could not be
    created).

Everything up to here asks Linear nothing and takes nothing.

The door still writes three refusals itself, and none of them decides anything. Words 2 and 13 translate what a parser or
an act answered: the parser named a field, or the create answered taken or failed. Word 3 is a wiring check: an option
the server did not pass.

The record is one file in the ccrc home, `linking-attached-capture.json`, written twice at most:

- `{state: 'taking', at, projectKey}` is created with an exclusive create (`wx`) BEFORE Linear is asked;
- `{state: 'taken', at, projectKey, capture}` replaces it, once the scrubbed capture is ready, through the box-token
  module's atomic writer (`writeValueFileAtomic`, `server/src/token/files.ts`): a 0600 temp file, fsynced, renamed over
  the record, the directory fsynced, and the temp file removed on a failure.

`projectKey` is a SHA-256 digest of the project's name (`captureProjectKey`, through the same module's `valueDigestHex`).
The once rule compares the caller's key with it, so neither the project's name nor the taker's session name is in the
record or in any answer.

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
| Team key | `TEAM-A`, `TEAM-B`, … (`TEAM-AA` after `Z`) |
| Issue identifier (`KEY-123`, either case) | `TEAM-A-1`, `TEAM-A-2`, …, under its team's stand-in, counted per team; `key-123` and `KEY-123` are one issue |
| An issue a node names | `issue-1`, `issue-2`, … |
| Any other UUID in a string | `id-1`, … (a UUID that is a known workspace or issue keeps that stand-in) |
| A pull request URL | unchanged only for a repository the visibility lane MEASURED `public`; otherwise `https://github.com/owner-1/repo-1/pull/<n>`. An operator's override of `public` on a repository measured private or never measured does not count. |

A string of a kept body, and an error code, is scrubbed by ONE regular expression in one pass over the original string.
It matches a UUID, an issue identifier or a known word (URL keys, private slugs and team keys, longest first, bordered by
non-word characters). So a stand-in is never scrubbed again: a team key `A` does not eat the `A` of `TEAM-A`. The
identifier alternative is the shaper's own grammar, `LINEAR_IDENTIFIER_SHAPE` in `server/src/linear/ops.ts`, unanchored
and derived at load. It is one definition, so a key in either case, with underscores and up to sixteen characters, is
found whether or not a node named its team. An identifier is tried before a known word at each place, so a URL key shaped
like an identifier (letters, then a hyphen and digits) takes an identifier's stand-in. It is still a stand-in.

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
| Every server test that reads the manual (44 files) | 5924 passed, 2 failed. Both are in `session-hook.test.ts`'s real-tmux "exact-pane hook ownership" cases. They failed again with the file run alone, and the same two fail on a clean checkout of `origin/main` on this box, so the box's tmux causes them, not this change. CI rules on them. |
| Server `tsc --noEmit -p tsconfig.json`; the test tree (`-p test/tsconfig.tests.json`) | both exit 0. The test tree first found one excess field in this run's own URL test, which was fixed. |
| PWA `tsc --noEmit`; `kit-words`, `project-linking-card` (the PWA tests that read the refusal words) | exit 0; 204 passed |

`ccrc-api.test.ts`'s byte-identical case sends about two hundred and forty real client requests. It measured 14 s on its
own and timed out at the suite's 20 s beside the rest of the file once this run's row was added. It now carries a
60 s budget of its own, and no assertion changed.

The full-suite word in the wave-done mail is the pull request's own fast run on the pushed head.

## Fix round 1 (review 5751, the coordinator's rulings)

Each item has a test written before its fix and measured red against the unfixed head (`c5b0890149`), then green. The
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
| Every server test that reads the manual (42 files) | 5017 passed and 2 timed out (`ccrc-install-graphify`, `ccrc-update-fetch`) at a load average near 9. Both passed when re-run together on a quieter box: 238 passed and 9 skipped (`ccrc-install-graphify` 98 tests, `ccrc-update-fetch` 149). |

## Deviations found

The coordinator issued this wave a block of three numbers. The two departures below carry no number in this note,
because `deviation-refs.test.ts` refuses a number above the plans' defined high-water and `dtbd.test.ts` refuses a
placeholder. The coordinator defines them in the ledger: the first two numbers of the block, in the order below. The
third is not used.

- **No CLAUDE.md sentence (`no-claude-md-sentence`).** The brief lists "the CLAUDE.md sentence that census checks" among a box-token door's fixed costs. For this
  door there is none:
  - The census's CLAUDE.md check (`CLAUDE.md's box-token bullet is TRUE`) derives the lanes it must name from
    `requireMailToken` in the coordination routes.
  - The linking doors check the token in their own `onRequest`, and CLAUDE.md names none of them (suggest and confirm
    neither).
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
