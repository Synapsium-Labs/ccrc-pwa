# Section comments SC4: the action in the page reader (native Docs reader wave 85)

The task note of wave SC4 of `docs/superpowers/plans/2026-11-30-docs-section-comments.md` (spec beside it, §3, §7 and
§10). It records what was measured: each check's command, the tree it ran at and its counts, red first, then green, then
each mutation row alone and restored. Every check ran through `ccrc test`, one file at a time, in the foreground, with two
workers, after reading `free -g`: from `pwa`, `ccrc test --local -- ./node_modules/.bin/vitest run --maxWorkers=2
test/<file>`; from `server`, the same on the test box (`--remote`) with explicit file lists, because the test box refuses a
directory argument (its estimate for the directory was over its budget). The browser files ran locally:
`ccrc test --local -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts --maxWorkers=2 browser/<file>`.
Chrome: this box's Chrome for Testing **153.0.8010.12** (`CCRC_CHROME`); the merge queue runs 158. Base: `main` at
`bc5c616a08`. Where a test was written after its code, it says so: red first means first.

## 1. Task 0: what SC3's last review carried

Words only, each in its own commit: SC3's note says the send door's read sends the path to the runner (`d670e59461`, review
4621 F1); the safe-path class admits letters and numbers, and the words say so (`9db1329428`, F2); the envelope renderer's doc
comment gives the path rule the code applies (`c8179e2cf8`, F3). One sentence of the same kind stays: the envelope test's
header still says "letters and digits" (`server/test/doc-comments-envelope.test.ts`). It is a test file this wave did not
claim, the code and the README agree, and it is left for the next pull request that touches the file.

## 2. The move of `branchOfPin` (approved by the coordinator, mail 46790)

`71f017ef31` moves `branchOfPin` from `server/src/coord/docCommentsPolicy.ts` to `shared/docComments.ts` with its text
unchanged: the routes import it, and the owner test's import is its only changed test line (`70b59ae55f` corrects that test's
header citation). Why the composer needs it: the destination is asked with the branch the send derives, from one function,
so the reader's question and the server's check cannot disagree on the branch.

| Check | Before (`c8179e2cf8`) | After (`71f017ef31`) |
|---|---|---|
| `branchOfPin`'s cases (owner test) | 3 passed | 3 passed |
| rings, single-definition and the comment server files, test box | | 81 files, **2,191 passed** (at `99e003189c`) |

## 3. SC4.1: headings with their source lines, on demand (`99e003189c`, `85a660102c`)

- `pwa/src/lib/renderTree.ts#renderedHeadings`: every rendered heading with its id, level, source lines and label, kept only
  where `shared/docHeadingLines.ts#headingAtSourceLines` accepts its lines (in `shared/docComments.ts` at this commit; moved
  by `46a0d01870`, section 11). The text is split once (`sourceLines`), and
  `headingAtLines` is that check after one split, the same answers.
- `pwa/src/lib/readerRenderJob.ts`: a third optional flag, `headings: true`, beside `blocks` and `print`, rendered under the
  page's own caps with highlighting off; `markdownRunner.ts` posts the flag only when it is set; `ReaderFrame.tsx` and
  `printWords.ts` gain the outcome's case. D-9238 records why it is a flag and not a job kind.

Re-measured in fix round 1 (review 4647 F5; the table this replaces had its counts on the wrong rows). Red: each file as
`99e003189c` wrote it, run against that commit's parent's source in a scratch worktree. Green: each file at `99e003189c`, and on
this round's tree after `f15f9a4012` (the composer items, in other files, under way; the only change to the four files and
their sources since is one comment line in the heading-lines test, A6).

| File | Red (`99e003189c`'s tests, parent's source) | Green at `99e003189c` | Green at `f15f9a4012` |
|---|---|---|---|
| `pwa/test/render-tree.test.ts` | 4 failed (32) | 32 passed | 32 passed |
| `pwa/test/reader-render-job.test.ts` | 4 failed (22) | 22 passed | 23 passed (`85a660102c`'s case) |
| `pwa/test/markdown-runner.test.ts` | 1 failed (90) | 90 passed | 90 passed |
| `pwa/test/doc-comment-heading-lines.test.ts` | 7 failed (17) | 17 passed | 17 passed |
| `server/test/doc-comments-heading.test.ts` | | 39 passed |
| pwa and server typecheck | | 0 errors |

`85a660102c` adds the guard that the headings job's ids are the page render's ids (with item words) and the print render's:
23 passed. It was written after the code.

## 4. SC4.2: the composer and its states (`0fc8de6596`, `e21b0a0441`)

New `pwa/src/docs/comments/`: `commentWords.ts` (L1: the offer, one sentence per refusal, the destination's words, the heading
choices, the explicit heading, the draft key, the request id, the dates), `commentWire.ts` (the four answers' readers, on
`lib/wire.ts`'s one guard kit), `CommentSheet.tsx`, `CommentList.tsx` and `DocComments.tsx` (L4). `lib/api.ts` gains four
functions: **net +9 lines**, under its 40-line growth ceiling, so no waiver was asked.

| File | Red | Green |
|---|---|---|
| `pwa/test/docs-comments-words.test.ts` | the folder arm of the offer red first: 1 failed (29) | 33 passed (after review) |
| `pwa/test/docs-comments-sheet.test.tsx` | four review cases red first | 33 passed (after review) |

The review of SC4.2 (per-task reviewer) found: the wire readers defined their own number guard, which
`server/test/rings/pwa-one-owner.test.ts` refuses (red at `0fc8de6596` on the test box; at `e21b0a0441` the rings directory
passed 66 of 66); the draft's attempt was keyed wider than its draft (now `draftKey`, pin and lines, and a `key-conflict`
mints a new request id); Send needed an `off` state with its reason; a failed headings job needed a retry; and the list's
dates read the wall clock (now `commentWhen(ms, now)`, the time today, else the date and time). The four wire cases through
`createApi` were written after the code and passed at once.

## 5. SC4.3: the mount in the page reader (`6bf7c7946f`)

`DocsHead.tsx` (+8, -1) mounts `DocCommentsMount` in Page details, before the artifact list, in the compact row's panel and the
one bar's (`PhoneHead`). `DocsScreen.tsx` passes one prop, the page's explicit place: **one line changed, net 0**. The section
select is the system's `<Select>`; the text box is `.docs-comment-text`, three floors tall in `docs.css`. No head test, head
budget or existing census entry moved (D-9237).

| Check | Red | Green |
|---|---|---|
| `pwa/test/control-census.test.ts` | 3 missing entries | 13 passed |
| `pwa/test/tap-targets.test.tsx` (a new describe: the floor rule, and Comment drawn in the panel in the row and the bar) | red first | 110 passed |
| `docs-desk-head`, `docs-compact-head`, `docs-one-bar`, `docs-screen` (unchanged) | | 47, 57, 29 and 142 passed |
| contrast (`pwa/design/audit.mjs` unchanged: the new rule sets no colour) | | 383 passed |
| head browser files, unchanged, against `pwa/browser/docsHeadBudgets.ts` | | compact head 160 passed, 1 skipped; reader mode head 2; print 13 passed, 10 skipped; reader layouts 60 passed, 14 skipped |

## 6. The mutation rows

Each alone on its row's file, then restored and re-run green.

| Row | Mutation | Red |
|---|---|---|
| SC4-M1 | the comment drawn through `dangerouslySetInnerHTML` | 1 failed |
| SC4-M1 | the comment drawn through the real Markdown component | 1 failed |
| SC4-M2 | the text cleared on a refusal | 4 failed |
| SC4-M3 | the composer defaults to the first heading with no explicit place | 2 failed |

## 7. SC4.4: the real browser (`083cf81b5e`)

`pwa/browser/docs-comments.browser.test.ts`, six cases: a reader opened at `#part-3` shows Comment in Page details, the
composer opens on Part 3 with who receives it, the send carries Part 3's lines, the destination it showed and a request id, and
the list says Queued with the text as typed; `owner-changed` keeps the text, says nothing was sent and asks the destination
again; a document no programme owns says so, and Comment opens nothing. Each at 412 x 844 and at a phone-born reader widened
to 1280. The first run was 4 failed, 2 passed: the test's own locator matched the sheet's title as well as the select (a test
fault, fixed in the test). Then three runs in a row: **6 passed** each (24.7 s, 24.7 s, 30.0 s).

## 8. The limit, and the measurement for the desk row's entry

**The limit.** A reader opened at 600 px or wider has no Comment control yet: it draws the desk head, whose row has no Page
details. A reader opened narrower and then widened keeps its one bar, its Page details and its Comment. The desk row's entry is
the next wave, opened when this one is on `main` (the coordinator's ruling). No test of this wave pins the desk head's lack of
Comment as a rule: the tap-targets case runs at compact width and checks only that Comment is in the panel, not in the bar, and
the desk head's existing no-Page-details pins are left as they were.

**How it was measured.** On this branch at `6bf7c7946f`, one control was added at the end of the desk row of a leaf: the
compact row's own Page details button (`<button className="docs-more">`, 44 px, no words), after the row's actions in
`DocsHead.tsx`'s desk row. `pwa/browser/docs-compact-head.browser.test.ts` then ran in Chrome 153 with `--silent=false`, so its
`PHH-FIGURE` lines printed (114 of them), and the control was removed exactly (the tree was clean after). Baseline: **160
passed, 1 skipped**. With the control: **15 failed, 145 passed, 1 skipped**, in five groups:

| Cases | Where | What failed | Kind |
|---|---|---|---|
| 2 | 1280 x 800, both skins | the row's control list is pinned at 9 names; it read 10 | a pin that moves by design |
| 6 | 600 x 960, 768 x 1024 and 1280 x 800, both skins | the desk head pins no `.docs-more`; it found 1 | a pin that moves by design |
| 4 | the modified draft at 1280 x 800 in a Docs tab, both skins, mouse and coarse pointer | the action words no longer fit, so the row drops to icons where a standing ruling has a Docs tab show them | real room: less than 44 px and a gap spare |
| 1 | the modified draft, coarse pointer, 900 to 1480 px in 20 px steps | the page name at 920 px is narrower than at 900 px (68.9 against 96.4), so a wider window shows less of the name | real room, at a stage boundary |
| 2 | the modified draft at the row's last stage, both skins | Open in browser moves to the end of the truth line and must be the last control in focus order; the new control after the row now follows it | an order rule the control must keep |

No number in `pwa/browser/docsHeadBudgets.ts` moved: the head stayed one row and its height and title figures held. 1024 px
is not a width the file measures; its 900 to 1480 px sweep passed at 1020 and 1040 with the control. The jsdom head tests
were not run with the control; the desk head's file is expected to pin the absence of Page details too.

**The drawer.** The session drawer draws the same head: above its compact width it is the full desk row with no Page details,
so the same desk control would reach the drawer with no work of its own.

**The cheapest shape** (sent to the coordinator in mail 46856). One `.docs-more` icon as the desk row's last control, opening
the same panel the compact row and the one bar open today. The panel (its open state, its Escape handling, and its body: Print,
Layout, Comment and the list, the artifact list) moves out of `PhoneHead` into one owner both heads mount, so it is not a
second mechanism. In the give-way order the control is an icon at every stage (no words), never folds, and stays in the row at
the last stage, before Open in browser in focus order (or the panel takes the moved anchor). The action words still give way
first. The 1280 px Docs tab ruling and the never-less-name sweep need measuring again against the new row, and probably a
stage boundary ruled again. What it changes, by name: the two control-list rows and six no-Page-details rows of the compact
head's browser file (pinned again), its four Docs tab rows and its sweep row (measured or ruled again), its two last-stage
keyboard rows (the new order), the desk head jsdom file's pins of the desk action list, and a tap row for the desk control (the
census key for `.docs-more` in `DocsHead.tsx` exists already for the compact row). Its size: a wave of its own, because it is a
head refactor (one panel owner for two heads) that rules again on four standing rulings of the desk row.

## 9. The drawer (#4013)

Not on `main` at the fetch that began SC4.4 (`origin/HEAD` at `bc5c616a08`), so this wave merges nothing of it and adds no
drawer case: the coordinator carries the drawer's cases. No case here measures the drawer. (Fix round 1 merged #4013 and adds
the drawer's Comment case at 390 px: section 12.)

## 10. Slips and sightings

- Two implementers wrote file text outside the file tools: the SC4.1 implementer appended with a heredoc; the SC4.2 implementer
  ran a stream editor on a new file and an empty interpreter heredoc. Both were new or reviewed text, checked in the diff.
- Load: the owner test timed out one case locally at a load of about 8; it passed on the test box.

## 11. The full runs

**The first whole pwa run was red** (at `1e0549dc81`, local, two workers): **8 failed, 24,964 passed, 2 skipped (24,974), in 7
of 753 files**. Every failure was a guard on this wave's files, which the per-file runs above had not included:

| Guard | What it found | Fix (`4faada2927` unless named) |
|---|---|---|
| `markdown-purity` (2 cases) | the parse worker reached `shared/docComments.ts`, and through it much of `shared/` | `46a0d01870`: the line check moved unchanged to `shared/docHeadingLines.ts` (imports only `shared/unprintable.ts`), re-exported by `docComments.ts`; the guard lists both files and reads `./x.js` as `./x.ts`. Heading cases green before and after (render-tree and heading-lines **49**, server heading **39**); the guard red with the worker importing `docComments.ts` (2 failed), green with the new file (**42**) |
| `design-system-boundary`, `ui-package-boundary` | the text box wore the text input's skin without the input primitive | `.docs-comment-text` has its own rule in `docs.css`, as other text boxes do |
| `docs-images` | `commentWords.ts` spelled base64 itself | `mintRequestId` takes `lib/passkey.ts#toB64url`, the one owner |
| `literal-census` | the `bad-request` sentence repeated the delegation words' sentence | the comment's own sentence |
| `markup-census` | two class strings spelled twice | named once in `CommentList.tsx` |
| `browser-dist` | the browser file served the shared build without naming it as the others do | `dist = sharedDist()`, then `serveDist(dist)` |

After the fixes, each guard alone: purity 42, design-system boundary 17, ui-package boundary 26, docs images 107, literal census
5, markup census 11, shape census 7, contrast 383, audit refusals 39; the comment files 33 and 33, census 13, tap 110. On the
test box at `4faada2927`: rings, single-definition, every comment server file, anchors and citations, **84 files, 2,267 passed,
4 skipped**.

**The second whole pwa run was green** (at `4faada2927`, local, two workers): **753 files, 24,972 passed, 2 skipped (24,974)**,
in 476 s. The new browser file ran again after the text box's rule changed: 6 passed.

**The whole browser suite, locally, one shard at a time** (at `4faada2927`, Chrome 153, two workers, `--shard=i/4`):

| Shard | Files | Tests | Time | Load at start |
|---|---|---|---|---|
| 1/4 | 38 passed | 1,652 passed, 26 skipped | 805 s | 5.0 |
| 2/4 | 38 passed | 1,374 passed, 10 skipped | 707 s | 5.1 |
| 3/4 | 38 passed | 1,011 passed, 2 expected fail, 47 skipped | 972 s | 11.2 |
| 4/4 | 37 passed | 1,340 passed, 7 skipped | 948 s | 7.2 |

In all: **151 files, 5,377 passed, 2 expected fail, 90 skipped**. No load sighting in these runs. `main` was not merged into
this branch: no absorption trigger fired, and #4013 was not on `main` when SC4.4 began.

## 12. Fix round 1 (review 4647; the coordinator's rulings, mail 46970)

Mail 46970 is also the ruling that approves the second shared move (the line check to `shared/docHeadingLines.ts`, beside
`branchOfPin`'s, section 2) and the two files the purity guard gained (`shared/docHeadingLines.ts` and `shared/unprintable.ts`
in its `SHARED_FILES`). The plan's SC4 file scope now names every file this wave touched.

- **0a** (`2c64371bc7`): `server/src/coord/envelope.ts` is byte-identical to `main` again (`git diff --quiet 6aab8f4f77 -- <file>`):
  the doc comment carried from SC3's review goes; the judge's `rules-mixed` named that file alone.
- **0b** (`22976b48ef`): `main` merged at `6aab8f4f77`, which carries #4013 (the drawer); the probe exited 0.
- **F7** (`426b35477c`, pin `f15f9a4012`): the two base64url functions move unchanged from `lib/passkey.ts` to a new pure
  `lib/base64url.ts`, which imports nothing; `passkey.ts` imports and re-exports them (its ceremony and tests are unchanged:
  `confirm-its-you` 34, `auth-passkey` 43, `docs-images` 107); `commentWords.ts` imports the pure home, so section 11's
  docs-images fix (the encoder from `passkey.ts`) is superseded. The pin reuses the purity guard's closure walk, from the words
  module, over the edges that load a module at run time (a new `runtimeOnly` argument skips a whole `import type`, which loads
  nothing; `docs/failures.ts` names the adapter's error type that way, and the worker's cases still walk every edge). Red with
  the words importing `lib/passkey` again (1 failed of 44), green with the pure home (44 passed). **A9** in the same commit: the
  line check imports only `./unprintable.js`, and the tree renderer is its one importer in the closure.
- **F1** (`b17fc2ae39`): for `unreachable` and `unreadable`, the client's own two words, the line says it is not known whether
  the comment was sent and that the text is kept; every word the server answered keeps "Nothing was sent". An unedited retry
  reuses the request id; an edit after an unknown outcome takes a new one, and the sheet says before the send that this may be
  a second comment. The decision is `commentWords.ts#outcomeUnknown` and `#maybeSecondComment`. Red 3 words and 3 sheet cases.
- **F2** (`a3853770cf`): `DocCommentsMount` no longer keys `DocComments` by the pin; the composer holds the pin and the source
  it opened on, the sheet sends with that pin, and the headings job runs over that source (once per opened source, never
  restarted while the composer is open). A re-listing that moves the pin still asks the destination and reads the list again.
  The cases go through the mount: the sheet, its text, its picked section and its request id survive a moved pin, a send
  carries the opened pin, and an accepted send reads the list again. Red 5 (four new cases, and SC4.2's I1 case, which pinned
  the old remount, rewritten to the ruled behaviour).
- **F3a** (`1151b5db72`): the page's place is read once, when the composer opens; a place that names a heading still loading
  settles on it when the headings arrive, and a Back or Forward after the open does not move the select. Red 3.
- **F3b**: not built. D-9249 records it in the plan: Back does not close the composer first. A Back that leaves the page or
  closes the drawer takes the composer and any text no send refused with it; a Back over one of the reader's own places on the
  page moved only the place and left the composer open (corrected in wave 91, review 4659 F3). Repaid in wave 87 (SC5.3 and SC5.4, D-9263 and D-9264
  in the plan): Back closes the composer first, and the text is kept in the tab while it is typed.
- **A1** (`9480128e57`): the `too-large` sentence names the document (over what the comment door reads) and suggests no
  shortening. Red 1.
- **A2** (`7510438aee`): `counterLine` replaces `charsLeft` (one definition): "{n} left" up to the limit, then how many are over
  the limit of 2000 and that shortening sends it; Send stays off. Red 2 words, 1 sheet.
- **A3** (`ee54b525e5`): while the destination is asked again (after `owner-changed`, or for a moved pin), Send is off and the
  recipient line says it is checking; an `off` answer shows its reason and no recipient. Red 2 (the third case, a new
  recipient on a ready answer, passed before).
- **0c** (`e0c675d4b8`): the drawer at 390 px, in `pwa/browser/docs-comments.browser.test.ts`: Comment in the drawer's Page
  details, enabled once the destination answered; the composer a dialog above the drawer (a tap at its text box's centre reaches
  the box, polled while the sheet slides in: an unpolled read was red once, during the slide) with the focus inside it; Escape
  closes the composer and leaves the drawer and Page details open. It pins behaviour the reviewer measured, so it was not red
  first. A mutant that drops `DocComments`' Escape stop survives this case and reds the jsdom sheet case that pins the stop (1
  failed of 50). Why it survives (corrected in wave 91, review 4659 R5, and made exact in its fix round, review 4775 F8): the
  sheet's own Escape dismissal is a listener on the document in the capture phase, so it acts on a real key press before any
  handler in the page. Read from the code, not measured: it closes the composer, and the composer is unmounted before React hands
  the key to the head's handlers, so no head handler acts on it and the stop is never reached. In the one-bar form the head's
  handler would ignore that Escape anyway, since its target is outside the panel. So the Chrome cases pin what the reader sees,
  not the stop: this case in the one-bar form, and wave 87's SC5.0e case ("the compact row: Escape closes the composer and leaves
  Page details open", `pwa/browser/docs-comments.browser.test.ts`) in the compact row's form, where the head acts on an Escape
  from anywhere in the panel. Only the jsdom sheet case pins the stop: there the key is dispatched with the composer still
  mounted, so the head's handler sees it. The file: 7 passed, twice in a row.
- **Words**: F4 and A5 the README (`2a483d9975`); F6 and A4 the census entry and the tap header (`a1465e5ce0`; census 13,
  tap 110); A6 the plan's SC1-M1, SC1-M2 and D-9219 cites and the heading-lines test header (`4cdb15c5c7`); A7 section 2
  (`branchOfPin` moved from `docCommentsPolicy.ts`); F5 section 3's table, re-measured; A8 the plan's SC4 scope.
- The composer items were built by one implementer, one commit each, red first, and every diff was read before the next step.
  After them: words 38, sheet 50, control census 13, literal census 5, markup census 11, design-system boundary 17; pwa and
  server typecheck 0 errors.

**The whole pwa jsdom suite** (at `4cdb15c5c7`, after the merge of `main`, local, two workers, load 2.2): **756 files, 25,074
passed, 2 skipped (25,076)**, in 458 s. This is the round's first full run, and it was green.

**On the test box** (at `4cdb15c5c7`): rings, single-definition, every comment server file, anchors and citations, the
comment client verbs and the plain-note rule, **85 files, 2,218 passed, 1 skipped**.

**The whole browser suite, locally, one shard at a time** (at `4cdb15c5c7`, Chrome 153, two workers, `--shard=i/4`):

| Shard | Files | Tests | Time | Load at start |
|---|---|---|---|---|
| 1/4 | 38 passed | 1,681 passed, 1 expected fail, 17 skipped | 967 s | 4.4 |
| 2/4 | 38 passed | 1,396 passed, 10 skipped | 732 s | 5.0 |
| 3/4 | 38 passed | 1,148 passed, 1 expected fail, 42 skipped | 608 s | 6.6 |
| 4/4 | 38 passed | 1,196 passed, 23 skipped | 855 s | 5.5 |

In all: **152 files, 5,421 passed, 2 expected fail, 92 skipped** (one file more than section 11's, the drawer's from #4013).
No load sighting. After the runs, `origin/HEAD` was still `6aab8f4f77`, so no second absorption.
