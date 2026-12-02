# Rules prose for section comments (native Docs reader, wave 86)

Words only. No door, no decision and no test expectation of behaviour changes. What merged as wave 86 (#4016) changed three
files: `CLAUDE.md`, the coordinator skill's `SKILL.md` and its `references/doc-comments.md`. The census pin that holds the
`CLAUDE.md` sentence (row "1 (pin)") came later, with wave 87 (SC5), and so did this note. Every sentence added to a rules
file is listed here with the code that makes it true, measured at `65177fe45a` (main when wave 86 began).

## What changed

| Item | File | Change |
|---|---|---|
| 1 | `CLAUDE.md`, the box-token bullet | one paragraph naming the coordinator's three comment doors and the reader's four, and the rule that keeps a comment's words in the fenced envelope |
| 1 (pin), wave 87 | `server/test/box-token-census.test.ts` | a case in the reader doors' describe: the bullet names every comment door by its backticked verb and path, in both directions, and holds the envelope sentence. Not in wave 86's merge: wave 87 (SC5.0a) added it |
| 2 | `ccd/coordinator-skill/SKILL.md` | one index line for `references/doc-comments.md`; three neighbours shortened by the same bytes, so the file does not grow |
| 3 | `ccd/coordinator-skill/references/doc-comments.md` | "digits" becomes "numbers"; the fallback paragraph's reason is true for every refused path |
| 4 | `README.md` | no change, see below |

## The sentences and the code under each

| Sentence | Code that makes it true |
|---|---|
| The coordinator's three doors are box-token lanes: the box token first, then `byId` and `byUuid` against the registry, then `claimsProgramme` on the comment's programme | `server/src/coord/docCommentsCoordRoutes.ts`: `requireMailToken` is the first line of each handler (list, read and answer), then `attributed`, then `deps.claimsProgramme` in the list, read and answer handlers |
| A comment that is missing, another programme's, or one of a programme the caller no longer leads is refused 404 `comment-not-yours` with one detail | the same file, `notYours` (one `DOC_COMMENT_NOT_YOURS_DETAIL`); the status is `comment-not-yours: 404` in `shared/refusal.ts` |
| They consult no account gate, so they work while sign-in is dark, and each has an EXEMPT row | the file's own header ("The doors consult no account gate"); `server/src/auth/gate.ts`, the three rows `GET /api/programmes/:slug/doc-comments`, `POST /api/doc-comments/:id/read` and `POST /api/doc-comments/:id/answer` |
| They register from `docCommentsCoordRoutes.ts`, which the census reads as a lane source of its own, and they count in the lane totals | `server/src/server.ts`, `registerDocCommentsCoordRoutes`; `server/test/box-token-census.test.ts`, `DOC_COMMENT_COORD_SRC`, `DOC_COMMENT_COORD_LANES`, and its place in `ALL_LANES` and `MACHINE_LANES` |
| The reader's four are session-gated behind the account gate with no step-up, consult no box token and have no EXEMPT row | `server/src/coord/docCommentsRoutes.ts`: every handler opens with `deps.gate(req, reply, { cap: null })`, and the file holds no `requireMailToken`; the census's "no reader door consults the box token, none is EXEMPT" case |
| While sign-in is dark each is refused `auth-off`, and with no session `unauthenticated` | `server/src/accounts/gate.ts`, `createAccountGate`: `!deps.enabled` answers `auth-off`; a request with no session answers `unauthenticated` |
| The send and Notify write `coord.db` with no box token, one transaction each | `docCommentsRoutes.ts`, the `accept` and `renotify` deps, bound in `server.ts` to `acceptComment` and `notifyComment` over `commentsDb()`; the file's header ("None consults the box token"); `server/src/coord/docCommentsStore.ts`, `acceptComment` and `notifyInTx`, each one `tx(db, …)` that rolls back whole on a throw |
| They register from `docCommentsRoutes.ts`, whose names the census keeps in `DOC_COMMENT_READER_DOORS`, checked in both directions, and they join neither `SESSION_ONLY` nor the lane totals | the census's reader describe: the first two cases |
| A comment's words reach a coordinator only inside the fenced envelope of the read door, and never a log line, a feed row, a notice or a push | spec 2026-11-30 §9 ("No feed row, log line, refusal, push or notice carries the words") and T7; `docCommentsCoordRoutes.ts` header ("No word of a comment, a label, a path or an answer reaches a log line, a refusal body or the notice") and the read door, the only handler that returns `envelope`; the send's notice is record-only mail with the id, the programme and the verb |
| The skill's index names `references/doc-comments.md` and when to read it | `ccd/coordinator-skill/references/doc-comments.md` opens on the `doc-comment:<id>` record-only mail; `server/test/install-coordinator-skill.test.ts` already ships the page |
| "letters, numbers, dots, underscores, hyphens and slashes" | `server/src/coord/envelope.ts`, `COMMAND_SAFE_PATH_RE = /^[\p{L}\p{N}._/-]+$/u`: `\p{N}` admits every Unicode number, not only digits |
| The `(not a document path)` line means the path is no document path, or holds a character outside the set the command is known to be safe with | `envelope.ts`, `docCommentRepoPath`: the line is printed when `isDocsSection`, `isDocsRelPath` or `isCommandSafeDocPath` refuses |

## A wording that differs from the brief, and why

The brief asked the fallback paragraph to say that the path "holds a character outside the set the command is known to be
safe with" for every refused path. The code refuses more than that. `isDocsRelPath` (`shared/docs.ts`,
`DOCS_REL_PATH_RE_BODY`) refuses a `..` or `.` component, a doubled or trailing `/`, a path above 1024 bytes and one deeper
than 16 components, and a path of nothing but letters, numbers, dots, underscores, hyphens and slashes can be all of
those. For such a path the printed line is `(not a document path)` and no character is outside the set. So the page says
"the path is no document path, or holds a character outside the set this command is known to be safe with". Both halves
are true, and the consequence the brief wanted is kept: no command is built from any line of the envelope.

## README

The README's auth paragraph already names the coordinator's three doors and says the reader's own doors, Notify among
them, are gated behind a session. No census case reads the README for the reader's doors: the census compares the
README with the lane totals and the dual-credential reads, which the reader's doors are not. Left as it is.

## Skill size

The index line adds bytes and the size ratchet allows a file to grow only by a new contract clause. Neighbouring index
lines are shortened by more than the new line adds, so `SKILL.md` ends at 25620 bytes, 2 under its cap of 25622, and the
cap is unchanged. No clause changed, and no clause text moved. Each line still says what its page is for and when to read
it. Before and after, as `git diff 65177fe45a` shows them (a line break joined into a space is a change of layout only):

| Line | Before | After |
|---|---|---|
| `wave-steps.md` | `the steps of a wave, in order. Read it before the first` / `dispatch of a program.` | one line, same words |
| `wave-lifecycle.md` | `the index of the steps in full. Each step is a file of its own beside it, with each call and each refusal: read the one for your step.` | `the steps in full, one file each, with each call and refusal: read the one for your step.` |
| `api.md` | `how to call the API through ccrc-api, and what each refusal` / `means.` | one line, same words |
| `decision-procedure.md` | `how to decide instead of asking (clause 21).` | `deciding instead of asking (clause 21).` |
| `cross-project.md` | `a wave that runs in another project than the` / `programme's home.` | `a wave in another project than the programme's home.` |
| `resume.md` | `resuming a program after this session was revived.` | `resuming a program after a revive.` |
| the last bullet | three lines | one line, same words |
| `doc-comments.md` (new) | none | ``a `doc-comment:<id>` notice: a section comment waits.`` |

## What ran, and at which head

Each file alone, through the fleet test wrapper. The rows below the first were measured by wave 86 on its own working tree,
based on main `65177fe45a` (main had not moved at its hand-off fetch; the merge probe against it answered exit 0). That
tree also held a draft of the census pin, and it is on no ref: what merged as wave 86 is the three files above. The census
row is wave 87's, measured at `58a83f3d06` on wave 87's branch, based on main `b977efdc06`, where the pin first lands:

| File | Result |
|---|---|
| `box-token-census.test.ts` (wave 87, `58a83f3d06`) | 111 passed; 1 failed of 111 with one door's name taken out of the `CLAUDE.md` bullet, and the bullet restored |
| `auth-gate.test.ts` | 471 passed |
| `coordinator-skill.test.ts`, `coordinator-skill-autonomy.test.ts` | 291 and 32 passed |
| `skill-size-ratchet.test.ts` | 32 passed |
| `worker-skill.test.ts`, `reviewer-skill.test.ts` | 84 and 21 passed |
| `install-coordinator-skill.test.ts`, `install-census.test.ts` | 26 and 76 passed |
| `anchors.test.ts`, `citations.test.ts`, `deviation-refs.test.ts` | 9, 4 and 35 passed |
| `oss-metadata.test.ts`, `public-text.test.ts` | 30 and 20 passed |
| `single-definition/*.test.ts` | 56 files, each green alone |

## The census pin, red first (wave 87)

The pin landed with wave 87, after wave 86's sentence was already on `main`, so its red proof is a mutation of that
sentence rather than a run before it: at `58a83f3d06` the file ran 111 passed, and with one door's name taken out of the
`CLAUDE.md` bullet the new case failed alone, 1 of 111 ("names every comment door ... in both directions"). The bullet was
restored and the file left unchanged. The review of wave 87 measured the same with a name taken out and with a made-up
name added: 1 failed of 111 both times.
