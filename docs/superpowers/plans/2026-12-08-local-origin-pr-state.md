# Local-origin pr-state: a run in a `project-add --empty` project can advance and close

**Goal:** a project made by `project-add --empty` has ccd's own local bare origin and no GitHub remote. `ccd pr-state`
answered `no-remote` there, so `verifyDone` refused every close as `pr-unmeasurable`. After this change pr-state answers a
full line for such a project: `none` (or `no-commits`) until the origin's base holds the branch's own work, then `merged`
with no PR number. PR #4497 carries the change, its tests and its known limits.

**Shape:** ccd decides the phase (`local_landed` in `_pr_py state`), the server reads it (`phaseFor` reads the additive
`localOrigin.landed`). No new verb, no new lane, no new writer: pr-state stays the one owner of a workspace's PR phase.

## Deviations found

- **D-9536** (`local-origin-pr-state-growth-waiver`) — `ccd/ccd` grows by 76 net code lines against the merge-base, above
  the growth check's limit of 40 per change. What grows: `_pr_local_origin` and `_pr_state_local` (the bash arm), and in
  `_pr_py state` `local_landed` with `own_commit`, `OWN_COMMIT` and `REBASE_FINISH`, the unknown arm and the additive
  `localOrigin` field. The guard counts the python heredoc's comments as code, and most of the lines are the comments
  three review rounds asked for (the own-commit proof, the rebase-finish proof, the `show-ref --exists` split and its
  fallback for git below 2.43). The waiver (`server/test/growth-waivers/D-9536-ccd-ccd.json`) names that file only, with
  its measured delta as the limit. Also recorded here: **D-9320** was issued to this change in error, from a ledger floor
  seeded off a main checkout 106 commits behind `origin/main`. It is a reissue of main's own D-9320
  (`approval-release-refuses-a-class`, in `2026-12-04-overlord-collab-ask-list.md`); this change never used it.
