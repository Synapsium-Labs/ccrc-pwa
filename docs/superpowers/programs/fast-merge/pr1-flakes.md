# Fast merge PR 1: flakes, retry once and quarantine

Task note for PR 1 of `docs/superpowers/plans/2026-12-10-fast-merge.md` (spec `2026-12-10-fast-merge-design.md` §5),
for the coordinator to fold into the plan. Tasks 1.1 to 1.5 are built. Task 1.6 (measure over the next 30 merges)
is still open.

## Built where the plan was silent

- The Test step records vitest's exit code (`exit=<rc>`) and does not fail on its own. `Plan the retry` (`retry.mjs plan`)
  gives the shard's verdict. It is red at once on a pull request, past the cap, or on a non-zero exit with no failed
  file recorded. `Judge the retry` runs whenever the plan asked for a retry, so a retry step that did not run is red.
- A quarantine entry holds through its `expires` day. Its `test` names the case for the reader; the whole file is
  quarantined. Quarantine `file`s are repo-relative, and a `pwa/browser/` file belongs to the browser leg.
- The server shards' retry and quarantined steps also carry `QUEUE_BASE`, so a retried growth check measures against
  the same parent. `ci-merge-queue.test.ts` therefore pins it on the three vitest steps, and allows the retry guard's
  line once in each test shard.
- A quarantined file's time is not in its shard's `times.json`. The pwa and browser retries and quarantined runs pass
  their paths as vitest's positional (substring) filters.
- The uploads are `flakes-server-shard-<n>`, `flakes-pwa-shard-<n>` and `flakes-browser-pwa-<n>`, kept for 14 days.
  `flake-ledger.mjs --artifacts <dir>` reads them.

## Different from the plan

- The plan seeds two flakes, each after filing a public issue. The quarantine holds pwa
  `test/instrument-shell.test.tsx` (#4622, an existing issue). The server code-relay flake
  (`test/ccrc-account-auth-start.test.ts`) has no public issue yet, so it is not listed.
