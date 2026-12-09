# Closeout E, part ten: the comments follow-ups (task note for the ledger)

Wave 125 of the native Docs reader programme (tickets `close-e10-comments-follow-ups`, `close-fu-comments-page-failed-fetch-retry-wording`
and `close-fu-comments-desk-review2-carries`). Wave 116 landed under the two-round cutoff with one Important and seven Minor
findings of its last review (5549) left open, and three items of the closing documents pass that were wave 116's. Each point
below was read against `main` at `e045c5f135` before it was touched, and the code on `main` won over a review's words where they
differed. Counts are the failing cases of the one test file named, run alone.

Outcomes: **fixed** (own commit, red first), **already true** (cited), **measured and kept**, **left** (with the reason).

## What each point became

| # | Point | Held on `main`? | Outcome | Commit | Proof |
|---|---|---|---|---|---|
| 1 | Comments page, a failed fetch: "try again when you are next woken about that comment" (5549 F1, Important) | Yes: the stop is reached only after `comments read` recorded the comment Read, and Notify refuses a Read comment, so nothing wakes it | fixed (D-9285's dated clause) | `557a4edec8` | The page's first place now says: at your next wake, whatever woke you, run `comments list` and try again each comment you read and left open. No server change and no new notice; the second place needed no change. `PAGE_STOP_UNFETCHED` follows the words. Red first 2 of 57 against the old page (the paragraph pin and the failed-fetch case). The resume reference tells a session that takes a programme over to run the same list: the two agree (the page's sentence is the general case, the resume reference's the hand-over's), so there is no contradiction to report; its own pin is unchanged and green |
| 2 | The second place's pin held only the clause after the page's last colon (5549 F2) | Yes: removing the lead-in left all 57 green | fixed | `557a4edec8` | `PAGE_STOP_AGAIN` is the page's whole sentence, "Both commands run where `git show` did, …". With the lead-in removed from the page: 1 of 57 red (it was 0). The assertion that a constant contains a substring of itself (review: dead weight) is kept: line 496's page check makes it the guard against weakening both together |
| 3 | The desk head's loading sentence promises a Comment a large file then does not get; the code comment says the size cannot be known (5549 F3) | Yes: the head holds the listing, and a listed `x.md` between 512 KiB and the Markdown class cap opened and got no Comment | fixed (D-9514) | `7f01345879` | `commentWords.ts#commentSizeOffered` is the one copy of the size test (`commentOffer` asks it too); the head asks it of `DocsHead.tsx#listedSizeOf`, for the loading sentence alone, through `docsHeadWords.ts#deskDetailsNoteFor`'s new `loadingSized` argument (true by default). Where the listing holds no size, and on a version page, today's sentence stays. Five listed sizes, the failed and too-large sentences at the same size, and the decider's arm are pinned. With the listed size ignored: 2 of 108 red (one byte over the gate, 1.5 MiB). The code comment now says what is and is not known while the file loads. Everything was inside the head's own files (`DocsHead.tsx`, `docsHeadWords.ts`) and the offer's words file: no prop through the screen, no store change |
| 4 | The desk row's change case compares each later probe with a count measured in the same test (5549 F4) | Yes: a change that doubles every probe doubles that count too | fixed | `7f01345879` | Case (b) pins the count itself, 3 (measured: one probe at a fine pointer reads the crumbs' box three times). With a second read planted in `rowFits`, so every probe reads six times: 1 of 108 red in case (b) (`expected 6 to be 3`); with the old assertion, case (b) stays green under the same planting (measured). The three stage-probe cases that count reads absolutely also go red under it |
| 5 | Two code comments say the draft mark records "whether more than one section of this version matched it" (5549 F6) | Partly: `CommentSheet.tsx`'s said it; `commentWords.ts`'s `DraftNote` comment said "when more than one section … read the same" without the kept mark's after-one-match case, and the `Draft` comment was already right | fixed | `7f01345879` | Both now say the mark is kept with the stored draft until a pick, even after a later commit leaves one match. Comments only |
| 6 | The failed and too-large sentences are not pinned for `x.markdown` and `X.MD` (5549 F7) | Yes | fixed (a pin) | `7f01345879` | Three rows: `x.md` as the control (failed; too large; too large with a Print drawn), and `x.markdown` and `X.MD` saying the failed sentence without Comment, "so Print is not offered", and nothing when a Print is drawn. Green on the code (it pins what it does). With the path test removed from `commentable`: the two new rows red (2 of 108), beside the two older loading rows |
| 7 | The merged note's two wrong rows (5549 F8) | Yes | left, by the brief | none | A merged note is never edited: both corrections are under "For the ledger" |
| — | The closing documents pass's items 4, 5 and 6 (wave 116's) | No longer open | already true | none | Item 4: `docs-comments-words.test.ts` pins the prefix path (`a stored path longer than the new one, the new a prefix of it`), `doc-comments-renotify.test.ts` erases a comment inside the door's reading (`refused not-queued inside the transaction`) and asserts the read stamps nothing (`a read of an erased comment stamps nothing`), and the envelope test's comment reads "No notice of a comment is mailed at a hand-over". Item 5: the page says the checkout sentence and the two stops, "type every command from this page", and that `comments list` leaves out erased comments (`not answered yet and whose words were not erased`). Item 6: `commentWords.ts#COMMENT_TEXT['not-queued']` reads "This comment has been read already, or its words were erased." |
| — | F5 of review 5549 (the fix round rewrote the branch's own unmerged clauses) | n/a | nothing to do, as the brief says | none | |

Documents: the carries plan gains a dated clause under D-9285 and defines D-9514 (once, in that plan only); the section-comments
plan's D-9498 gains a dated clause that references D-9514. No spec changed, and no clause of the skill or installer entry.

## Hand-off runs

Each file alone, foreground, `--maxWorkers=2`, in local mode (the remote test box held the first run for 37 minutes with no
answer, so it was stopped and the server, ui, pwa and agent dependencies were installed in the workspace):

| Package | File | Count |
|---|---|---|
| server | `doc-comments-envelope` | 57 of 57 |
| server | `coordinator-skill` (the page's skill pins) | 295 of 295 |
| server | `install-coordinator-skill` | 26 of 26 |
| server | `ci-ledger-guard`, `deviation-refs`, `dtbd`, `citations` | 32, 35, 1, 4, all green |
| server | `ownership`, `oss-metadata`, `ccd-contexts`, `growth-caps` | 15, 30, 15, 12, all green |
| server | `single-definition` (the folder) | 63 files, 1981 of 1981 |
| server | `rings` (the folder) | 12 files green; `watcher-store-port` 23 of 23 only with `CCRC_TIME_SCALE=4` (see below) |
| pwa | `docs-desk-head` | 108 of 108 (98 on `main`; +10: five sizes, the failed and too-large pair, the decider, three name rows) |
| pwa | `docs-comments-words`, `docs-comments-sheet`, `docs-head-drawer` | 73, 95, 41, all green |
| pwa | `tsc --noEmit` | clean |
| server | `tsc --noEmit -p test/tsconfig.tests.json` (the one server test file this wave changed) | clean. The `typecheck-tests` suite itself was not measured here: the shared test slice's memory cap killed it twice (a shared box at load 17), so its verdict is CI's |
| ledger guard | `.github/ci/ledger-guard.mjs` against `origin/main` | passed by the head commit's `Ledger-Edit` trailer for the two plan edits; layout ok |
| merge | `git merge-tree --write-tree` against `origin/HEAD` | exit 0, clean |

Load reds, each green alone with a longer bound and none in a file this wave touched: `anchors` failed once at a load of about 16
and passed on its own (9 of 9); `growth-check`'s two end-to-end cases timed out at the suite's 20 s and passed with
`--testTimeout=120000` (63, 3 skipped); `topology-clean`'s tree walk timed out at its 60 s once and passed on its own (68 of
68); `rings/watcher-store-port`'s one hook builds a whole TypeScript program and passed with `CCRC_TIME_SCALE=4`.

## For the ledger (merged rows and notes, not edited here)

- `closeout-comments-desk-carries.md` row 8d ends "the stop sentence removed: 2 of 56". That figure is true of `1a61f0e821` and not of
  the tip (57, as its F2 row says): read it "(at `1a61f0e821`)".
- Its F7 row says both fixtures "read git's failures". Only the stop fixture compares git's text (the C locale is what makes it
  stable); the failed-fetch fixture checks the exit status only: "one reads git's text, one its exit status".
- Its F2 row and row 8d say a failed fetch is tried "again at the next wake" or "when next woken about that comment"; the page now
  says it is tried at the next wake, whatever woke the session, by running `comments list` (this wave, D-9285's dated clause).
- Its F5 row says the offer's size, view and encoding "cannot be known while the file loads"; the size is known from the listing
  (D-9514), so only the view and the encoding remain.
- The section-comments plan's D-9498 carries the same limit in its words; its dated clause now says so.
- The mutation rows of the comments plan that name `deskDetailsNoteFor` (W91-M12, W91-M33, W91-M34, W91-M42 to W91-M44) were counted
  before the new `loadingSized` argument, which is true by default, so their counts stand.

## What a person sees

- A coordinator whose `git fetch origin` failed while reading a comment leaves the comment open, and at its next wake, whatever
  woke it, runs `comments list` and tries again each comment it read and left open. These words are in a skill reference, which
  reaches a coordinator's home only through an install: they are live after the next release, not at the merge.
- Page details, on a Markdown file between 512 KiB and 2 MiB that is still opening, no longer says "Print and Comment appear when the
  document is here", because Comment will not appear on it; it says nothing until the file opens. Every other size, a file whose
  listing holds no size, and every other sentence of that panel are as they were.
