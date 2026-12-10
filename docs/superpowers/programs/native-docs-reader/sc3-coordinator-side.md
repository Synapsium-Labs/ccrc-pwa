# Section comments SC3: the coordinator's side (native Docs reader wave 83)

The task note of wave SC3 of `docs/superpowers/plans/2026-11-30-docs-section-comments.md` (spec beside it, §7 to §10). It
records what was measured: each check's command, the tree it ran on and its counts, red first, then green, then each
mutation row alone and restored. Every test ran through `ccrc test`, one file at a time, in the foreground, from `server`:
`ccrc test --remote -- ./node_modules/.bin/vitest run --maxWorkers=2 test/<file>.test.ts`, on the test box unless it says
"local". Base: `main` at `26fd3fcb88` (SC2 merged). Where a test was written after its code, it says so: red first means
first.

## 1. Task 0: what SC2's last review carried

The coordinator's rulings on the review's F1 to F8 and its two observations, each in its own commit.

| Item | What changed | Red | Green |
|---|---|---|---|
| F6, the no-words scan | four missed shapes planted as CONTROL rows, each beside the same shape naming an id: single quotes around an interpolation inside a template, a whole object serialised into a sink (and a bare whole request), bracket access to a word, a word renamed by a destructure or an alias | `6be446c3fd` (the test alone): **4 failed, 11 passed (15)** | `7d167c1c43`: the scan reads a call's arguments as code (a template's `${}` stays code, a quoted name in brackets stays a name), skips every object key and never a value, and catches a serialiser, a whole carrier and a name the file binds to a word: **15 passed (15)** |
| F8, the one-writer guard | a write whose verb and table sit on different lines, for `UPDATE`, `INSERT` and `DELETE`, with a read across lines and a commented verb as controls | `3d9cfd2022`: **1 failed, 2 passed (3)** | `58fd272d23`: the WRITE arm asks the file's code lines joined: **3 passed (3)** |
| F7, the moved-binding case | one accept after the last restore, so a drifted restore reads red | written after the case it guards | **16 passed (16)**; the restore drifted (`coordinatorUuid = 'u-9'`): **1 failed, 15 passed (16)**; restored, 16 |
| F5, the containment check | the plan's SC2.2 names it (Interfaces and Step 1) and row SC2-M11 records its mutation | | SC2-M11 below |
| F1 to F4, words | the store's header (the watcher reaches the erase through the store's method), the composition's sentence (the send and list deps are the store file's functions bound in the composition root; reworded, nothing moved), the heading test's residual header (the Setext arm's indent and marker refusals), the SC2 note's section 2 (the repository-instructions packet was dropped) and its single-definition count | | heading **39**, send **26**, destination **21** |
| Observation, the vanished ref | the spec's §4 states the residual: a deleted or pruned served ref keeps `version-unreadable` (503, retry) though a retry cannot succeed; no new word; the reader's words are SC4's | | |

The single-definition count: the review counted 57 files and 1,783 tests because vitest's path filter
`test/single-definition` also matches `single-definition-pin.test.ts` (two tests) beside the directory. The directory alone,
by glob on the test box: **56 files, 1,780 passed and 1 skipped (1,781)**, before and after this wave.

## 2. What SC3 built

- **The coordinator's three doors**, `server/src/coord/docCommentsCoordRoutes.ts` (L4, C5), registered from
  `server.ts#buildServer`: `GET /api/programmes/:slug/doc-comments` (the open comments, no words, no label),
  `POST /api/doc-comments/:id/read` (the record and its envelope, Read stamped once: D-9234) and
  `POST /api/doc-comments/:id/answer` (one answer, Read stamped if unset; the same answer replays, another is
  `already-answered`). Each takes the box token before any await, then the id and the caller's pair (and the answer's text
  rule) before any read, then attribution (`attributionVerdict`), then, with no await between them, the comment's read,
  `claimsProgramme` on its programme and the write. A missing comment, another programme's, and one of a programme the caller
  no longer leads answer `comment-not-yours` with one detail (`DOC_COMMENT_NOT_YOURS_DETAIL`), as does a list of a slug the
  caller does not lead. A store that cannot be read answers `unavailable`.
- **The envelope**, `envelope.ts#renderDocCommentEnvelope` (D-9235), info string `ccrc-doc-comment`.
- **The answer notice**: after a first answer commits, one `coord` notice in mode `push`, "A coordinator answered comment
  17 (programme-a)"; a replay raises none, so no dedupe key.
- **Notify**, `POST /api/doc-comments/:id/renotify` in the reader file, behind the account gate. The recipient words are the
  destination read's own `ownerOf` and `recipientOf`, over the comment's own programme (`programmeFactsOf`); the transaction
  (`notifyInTx`) re-reads the comment and the binding.
- **Three refusal words** in `DOC_COMMENT_REFUSALS`: `comment-not-yours` 404, `already-answered` 409, `not-queued` 409.
- **The client's three rows** and **the reference page** `ccd/coordinator-skill/references/doc-comments.md`, named in the
  installer's required list (`REQUIRED_REFS`, `ccd/install-coordinator-skill.sh`), which `wrapper-roster-fixture`'s I8
  case holds equal to that directory. The first push missed the installer: that case was the fast run's one red on the
  first tip (`server 8/12`), and the second push names the page there (`faba716586`).

### Decisions made in the build, for the review to weigh

- **An erased, answered comment replays any answer** (`answerVerdict`): its answer digest is gone, so nothing can be
  compared; the first answer stands, nothing is written and nothing is raised. This is the send's erased-key rule (§6).
- **Notify refuses `owner-changed`** when the binding moved during its registry reading, reusing the send's word (409); the
  spec's §7 names no word for that race.
- **The coordinator's list names documents** (project, section, path, commit, ref), as the spec's §7 table says, so a path
  reaches the coordinator outside the envelope there; the words and the heading do not.
- **The read's record carries no words**: the words and the heading reach the coordinator only inside the envelope, and
  `comments read` prints the envelope alone. The path does not stay inside it: the read's JSON record carries the pin
  (`recordOf`'s `pin`, with its path and served ref) beside the envelope, as the list names documents by design. Corrected
  in fix round 1 (review 4591 F9); this note said the path reached the coordinator only in the envelope.
- **No capability gate on the client rows**: an older server answers the route's 404. The cap-reader count does not move.

## 3. Red first, then green

| Task | Red | Green |
|---|---|---|
| SC3.1 `doc-comments-coord` | before any code: the file failed to load (no door module), no test ran | `e89c588dee`: **15 of 16**, the armed composition case red until the gate's EXEMPT rows; `594cf92280`: **16 passed (16)** |
| SC3.2 `doc-comments-envelope` | **written after the renderer** (`e89c588dee` built it with the doors), so not red first; proved by SC3-M2 | **22 passed (22)** |
| SC3.3 `doc-comments-answer-notice` | **written after the notice** (built with the answer door), so not red first; proved by SC3-M3 | **3 passed (3)** |
| SC3.4 `doc-comments-renotify` | before any code: **7 failed (7)** | `7ee7c57bb6`: **7 passed (7)** |
| SC3.5 `ccrc-api-comments` | `4bf71028e1`, before any client change: **7 failed (7)** (no such verb) | `4d830d5a31`: **7 passed (7)** |
| SC3.5 the install suite | the page's assertion was written after the page | `install-coordinator-skill` **26 passed (26)** |

What history can show (review 4591 F11f): the red states of SC3.1 and SC3.4 above were measured in the working tree before
their code, but each test file was committed in the same commit as its code (`e89c588dee`, `7ee7c57bb6`), so no commit shows
them red. Only SC3.5's `ccrc-api-comments` has a red commit of its own (`4bf71028e1`). Fix round 1 commits every red test
before its code.

## 4. Mutation rows, each alone and restored

| Row | File | Mutation | Red |
|---|---|---|---|
| SC2-M11 | `server/src/docs/routes.ts#pinnedShow` | the containment answer not asked (`&& false` on the committed arm) | `doc-comments-pinned-read` **3 failed, 13 passed (16)**: not-contained, unmeasured, and a draft head not on its branch; restored, 16 |
| SC3-M1 | `docCommentsCoordRoutes.ts` | the read door's `claimsProgramme` dropped (another programme's comment readable) | `doc-comments-coord` **1 failed, 15 passed (16)**: the case of a missing comment, another programme's, the old coordinator after a hand-over and an ended programme's; restored, 16 (corrected in fix round 1, review 4591 F10: this row said 1 of 15; the file had 16 cases) |
| SC3-M2 | `envelope.ts` | the fence computed over the comment alone | `doc-comments-envelope` **1 failed, 21 passed (22)**: the whole-envelope fence length case. The label and path lines start with their prefixes (`heading: `, `document: `), so no run in them can stand alone on a line and close a fence; the case that reds is the one that pins the fence's length over the whole envelope. Restored, 22 |
| SC3-M3 | `docCommentsCoordRoutes.ts` | a replayed answer raises the notice | `doc-comments-answer-notice` **1 failed, 2 passed (3)**; restored, 3 |
| SC3-M4 | `docCommentsStore.ts#notifyInTx` | the replay skipped, so one incarnation is mailed twice | `doc-comments-renotify` **2 failed, 5 passed (7)**; restored, 7 |

## 5. The envelope, proved by attack

`server/test/doc-comments-envelope.test.ts` reads every envelope back as a Markdown reader reads a fence (CommonMark: the
block ends at the first line of at least the opener's backticks, up to three spaces in, nothing after but spaces), and
asserts one block (the closing fence is the last line), one header equal to the server's facts, and one body that carries
the attack byte for byte. Each attack in the comment, the label and the path (a multi-line attack reaches the label and the
path as its first line, since both are one line): a run of three backticks, of five, of nine; a forged header line
(`comment: 99`, `programme: programme-z`); a forged separator (`--`, then `state: answered`); and a closing fence followed by
an instruction and a new opener. **18 cases, each one block, one header, one body.** Beside them: the fence is one backtick
longer than the longest run anywhere (eleven for a run of ten in the label), Markdown and HTML are carried as bytes, the
version line names the commit, and an erased comment's envelope carries its times in the header and no comment.
**22 passed (22).**

Fix round 1 (review 4591 F1, F3, F6). The reader now also breaks lines at CRLF, CR, the line separator and the paragraph
separator. The attacks gain runs of three and five backticks alone on a line (the inline runs closed nothing, so they
discriminated nothing), a carriage return with a closing fence and an instruction, line and paragraph separators around a
fence, and zero-width characters between and after backticks: **twelve attacks, each in the comment, the label and the
path, 36 cases**. The path now stands in two lines, the header's `path:` and the body's `document:`, and each path case
checks both. The header's `path:` line is the repository path for every section, pinned by literal directories. A path or
section the document grammar refuses (a line end, a format character, `..`, an absolute path, a section that is no
section) prints `path: (not a document path)` and leaves the head's line count unchanged. The data note names the
coordinator skill's `references/doc-comments.md`, and the page ships. Red first: **42 failed, 3 passed (45)** at
`705e19fcaa`; green: **45 passed (45)** at `8c38e05105`.

## 6. No words leak: the new sinks

The scan (`doc-comments-no-words.test.ts`) covers the new door file and the notice sink (`notice`, `docCommentAnsweredNotice`)
and skips comment lines (prose is no call): **17 passed (17)**.

The run, through the real composition with sign-in armed: a comment whose words and heading carry a marker is sent, then
listed, read by its coordinator, refused to another session (`comment-not-yours`), answered with the marker in the answer,
answered again (a replay), answered otherwise (`already-answered`), answered by the other session, and notified again. The
marker stands in `doc_comments.text`, `doc_comments.label` and `doc_comments.answer` and in the read door's answer, and
nowhere else: not in the list, a receipt, the replay, a refusal, Notify's answer, any other table of `coord.db`, any file of
the fixture HOME, or any console line.

Corrected in fix round 1 (review 4591 F4). As first built, this section said the run also reached the answer notice and the
feed. It did not: the run's composition had no notify log and no push service, so the notice recorded nothing, archived no
feed row and pushed nothing, and only `doc-comments-answer-notice` guarded its words. The rig now takes `notices` (a notify
log and a push double). The run finds the answer notice once in the console's ring, once in `feed_events` and once in the
pushes, and the marker in none of them. The reviewer's mutant, the notice body made to carry the request body's values,
turns this file red, beside the answer-notice test's 1 of 3. The count is corrected in fix round 2 (review 4606 F2): the
1 of 17 first written here was measured before the same commit added F5's cases, and the file holds 20. See FR1-M3 in §9.

What the run does not search (review 4606 F5): the runner's arguments (`CommentsRig.calls`, the ccd and tmux argv the
composition sends to the fleet). A word sent to the fleet as an argument would not be found here. The send door's pinned
read does call the runner, by design: it sends the document's path to the fleet (`docs-show … --path <path>`), because the
path must reach the fleet to be read, so a marker in the path is in the rig's recorded calls. What this run does not search
is those arguments. A door that sent a comment's words or its answer to the runner would need this run to search them.

The scan, in fix round 1 (review 4591 F5): the carrier names gain the door file's own (`raw`, `envelope`, `f`, `before`), and
an alias through a cast counts (`const raw = (req.body as { text?: string })?.text;`), each with a control row and a passing
control beside it. No scanned file makes a false hit. Planted in the door file and run (removed after),
`console.warn(envelope)`, `console.warn('x', f)` and a cast alias handed to `refuseRoute` are each listed by name. Member
access stays out of the carriers (`f.id` and `ask.requestId` are fields); the file's header states it as a limit, and a
passing control row pins it, so a word reached through `req.body` is the run's to catch, not the scan's.
**20 passed (20).**

## 7. The held files and the counts

Peer packets, each the exact unified diff against `main` at `26fd3fcb88`, additive where the file allowed it, each applied
after a yes and compared byte for byte with its packet:

- the Flows wave 3b worker's files (`gate.ts`, `auth-gate.test.ts`, `box-token-census.test.ts`,
  `overlord-other-lanes-census.test.ts`, `README.md`): a first packet refused (the census's number-word list ended at one
  hundred and fourteen), a corrected one approved, and a third of three sorted EXEMPT keys approved. Whoever lands second
  re-derives the counts; that branch adds one more lane (one hundred and eighteen together).
- the Kit wave 6 worker's files (`ccd/ccrc-api`, `ccrc-api.test.ts`, `ccrc-api-closed.test.ts`): two packets approved.
  That branch adds one row (`kit.route`); whoever lands second re-derives the count words.
- I said yes to the Flows worker's one-line comment hunk in `server.ts` on their branch.

Counts, derived by the suites: routes **374 to 378** scanned, **371 to 375** HTTP, exempt **125 to 128**, gated **246 to
247**, flag-aware **48 to 49**; box-token lanes **111 to 114** machine and **114 to 117** in all (coordination routes 39,
unchanged); client rows **110 to 113**. `CLAUDE.md` is unchanged (the coordinator's ruling); no test needed it.

**The sync with `main` at `8ff9f4fa5e` (#3970, Flows wave 3b, landed after the wave-done).** The coordinator's merge probe
answered 1: nine files, 22 hunks, every one a count, a list or a row that both sides grew. The branch merged that commit (a
merge, no rebase). Every hunk kept both sides' rows: the flow outcome door and the three comment doors in `gate.ts`'s EXEMPT
table, the censuses and the lane lists; `programme.outcome` and the three `comments.*` rows in the client's pins. Each count
was re-derived by its suite on the merged tree, not added. On that tree: routes **379** scanned, **376** HTTP, exempt
**129**, gated **247**; box-token lanes **115** machine and **118** in all; client rows **114**. The files nobody held went
under a claim of mine. The four held files took a packet each (the exact resolution against that `main`, both sides kept):
the Flows wave 4a worker said yes to `gate.ts` and `README.md`, after a clean three-way merge against its own branch;
the Kit wave 6 worker said yes to `ccd/ccrc-api` and its two pin tests, and said that whichever of #3980 and this branch
lands second takes the union, 115 rows. The merge was committed only after both yeses.

## 8. Everything run at the tip

On the test box, one file at a time: `doc-comments-coord` 16, `-envelope` 22, `-answer-notice` 3, `-renotify` 7,
`ccrc-api-comments` 7, `doc-comments-heading` 39, `plain-note` 6, `doc-comments-owner` 38, `-destination` 21, `-pinned-read`
16, `-send` 26, `-send-tx` 16, `-push` 2, `-erase` 12, `-no-words` 17, `docs-read-index` 8, `auth-gate` 470,
`box-token-census` 108, `secret-mask` 99 and 1 skipped, `overlord-other-lanes-census` 56, `mail-routes` 62, `coord-envelope`
21, `mail-envelope-parse` 38, `ccrc-api` 447, `ccrc-api-closed` 52, `ccrc-api-mail-quote` 16, `coordinator-skill` 291,
`skill-size-ratchet` 32, `install-coordinator-skill` 26, `refusal-status` 28, `deviation-refs` 35, `anchors` 9, `citations` 4,
`growth-check` 63 and 3 skipped, `ownership` 15, `coord-policy-rings` 23; the rings directory **12 files, 138**; the
single-definition directory **56 files, 1,780 and 1 skipped**. All passed. That list did not hold
`wrapper-roster-fixture`, which the first push's fast run found red (the installer's required list lacked the new page);
after the fix it is **18 passed (18)**, and `install-coordinator-skill` stays 26.

On the merged tree (after the sync with `8ff9f4fa5e`), on the test box, one file at a time: `auth-gate` 471, `box-token-census`
109, `overlord-other-lanes-census` 56, `ccrc-api` 453, `ccrc-api-closed` 53, `ccrc-api-comments` 7, `wrapper-roster-fixture`
18, `secret-mask` 100 and 1 skipped, `install-coordinator-skill` 26, `deviation-refs` 35 (after a fetch of `main`), `anchors`
9, `citations` 4, `doc-comments-coord` 16, `doc-comments-no-words` 17; the rings directory **12 files, 138**; the
single-definition directory **56 files, 1,780 and 1 skipped**. All passed. Both compile checks exit 0. A first round of
these runs fell back to the loaded fleet box, because the merge's paths were still unmerged in the index. Three
`secret-mask` cases that time typed echo and two whole-tree scans timed out there at 20 s, with load up to 12. Each
passed on the test box once the resolution was staged.

Compile checks, local, after installing the agent, design-system and app packages from their lockfiles, with
`GOMEMLIMIT=1GiB GOGC=20` and `--checkers 1`: the server's own project, exit 0; the tests project
(`test/tsconfig.tests.json`), exit 0, after it found one rig of the send test missing Notify's deps (fixed in `7ac0ca007f`).
The separate `typecheck-tests` guard, run locally with the same memory target, did not finish: after about twenty minutes
with the test slice at 9.9 of its 10 GiB cap it was stopped, unmeasured (it does not load on the test box, as SC2's review
found). The two direct compile commands above are the measurement. No browser run was owed: nothing under the app or the
design system changed.

The spec's §7 states the two build decisions of §2 here (Notify's `owner-changed`, the erased answer's replay).

## 9. Fix round 1 (the first review's twelve findings, as the coordinator ruled them)

Every file of the round is under this wave's own claims, so no packet was owed. Commits, in order:

| Commit | Finding | What |
|---|---|---|
| `705e19fcaa` | F1, F3, F6 (red) | the envelope test: the `path:` line for every section, a refused path or section kept out of the head, the data note naming the page, twelve attacks in three places: **42 failed, 3 passed (45)** |
| `8c38e05105` | F1, F3 | the renderer's `path:` line (`docRepoPath` over a section and path the grammar admits, else `(not a document path)`), the data note naming `references/doc-comments.md`, the page's command `git show '<version>:<path>'`: **45 passed (45)** |
| `31dacd631d` | F2, F11a, F11b (red) | the slug cases, an erased comment never answered, the order case on a comment the caller does not own. Its slug case was red for the wrong reason, a unique index (a coordinator leads one programme), not the grammar |
| `cd9e8fec21` | F2 (red, corrected) | the slug case renames the caller's one programme; against the old secret-slot grammar: **1 failed, 19 passed (20)**, `Programme-A` refused |
| `8402ebaf9a` | F2 | `docCommentsPolicy.ts#parseProgrammeSlug`, `shapeProgramSlug` held exactly, in the list door: **20 passed (20)** |
| `e1b11c7116` | F4, F5 | the rig's `notices`, the run's search of the ring, `feed_events` and the push; the scan's carriers and cast alias: **20 passed (20)** |
| `d1691afb7f` | F11c, F11d, F11e | Notify's in-transaction re-check, the client's `no-jq` refusal, the one-writer control naming the table |
| this round's last commit | F7, F8, F9, F10, F11f, F12 | D-9235's reason and the residuals in the plan and spec §7; this note; the word census comment |

New mutation rows, each alone, then restored:

| Row | Mutation | Red |
|---|---|---|
| FR1-M1 | the list query's `AND erasedAt IS NULL` dropped | `doc-comments-coord` **1 failed, 19 passed (20)**: the erased-and-never-answered case |
| FR1-M2 | the read door asks ownership before attribution | `doc-comments-coord` **2 failed, 18 passed (20)**: the order case on a comment the caller does not own, and the armed composition case |
| FR1-M3 | the notice body carries the request body's values (the reviewer's mutant) | `doc-comments-no-words` red. Re-measured in fix round 2 (review 4606 F2) on the 20-case file, with the mutant spelled `body: n.body + Object.values(req.body as object).join(' ')`: **1 failed, 19 passed (20)**, the case "read and answered by its coordinator" (`feed_events.body` holds the marker). The review measured **2 failed, 18 passed (20)** with its own spelling, the second being the door file's scan case; that spelling was not given, so this note keeps the count it could reproduce. `doc-comments-answer-notice` 1 of 3; `doc-comments-coord` stays 20. First written here as 1 of 17, measured before F5's cases joined the same commit |
| FR1-M4 | `notifyInTx` without its `not-queued` arm | `doc-comments-renotify` **1 failed, 7 passed (8)** |
| FR1-M5 | the client's jq check for `comments read` removed | `ccrc-api-comments` **1 failed, 7 passed (8)** |
| FR1-M6 | the one-writer guard's WRITE arm reads the unfiltered file | `single-definition/doc-comments` **1 failed, 2 passed (3)**: the commented-write control |
| FR1-M7 | `console.warn(envelope)`, `console.warn('x', f)` and a cast alias into `refuseRoute`, planted in the door file | `doc-comments-no-words`: the door file's scan case lists exactly those three calls (the run reds too, on the console line) |

Not changed, as ruled: the three older doors with the secret-slot slug check (their owners are told), the skill's index
line (the coordinator's instructions-only pull request), the behaviour of every residual. D-9235's reason now states what
the second renderer really differs in (a mail envelope also carries sender-written lines above its separator) and that it is
`fenceFor`'s third user. The residuals stand in D-9234 and spec §7: a lost read answer leaves Read; an erased comment never
answered takes a Read and an answer (a follow-up); the answer's notice is at most once; after a hand-over a comment the old
coordinator Read cannot be re-notified, and the heir's list covers it. The word census comment (`isDocCommentWord`) names the
fence info string as the one word it adds by hand.

Run at this round's tip, on the test box, one file at a time; all passed: `doc-comments-coord` 20, `-envelope` 45,
`-answer-notice` 3, `-renotify` 8, `ccrc-api-comments` 8, `-heading` 39, `plain-note` 6, `-owner` 38, `-destination` 21,
`-pinned-read` 16, `-send` 26, `-send-tx` 16, `-push` 2, `-erase` 12, `-no-words` 20, `docs-read-index` 8, `auth-gate` 471,
`box-token-census` 109, `secret-mask` 100 and 1 skipped, `overlord-other-lanes-census` 56, `mail-routes` 62,
`coord-envelope` 21, `mail-envelope-parse` 38, `ccrc-api` 453, `ccrc-api-closed` 53, `ccrc-api-mail-quote` 16,
`coordinator-skill` 291, `skill-size-ratchet` 32, `install-coordinator-skill` 26, `wrapper-roster-fixture` 18,
`refusal-status` 28, `deviation-refs` 35, `anchors` 9, `citations` 4, `growth-check` 63 and 3 skipped, `ownership` 15,
`coord-policy-rings` 23; the rings directory **12 files, 138**; the single-definition directory **56 files, 1,780 and 1
skipped**, after `advance-switches` timed out once at 20 s in the directory run and passed alone, 53. Both compile checks
exit 0.

## 10. Fix round 2 (the second review's findings, as the coordinator ruled them)

The one important finding: the send door admits a path holding a single quote, and the page had a coordinator type
`git show '<version>:<path>'`. On a fixture repository, a file named `x'$(touch INJECTED)'.md` ran the substitution, in a
session that runs with permissions bypassed. Ruled deny by default, in the renderer: the head prints a path only when every
character is a Unicode letter or digit, `.`, `_`, `-` or `/` (`envelope.ts#isCommandSafeDocPath`, one pure function with its
own cases), and any other path prints the existing fallback, `(not a document path)`. Such a path is safe in the page's
command with or without its quotes. The page keeps its command and now says what the fallback means (the path holds a
character the command must not carry, or is no document path) and what to do then: run no command built from any line of
the envelope; the `document:` line is for reading, never for a shell; weigh the comment with its heading and answer or
decline it. The `document:` line keeps printing the section and path inside the fence, and round 1's attacks hold for it.
The spec's §7 and D-9235 say the narrower rule.

| Commit | Finding | What |
|---|---|---|
| `b82d9fd447` | F1 (red) | the page's command, read from the page itself and typed literally with an envelope's head values on a fixture repository: it shows the document in every section, and a path holding a quote, a substitution, a backtick, `$`, `;`, `&`, `\|`, `<`, a space or `*` must print the fallback and create nothing in the working directory; the decider's own cases. **10 failed, 39 passed (49)** |
| `1481cc804c` | F1 | `isCommandSafeDocPath` in the path rule; the page's paragraph on the fallback; the injection case types the command and reads the working directory before the head's line. **49 passed (49)** |
| `fee606fb81` | F3, F4 | the zero-width cases say what they pin (the character carried as data; the defence is the strip upstream and the path grammar); a slug with a trailing or leading encoded space is bad-request |
| `acba268b54` | F2, F5 | FR1-M3's count, the runner-argument statement in §6, this section, the spec's and D-9235's narrower rule |
| the merge of `main` at `fae0add697` | (#3994) | a clean merge (the probe answered 0) |
| this round's last commit | the shared predicate | `parseProgrammeSlug` asks `isProgramSlug` (`shared/ledgers.ts`, from #3994) and keeps its name, callers and answer; this note's lines |

Mutation rows, each alone, then restored:

| Row | Mutation | Red |
|---|---|---|
| FR2-M1 | the decider admits a single quote | `doc-comments-envelope` **2 failed, 47 passed (49)**: the decider's refusal case and the injection case (`x'y.md` printed, a broken quote) |
| FR2-M2 | the decider admits every path | `doc-comments-envelope` **9 failed, 40 passed (49)**: the injection case fails on the file the typed command created (`INJECTED` in the working directory), and the path attack cases print their paths |
| FR2-M3 | `parseProgrammeSlug` without its equality half | `doc-comments-coord` **1 failed, 20 passed (21)**: the trailing encoded space case |

F6 needed no change: every file of round 1 was under this wave's own claims. Round 2's files are under them too (claim
8558), so no packet was owed again.

Run at this round's tip, on the test box, one file at a time; all passed: `doc-comments-coord` 21, `-envelope` 49,
`-answer-notice` 3, `-renotify` 8, `ccrc-api-comments` 8, `-heading` 39, `plain-note` 6, `-owner` 38, `-destination` 21,
`-pinned-read` 16, `-send` 26, `-send-tx` 16, `-push` 2, `-erase` 12, `-no-words` 20, `docs-read-index` 8, `auth-gate` 471,
`box-token-census` 109, `secret-mask` 100 and 1 skipped, `overlord-other-lanes-census` 56, `mail-routes` 62,
`coord-envelope` 21, `mail-envelope-parse` 38, `ccrc-api` 453, `ccrc-api-closed` 53, `ccrc-api-mail-quote` 16,
`coordinator-skill` 291, `skill-size-ratchet` 32, `install-coordinator-skill` 26, `wrapper-roster-fixture` 18,
`refusal-status` 28, `deviation-refs` 35, `anchors` 9, `citations` 4, `growth-check` 63 and 3 skipped, `ownership` 15,
`coord-policy-rings` 23; the rings directory **12 files, 138**; the single-definition directory **56 files, 1,780 and 1
skipped**, after `advance-switches` timed out at 20 s in the directory run again and passed alone, 53. Both compile checks
exit 0.

**The shared slug predicate.** `main` moved to `fae0add697` (#3994), which added one shared predicate, `isProgramSlug` in
`shared/ledgers.ts`, and a ratchet in the single-definition vocabularies guard: the untrimmed-shape test may be written only
by that predicate and the six copies older than it. `parseProgrammeSlug` wrote it too. Merged first, then red on the merged
tree before the change: `vocabularies` **1 failed, 170 passed (171)**, naming `server/src/coord/docCommentsPolicy.ts` as a
holder outside the list. Then `parseProgrammeSlug` answers the slug when `isProgramSlug` says yes and null otherwise, with no
copy of the grammar: `vocabularies` **171 passed (171)**. The slug cases run unchanged: `doc-comments-coord` **21 passed
(21)**. FR2-M3's row above was measured on the old body; the equality half now lives in the shared predicate, which #3994
owns. Counts re-checked at the merged head, since #3994 added no route: `auth-gate` 471, `box-token-census` 109,
`overlord-other-lanes-census` 56, `ccrc-api` 453, `ccrc-api-closed` 53, all passed, so no count in this note moved. Also
passed: `doc-comments-no-words` 20, `single-definition/doc-comments` 3, `doc-comments-envelope` 49. Both compile checks
exit 0.
