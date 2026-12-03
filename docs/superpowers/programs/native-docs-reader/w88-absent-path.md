# Links that open on the branch that has the page (ticket x6-fu-absent-path-branch-fallback), task note for the ledger

Run 4680, wave 88, the native Docs reader programme. The design is
`docs/superpowers/specs/2026-12-02-docs-absent-path-branch-fallback-design.md` and the plan is
`docs/superpowers/plans/2026-12-02-docs-absent-path-branch-fallback.md`. Built on `main` at `5727307774`. Wave 87 (#4051) had not
merged when this branch was handed off; the merge probe against that `main` answered clean. This note is what the ledger should learn.

## What shipped

- **A page link at the default view whose path is not on the default branch opens from a branch that has it** (A1, the operator's
  case: links in a section that never opened). The reader asks once, redirects once with a history replace, and shows "This page is
  not on the default branch yet. Shown from {branch}." with "Also on:" naming the other branches.
- **A link to a branch that is gone** opens the default view when the default branch has the page, or the newest branch that has it,
  and says which.
- **Absent stays distinct from unmeasured.** A plain "not found" appears only when every branch was read and none has the page. An
  older fleet box, a failed or bounded lookup, each adds a line under today's view saying which, with Retry where a retry can help.
- **The cure is in the reader.** `linkRuns` and `docHref` are unchanged.
- **New read surface:** the ccd verb `docs-where` (caps `docs-where-v1`), `GET /api/docs/:project/where` (session-gated, single-flight,
  30 s cache, booked on the listing job), the agent prefix row, and the pure decision `pwa/src/docs/branchFallback.ts`.

## Bounds, measured

| Bound | Value | Past it |
|---|---|---|
| Refs read | 4000 newest by commit date | "Docs checked the newest {checked} of the repository's {refs} branch refs (a branch both here and on origin counts twice)." Known window: past the cut a name's two sides come from the checked refs only, so a listed name can open its unchecked side; it needs more than 4000 branch refs in one project, and the coordinator filed the follow-up |
| Ancestry checks | 16 | a later name that needs a check is not listed (names that need none still are), and the answer is bounded; the bounded line shows only when no carrier is openable |
| Ancestry not measured | a shallow repository, the 2 s soft bound, a git failure, the spent deadline | shallow: the local copy is listed as the ref view serves it there; otherwise the name is listed only when both copies carry the page. The answer is bounded and not cached, and the line says shallow (no retry helps) or not finished (Retry) |
| Carriers listed | 12 | "Docs lists at most 12 branches." (D-9270) |
| Last-touch reads | 8 | the rest sort after them by tip date, and the answer is bounded |
| Helper deadline | 8 s (call 5 s; server runner 20 s) | `timeout`, with Retry |

## Deviations

- **D-9269**: the `ccd/ccd` growth waiver (+207 net code lines: +195 at the build, +203 after review fix round 1, +207 after
  round 2, whose comment lines count because the Docs helper sits in a heredoc), with why `docs-where` is legitimately
  different from `docs-tree`.
- **D-9270**: "and {n} more" cannot be told, because the lookup never counts past twelve, so the banner states the cap instead.
- The other two numbers of the issued block were not used and are written nowhere.

## Process notes

- **Two implementer slips, both reported to the coordinator at the time:** a Python rewrite of a `ccd/ccd` batch, and a
  stream editor on two imports and a census row. Neither shipped anything the file tools would not have; both were
  re-checked by diff.
- **W88-M5 is a real row.** At the build it was measured as an equivalent mutation (0 red; with the prefix equality too, 5 of 51
  red), because the served side's qualified grammar and its equality implied the name's check. Round 1 re-argued that and was
  wrong: the `origin/<rest>` arm admits a name the qualified grammar does not imply. With a rest of 194 to 200 characters only the
  name check refuses the name. Round 2 added that case (a rest of 195 characters), and M5 now measures red, 1 of 150 across the
  four where files.
- **The landing-address guard is gone** (review fix round 1, F3). It recorded a fallback's landing address before the move, against
  a render where the note had not been drawn yet. No case could be made red without it: with it removed, the screen and Docs screen
  cases stayed green (174 tests), and a probe that threw whenever only the guard could have answered fired in none of them,
  including a landing whose tree was cached and lacked the page. The router's synchronous flush draws the pending note in the same
  render, so the note alone holds the one redirect. The earlier claim that the browser row covered it was wrong: its landing page
  has the page.
- **Recorded, no code:** when the configured default branch is gone and the Git default branch lacks the page too, the reader shows
  today's not found with no line, because one redirect is the rule. A server with no `where` route reads as an older box; in practice
  the same server serves the page, so this arises only mid-rollout.
- **Shared files:** each holder approved the exact hunk before the commit: `ccd/ccd`, the box-token census, the client API file,
  the Docs words file, and in fix round 1 the delegation broker's closed scope census.
- **Fix round 1: two rules the local runs did not cover.** The first fast run was red on the browser build rule (the new browser
  file served the shared build without the exact two-line form the rule reads) and on the delegation broker's closed scope census,
  which reserves the word carrier in the reader. The reader's own uses were renamed (the note kind `gone-to-branch`, the helper
  `branchHref`), so the screen names none of it; the decision file still reads the lookup answer's `carriers` field, so the census's
  carrier row admits that one file, with its reason. Both rules are worth naming in the next reader wave's brief.
- **The review judge's reasons.** The spec gained its Promise-change block (none: a defect fix in an existing reading surface). The
  judge's reason that a pull request adding a spec holds only that spec is accepted by the coordinator for this wave: the design was
  ruled inside the wave and is small, the wave repairs a defect the operator reported, and a separate design pull request would add
  one more landing to a stalled line. The brief set one pull request; the next wave that needs a new spec puts the design first.
  The proof reason is covered by the operator's standing yes.

## Review fix round 1

The first review found two places where ccd and the server were each green alone and disagreed together, and five small items.

| Item | What it became |
|---|---|
| F1 | The server accepts the ref view's `origin/<rest>` arm; a new case runs ccd's own answer for every arm of a name's resolution through the server's shape check (W88-M15); M5 re-argued (that argument was wrong: see round 2's F3) |
| F2 | An unmeasured ancestry check marks the answer bounded, with two additive fields (`counts.unmeasured`, `shallow`); the reader says shallow or not finished; such an answer is not cached, so Retry asks again (W88-M16) |
| F3 | The landing-address guard deleted: no case reaches it |
| F4 | A server with no where route is its own word, with no Retry (its line has had a sentence of its own since round 2's F8) |
| F5 | A path beginning with a dash asks nothing: one decision case |
| F6 | The refs line says what it counts: refs, a branch with a local and an origin copy counting twice |
| F7 | Four corrections in the spec and the plan |
| R1 | Accepted as built; the coordinator files the follow-up |

The full run on that round's first push found the ccd growth past its waiver (+203 against 195), and the waiver was restated
with its reason. It also found two cases of the Docs drawer's browser file red; they passed three times alone on the merged
tree, and the second review called them a known race of that file, not this branch's.

## Review fix round 2

The second review found one more place where a listed name might not open, and six small items.

| Item | What it became |
|---|---|
| F1 | Outside a shallow repository, a name whose comparison was not measured is listed only when both its sides carry the page, because the ref view compares again and may serve either side. The review's fixture is a case (local carries, origin is a child that removes it, the comparison runs out: W88-M17), beside a case where both carry and are still listed, which has no row of its own, and the shallow case where only the local side carries and is still listed (W88-M18) |
| F2 | Not fixed here, by ruling: the spec's refs row states the window past the 4000-ref cut; the coordinator filed the follow-up |
| F3 | M5 is a real row: a case with a 195-character rest after `origin/` |
| F4 | Two names whose first seven characters are not `origin/` (`originx`, and seven other letters) pin the arm's prefix test (W88-M20, W88-M21) |
| F5 | The server's shape check refuses an answer that counts an unmeasured comparison and says it is not bounded (W88-M19) |
| F6 | The no-Retry case reaches the refs cut too; the plan's table has rows for this wave's reader and server rules (W88-M22 to W88-M30), each saying who measured it |
| F7 | The spec, the plan, this note, the source adapter's comment and the pull request body follow the tip |
| F8 | The no-route line has a sentence of its own: "Other branches could not be checked: this server is older than this check; update the server box." The words file was this branch's own claim, so it needed no packet |

## Wave 90: the review carries

Run 4745 closed what wave 88's three reviews left, on `main` at `81d825429c`.

| Item | What it became |
|---|---|
| Round 3 F1 | The whole-count check of `counts.unmeasured` is pinned again: the bad values are asked with `bounded` true too, so only that check can refuse them (W88-M28, 1 of 55 red) |
| Round 3 F2 to F4 | The lookup verb's docstring, the answer type's wire comment and the helper test's block comment and case title say the both-sides rule |
| Round 3 F5, F6 | This note's citations and commits table |
| Round 3 D1 | The spec scopes "every listed name opens" to a measured comparison and records the ref view's own run-out as an accepted window; the landed line below is its remedy |
| D1's remedy | The page a fallback landed on in this visit, whose listing lacks the page, says the page was found on that branch (or the default branch) and offers Retry, which reads the same address again. No second ask, no second redirect (W90-M34 to W90-M37) |
| Round 1 R1 | A words change and one decision arm, no new helper answer: the configured-default landing says the configured branch is gone and no other branch was checked, with no Retry |
| Round 2 F2 | Past the 4000-ref cut a name with a checked side takes its other side from every ref, and one more `cat-file` batch, inside the same deadline and failing as the first, reads whether it carries; nothing more is read when the refs were not cut (W90-M31 to W90-M33). A name with no checked side is still not examined |

`ccd/ccd` grows by +8 code lines against the merge base (24635 to 24643, all in the Docs helper's heredoc: +1 docstring line, +7 for the extra read), under the per-PR limit, so no waiver. No deviation number was used; the two issued for this wave are written nowhere.

W90-M32's literal mutant (the cut guard replaced by true) is equivalent: with nothing cut the read list is empty and no git call is made. The row measures the read made with every side re-read instead.

The whole run on the first push was red on one census of this branch's making: the console's one-owner rule keeps any
code name or string `landing` in the console's sources to the landing line's own reader, and the new decision field and
line kind used that word. They are `landedBy` and `landed` now. The local gate had run the closed scope census, not this
one; the next reader wave's brief should name it.

One implementer slip, reported to the coordinator: a stream editor fixed two numbers in the implementer's own new test cases; the result was read in the diff.

### Wave 90 review, fix round 2

The review found the behaviour right on every attack, and one missing proof and five wording faults. No source
behaviour changed in this round.

| Finding | What it became |
|---|---|
| 1 (important) | The extra read's second arm, the ref an `origin/<rest>` name with no local branch serves, had no case: deleting it left every case green. A fixture with that name's remote ref newer and lacking the path, origin's `<rest>` older and carrying it, and the cut at 3 now pins it (W90-M38, 1 of 73 red) |
| 2 | The lookup's block comment in the Docs helper and the spec's figure say two `cat-file` batches when the refs are cut; the comment was reworded in its own five lines, with the holder's yes to the exact packet |
| 3 | The configured-default arm's default-view check is pinned: that note's kind on a ref view reads as today (W90-M39, 1 of 65 red) |
| 4 | The new line is "the landed line" in prose too, since "the landing line" names something else in this repository |
| 5 | The comment over the line block in the Docs screen names the landed and configured-default lines |
| 6 | The spec's step 1 says where the extra batch runs (after the default-carries return, so never when the default carries) and that it reads the `origin/<rest>` targets too; the refs row says it reads the past-cut sides of every candidate, not only of the names listed |

`ccd/ccd` still grows by +8 code lines against the merge base `81d825429c` (24635 to 24643): this round replaced four
comment lines of the heredoc with four, and the file's lines go from 52245 to 52253, +8 as before. No waiver, and no
deviation number used.

## Rollout

The fix reaches people only when the fleet box, and then the server box, run the release that holds it.

## Commits, in order

| Commit | Step |
|---|---|
| `caab2d0be4` | B0: the design |
| `b39d77d93e` | B0: the operator's case as A1 |
| `ebd02f6ecc` | B0: the go's seven conditions |
| `45ef055219` | B0: E11 ruled, the agent row stays prefix data |
| `7e0eab5319` | B1, B2: the vocabulary and the ccd verb |
| `81d709fdf0` | B5: the configured-default fallback moved, unchanged |
| `2baf2617ae` | B5: the pure decision |
| `b57af57340` | B3: the adapter, the gate and the agent row |
| `58d8b67422` | B4: the route and the cache |
| `7f19a67e8f` | B4: the docs surface census; M5 measured |
| `c23bb5bec8` | B6: the loader |
| `be4f317dbf` | B5: capped and the bounded reason in the decision |
| `aa3625a08d` | B6: the ask |
| `b235032215` | B7: the redirect, the banner and the line |
| `c5ab830b83` | the docs verb census pins `docs-where`; the plan's number table; this note |
| `947009c378` | fix round 1: the reader's words leave the broker's; the browser file serves the shared build |
| `9bb98ef6a1` | fix round 1: the closed scope census admits the decision's read of `carriers` |
| `94b14d671c` | the spec's Promise-change block; this note brought up to date |
| `51e99eec9c` | review round 1, F1 and F2: ccd and the server agree on every arm; an unmeasured comparison is never read as absent |
| `c09e9a2d5c` | review round 1, F2 to F6: the reader names why a lookup was cut short, and keeps an older server apart |
| `f1c6cb7283` | review round 1, F7: the design, plan and note |
| `9106972b21` | main merged once for round 1 |
| `e2cc56ef93` | review round 1: the ccd growth waiver restated |
| `b94e368244` | review round 2, F3 to F5: the shape check believes ccd's bounded rule; its name and prefix checks pinned |
| `f6db031859` | review round 2, F6 and F8: the no-route line, and no Retry on the refs cut |
| `f6e9a126cd` | review round 2, F1: an unmeasured comparison lists a name only when both sides carry |
| `21082b73cb` | review round 2, F2 and F7: the documents and the waiver follow the tip |
| `a2175d5a5b` | main merged for round 2 |
| `a98d662607` | main merged again for round 2, after wave 87 landed |
| `e85aa137b3` | the head: the ccd growth waiver at 207, measured |

The wave merged as `81d825429c`.
