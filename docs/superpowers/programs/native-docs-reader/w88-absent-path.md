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
| Refs read | 4000 newest by commit date | "Docs checked the newest {checked} of {refs} branches." |
| Ancestry checks | 16 | a later name that needs a check is not listed (names that need none still are), and the answer is bounded; the bounded line shows only when no carrier is openable |
| Ancestry not measured | a shallow repository, the 2 s soft bound, a git failure, the spent deadline | the local copy is listed as the ref view serves it, the answer is bounded and not cached, and the line says shallow (no retry helps) or not finished (Retry) |
| Carriers listed | 12 | "Docs lists at most 12 branches." (D-9270) |
| Last-touch reads | 8 | the rest sort after them by tip date, and the answer is bounded |
| Helper deadline | 8 s (call 5 s; server runner 20 s) | `timeout`, with Retry |

## Deviations

- **D-9269**: the `ccd/ccd` growth waiver (+195 net code lines), with why `docs-where` is legitimately different from `docs-tree`.
- **D-9270**: "and {n} more" cannot be told, because the lookup never counts past twelve, so the banner states the cap instead.
- The other two numbers of the issued block were not used and are written nowhere.

## Process notes

- **Two implementer slips, both reported to the coordinator at the time:** a Python rewrite of a `ccd/ccd` batch, and a
  stream editor on two imports and a census row. Neither shipped anything the file tools would not have; both were
  re-checked by diff.
- **W88-M5 is an equivalent mutation.** Deleting the carrier name's own grammar check turns nothing red, because the served side's
  qualified grammar and its prefix equality imply it. Deleting the check together with that equality turns 5 of 51 red, so the
  boundary is pinned. Recorded in the plan's mutation table.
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
| F1 | The server accepts the ref view's `origin/<rest>` arm; a new case runs ccd's own answer for every arm of a name's resolution through the server's shape check (W88-M15); M5 re-argued and still equivalent |
| F2 | An unmeasured ancestry check marks the answer bounded, with two additive fields (`counts.unmeasured`, `shallow`); the reader says shallow or not finished; such an answer is not cached, so Retry asks again (W88-M16) |
| F3 | The landing-address guard deleted: no case reaches it |
| F4 | A server with no where route is its own word, shown with the reader's standing sentence for a server that is behind |
| F5 | A path beginning with a dash asks nothing: one decision case |
| F6 | The refs line says what it counts: refs, a branch with a local and an origin copy counting twice |
| F7 | Four corrections in the spec and the plan |
| R1 | Accepted as built; the coordinator files the follow-up |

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
| (head) | the spec's Promise-change block; this note brought up to date |
