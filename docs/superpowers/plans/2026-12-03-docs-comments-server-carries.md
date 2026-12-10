# Native Docs reader wave 92: the comments' server carries — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A coordinator can read the commented lines of any document safely, a coordinator who takes a programme over is
sent to its waiting comments, a comment whose words were erased is never marked Read or answered as if they had been read,
and the comments' code comments and rules pages say what the code does.

**Architecture:** Two small rules in the comments' pure policy (`server/src/coord/docCommentsPolicy.ts`), asked inside the
store's existing transactions and refused by the existing coordinator route (fix round 1 added a third, D-9284's Notify
refusal: `queuedVerdict` reads `erasedAt`, so the operator's Notify of an erased comment answers `not-queued`; amended
2026-12-08, review 4805 nit d); everything else is words on the coordinator
skill's reference pages, the envelope's doc comments and spec §7. No new door, store field, migration, ccd verb or refusal
word, and the envelope's bytes do not change.

**Spec:** `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §6 to §10, §7 above all.

## Tasks

- [x] **0. Measure.** At main `123e14cbce`: the census case that names every comment door in the instructions bullet is
  on main (it landed with #4051); the SC3 task note's sentence about the runner is corrected. One note line each, no code.
- [x] **A1. Words.** The safe-path class's doc comment and the envelope test's oracle say "Unicode letters and numbers";
  `renderDocCommentEnvelope`'s doc comment gives `docCommentRepoPath`'s narrower rule; one case title says "numbers".
- [x] **A2. Pointers.** `references/resume.md` §7 sends a coordinator who takes a programme over to
  `references/doc-comments.md` and `comments list`; the instructions' comments paragraph cites spec §6 to §10 (through a peer
  packet while another branch holds the file); the page's two over-long lines are re-wrapped, same words.
- [x] **B3. An erased comment that was never answered** (D-9284): red first (2 failed, 23 passed), then the policy, store
  and route change, then the spec sentence and the page sentence.
- [x] **B4. The page's safe read** (D-9285): the page's table and two commands, pinned by a case that types them on a
  fixture repository with hostile names.

## Mutation rows

Each mutant was made alone with the file tools, the named test file run through `ccrc test`, and the source restored.

| Row | Mutant | Test file | Result |
|---|---|---|---|
| M1 | `answerVerdict` answers `'answer'` for every unanswered row (the `gone` arm dropped) | doc-comments-coord | red: 1 failed (the `gone` case) |
| M2 | `readStampDue` drops `&& row.erasedAt === null` | doc-comments-coord | red: 1 failed (the read stamps nothing case) |
| M3 | the answer route's `gone` refusal line deleted | doc-comments-coord | red: 1 failed (the `gone` case) |
| M4 | `answerInTx` returns only `already-answered` early, so `gone` falls through to the write | doc-comments-coord | red: 1 failed (the `gone` case) |
| M5 | a `gone` shortcut placed before the route's ownership check | doc-comments-coord | red: 2 failed (the `gone` case, the not-yours-first case) |
| M6 | the page's listing command loses the quotes around `<directory>` | doc-comments-envelope | red: 3 failed (the table, the typed read, the fetch case; 2 before fix round 1 added that case, which also reads the page's fallback paragraph; review 4805 F3) |
| M7 | the page's table names `docs/superpowers/spec` for `specs` | doc-comments-envelope | red: 3 failed (as M6) |
| M8 | the page's listing command drops `-c core.quotePath=false` | doc-comments-envelope | red: 3 failed (as M6) |
| M9 | the page's read command loses the quotes around `<id>` | doc-comments-envelope | red: 3 failed (as M6) |
| M10 | `resume.md` §7 no longer names `references/doc-comments.md` | doc-comments-envelope | red: 1 failed (the hand-over pointer) |
| M11 | `queuedVerdict` drops `\|\| row.erasedAt !== null` (fix round 1) | doc-comments-renotify | red: 1 failed (the erased Notify case) |
| M12 | the page's fetch command reads `git fetch` (fix round 1) | doc-comments-envelope | red: 3 failed (the table, the typed read, the fetch) |
| M13 | the page's hand-over sentence reads "Nothing is mailed" again (fix round 1) | doc-comments-envelope | red: 1 failed (the page and runbook sentence) |

## Deviations found

- **D-9284** (wave 92) — an erased comment that was never answered takes no Read stamp and no answer. Review 4591's F8b found
  that the read stamped Read on such a comment and the answer door stored an answer, with the operator's push, for words
  nobody could read any more (reachable when a programme ended, the retention passed, the erase ran and the programme was
  reopened). Now `docCommentsPolicy.ts#readStampDue` keeps the read's stamp off a comment whose words were erased, asked on the
  row `markReadInTx` re-reads inside its transaction, and `answerVerdict` answers `gone` for an erased, unanswered comment,
  inside `answerInTx`'s transaction and so only after the route's ownership check: a caller who does not lead the programme is
  still answered `comment-not-yours`, with its one detail. The refusal is the existing generic word `gone` (404) with one
  detail of server words, not a new comments word: a new `DOC_COMMENT_REFUSALS` row would need a console sentence no reader can
  reach (the door is the coordinator's). Nothing moves on the refusal: no answer or digest, no Read, no notice, no mail. The
  read answers the same envelope as on `main` (it says erased, with no words), and the record now stays Queued with no Read
  time. The answered-and-erased replay is unchanged. Notify answers `not-queued` for an erased comment (fix round 1, review
  4781 F1): `queuedVerdict`, which the door and the transaction both ask, reads `erasedAt`, so with no Read stamp to close it
  the door still queues no notice for words nobody can read. Residual: the commenter's own list keeps the state word it had
  (Queued, or Read if a read stamped it before this wave), beside "Its words were erased.", for a comment that can no longer be
  answered; the console already hides Notify for an erased row and the door now refuses it, so the reader is offered no act on
  it. Amended 2026-12-08 (native Docs reader wave 116, review 4805 F1): the transaction's own ask is pinned. A case erases the
  comment while the door reads the registry, after the door's check passed: Notify answers `not-queued`, and no mail and no
  recipient field moves. With the transaction's ask (`renotifyVerdict`) deciding without `erasedAt`, that case alone is red
  (1 of 10).
- **D-9285** (wave 92) — the fallback read is a page change only, and the head names no section. Review 4621's first
  observation found that when the envelope's `path:` line prints `(not a document path)` the page gave a coordinator no way to
  read the document. Measured first: the pin's commit is always a full hex id (40 or 64, parsed with the Docs pin grammar at the
  send), and a comment's section is always one of the six slugs (any other is refused at the send), so no comment lies outside
  them; but the envelope's head names no section, only the `document:` line below its separator, whose first word the server
  writes from the checked slug. By the coordinator's ruling the head gains no line: the page's table maps that word, compared
  by eye only, to a directory typed from the page, and a word that is not exactly one of the six means listing each of the six.
  The two commands carry only the commit id, a directory from the table and a blob id read off the listing's row:
  `git -c core.quotePath=false ls-tree -r '<version>' -- '<directory>'`, then `git cat-file -p '<id>'`. They run in the
  checkout of the repository the `project:` line names, and when it lacks the commit, after `git fetch origin` and nothing
  else (fix round 1, review 4781 F4; a case types the fetch on a checkout that lacks the commit).
  `server/test/doc-comments-envelope.test.ts` types both from the page's own text on a fixture whose section holds a space, a
  single and a double quote, `$(`, a backtick and an emoji in names, plus a link and a nested repository entry: every
  document's bytes come back and nothing else runs or is created.
  Amended 2026-12-08 (native Docs reader wave 116, review 4805): the checkout rule is said once, for every command on the page,
  right after the paragraph that introduces `git show '<version>:<path>'` and before the page's `ls-tree` and `cat-file`. It
  quotes what git prints when the checkout lacks the commit, and tells two stops apart (review 5530 F2). When `git fetch
  origin` itself fails (it exits non-zero: no network, no sign-in, no `origin`), the session builds no other command, does not
  answer or decline, leaves the comment open, says in its closing turn text which document's version could not be fetched and
  why, and tries again when next woken about that comment. When the fetch worked and the command still fails, it builds no
  other command, and answers or declines the comment saying that version could not be read. The page says the two stops again
  where its list and read commands are. The page also says to type every command from it, filling only the three
  values, and that `comments list` leaves out comments whose words were erased. Three cases pin it: the checkout sentence with
  both stops, in order, and the two stops said again beside the list command; a fixture where the page's commands fail as
  quoted and a commit no fetch brings still fails after a `git fetch origin` that worked; and a fixture where `git fetch
  origin` itself fails (`origin` names no repository). The last two run git with `LC_ALL=C`, since the first of them compares
  git's own error text (review 5530 F7). Red first 3 of 57. With the failed fetch's stop removed, 2 of 57 are red; with the worked fetch's stop
  removed, 2 of 57.
  Amended 2026-12-09 (native Docs reader wave 125, review 5549 F1; the coordinator's ruling, routine): the quote above is the
  older wording. Nothing wakes a comment that was read and left open: the failed-fetch stop is reached only after `comments read`
  recorded it Read, and Notify is refused for a Read comment. So the page now says, in its first place only, that the session
  tries again at its next wake, whatever woke it, by running `comments list` and trying again each comment it read and left
  open. No server change and no new notice; the page's second place says only that a failed fetch leaves the comment open, and
  stays as it was. The resume reference sends a session that takes a programme over to the same list, so the two agree: the
  page's sentence is the general case, the resume reference's the hand-over's. `PAGE_STOP_UNFETCHED` follows the new words, and
  `PAGE_STOP_AGAIN` now holds the second place's whole sentence, lead-in included (review 5549 F2; red without the lead-in:
  1 of 57, where it was 0 before). The new words reach a coordinator's home only through an install, so they are live after the
  next release, not at the merge.
- **D-9514** (native Docs reader wave 125, `close-fu-comments-desk-review2-carries`; review 5549 F3; amends D-9498's known
  limit in the section-comments plan) — the desk head's loading sentence is true from the listed size. The sentence "Still
  opening. Print and Comment appear when the document is here." was said of every loading Markdown file at a path the offer
  takes, and a listed file between the offer's size gate (512 KiB, `commentWords.ts#commentSizeOffered`, the one copy
  `commentOffer` asks too) and the Markdown class cap opened and then got no Comment. The head now asks that size test of the
  size the tree listing holds (`DocsHead.tsx#listedSizeOf`: the draft's where the page opens a draft, else the committed
  side's), for the loading sentence alone: such a file is told nothing while it loads. Where the listing holds no size, and on a
  version page (another commit's blob, not sized by the listing at the served commit), today's sentence stays. The failed and
  too-large sentences are untouched for every size, so one narrow size band changes and no other head sentence. The view and
  the encoding still cannot be known while the file loads, so a loading file that fails one of them is still told Comment will
  appear. Pinned in `docs-desk-head.test.tsx`: five listed sizes (100 B, exactly the gate, no size, one byte over, 1.5 MiB), the
  same size failed and too large saying what they said before, and the decider's own arm. Red first 2 of 108 (the two sizes
  over the gate) with the listed size ignored.
