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
| Carriers listed | 12 | "Docs lists at most 12 branches." (D-9270) |
| Last-touch reads | 8 | the rest sort after them by tip date, and the answer is bounded |
| Helper deadline | 8 s (call 5 s; server runner 20 s) | `timeout`, with Retry |

## Deviations

- **D-9269**: the `ccd/ccd` growth waiver (+195 net code lines), with why `docs-where` is legitimately different from `docs-tree`.
- **D-9270**: "and {n} more" cannot be told, because the lookup never counts past twelve, so the banner states the cap instead.
- The other two numbers of the issued block were not used and are written nowhere.

## Process notes

- **Two implementer slips, both reported to the coordinator at the time:** a Python rewrite of a `ccd/ccd` batch (mail 47288), and a
  stream editor on two imports and a census row (mail 47297). Neither shipped anything the file tools would not have; both were
  re-checked by diff.
- **W88-M5 is an equivalent mutation.** Deleting the carrier name's own grammar check turns nothing red, because the served side's
  qualified grammar and its prefix equality imply it. Deleting the check together with that equality turns 5 of 51 red, so the
  boundary is pinned. Recorded in the plan's mutation table.
- **The F4 guard (a fallback's landing address recorded before the move)** is pinned by a test that passes with and without it: jsdom
  does not reproduce the one-render window React's update lanes can open. The guard stays as defence; the browser row covers the
  real navigation.
- **Recorded, no code:** when the configured default branch is gone and the Git default branch lacks the page too, the reader shows
  today's not found with no line, because one redirect is the rule. A server with no `where` route reads as an older box; in practice
  the same server serves the page, so this arises only mid-rollout.
- **Holders' approvals before each shared-file commit:** `ccd/ccd` (mail 47295), the box-token census (47310), the client API file
  (47345) and the Docs words file (47349).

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
| (head) | the docs verb census pins `docs-where`; the plan's number table; this note |
