# Wave 92: the comments' server carries (native Docs reader)

The task note of wave 92, run on its own dated plan, `docs/superpowers/plans/2026-12-03-docs-comments-server-carries.md`
(the section comments plan was held by another wave's worker, so this wave's deviations and mutation rows live there). Base:
`main` at `123e14cbce`. Every test ran through `ccrc test`, one file at a time, `--maxWorkers=2`, on the test box.

## Step 0: what was measured before building

- `x6-f1-fu-comment-doors-census-pin`: done. The case in `server/test/box-token-census.test.ts`'s reader describe that finds
  every comment door in the instructions' box-token bullet, in both directions, is on `main`: wave 87's two commits landed
  inside #4051's merge. One note line, no code.
- Review 4621's F1 (the SC3 note's sentence about the runner): corrected on `main`. The note's paragraph now says the send
  door's pinned read sends the document's path to the runner by design, so a marker in the path is in the rig's recorded
  calls, and that what the run does not search is those arguments.
- The pin's commit is always a full hex id (40 or 64, the Docs pin grammar at the send); a comment's section is always one
  of the six (the send refuses any other); the envelope's head names no section (only the `document:` line below its
  separator does). See D-9285.

## What changed, and what a coordinator can rely on

| Ticket | Change | Proof |
|---|---|---|
| `x6-f1-fu-sc3-review3-words` | The safe-path class's doc comment, the test's oracle and one case title say "letters and numbers"; `renderDocCommentEnvelope`'s doc comment gives the narrower rule | words only, no expectation moved: envelope test 49 passed at the base, 50 with the pointer case, 52 after B4, 54 at the tip after fix round 1 |
| `x6-f1-fu-rules-takeover-pointer` | `resume.md` §7 points an heir at the page and `comments list`; the page's two long lines re-wrapped; the instructions' citation goes to §6 to §10 by a peer packet | a case in the envelope test (M10 red) |
| `x6-f1-fu-erased-unanswered-answer` | D-9284: no Read stamp on an erased comment; an answer to an erased, unanswered one is `gone` after ownership; spec §7 one sentence, the page one sentence | red `a6b77854dd`: **2 failed, 23 passed (25)**; green: **25 passed (25)**; M1 to M5 red |
| `x6-f1-fu-fallback-safe-read` | D-9285: the page's section table and its listing and read commands | envelope test **52 passed (52)**; M6 to M9 red |
| `x6-f1-fu-comment-doors-census-pin` | none (step 0) | — |
| review 4781 F1 (fix round 1) | D-9284: the operator's Notify of an erased comment answers `not-queued` (`queuedVerdict` reads `erasedAt`), with nothing moved | red `91e1bd17b7`: **1 failed, 8 passed (9)**; green: **9 passed (9)**; M11 red |
| review 4781 F2 to F4, R1, R2 (fix round 1) | spec §7's two cells and §10's word list name `gone`; the case title and the plan say the record stays Queued with no Read time; the page runs both commands in the `project:` checkout, fetches from the remote for a commit it lacks, and states the command rule literally; one hand-over sentence in the page, `resume.md` and the pin | envelope test **54 passed (54)**; M12 and M13 red |

## Carried to the ledger

- D-9235's row in the section comments plan says the head prints the path "when it holds only letters, numbers, …": the
  rule also needs a section and a path the document grammar admits, and the letters and numbers are Unicode's. One line for
  the ledger's own pull request; this wave does not edit that plan.
- D-9284's residual: the commenter's list keeps its state word beside "Its words were erased." for a comment that can no
  longer be answered. The coordinator weighs at review whether it needs a follow-up.
- The B4 pin's test was written after the page text, so its red is the mutation rows', not a first run.
