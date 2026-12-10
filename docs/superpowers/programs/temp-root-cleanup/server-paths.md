# Temp root cleanup: the server's child temp-root paths, readers first

The plan's PR 6 (`docs/superpowers/plans/2026-12-02-temp-root-cleanup.md`, spec §5.1) makes `ws-add --child` mint
`~/.cc-tmp/<id>+<inc>` and record `<inc>` in `$REG/<id>.tmpinc`. Two server readers composed `~/.cc-tmp/<id>` from the
row id. This change teaches both to read the incarnation before any ccd writes it (the operator's ruling of
2026-12-10: the server first), so it can reach the server box before PR 6 reaches the fleet box. It changes no
behaviour on its own: nothing writes either field yet, and absence is today's `<id>` path. The plan is not edited; the
coordinator folds these lines into its ledger.

## What reads what

- **The approval guard's child roots** (`server/src/coord/approvalguard.ts#rootsForChild`). The registry reads
  `$REG/<id>.tmpinc` when listed (`registry.ts#tmpIncOf`, `SessionRecord.tmpInc`), over the agent's existing file read,
  so no agent or wire change. The temp root is `~/.cc-tmp/<id>+<inc>` for an `<inc>` of 4 base36 characters, the flat
  `~/.cc-tmp/<id>` when no field stands, and no temp root (nothing there is ordinary) for `unminted`, any other text, or
  a read that failed. A failed read is not a clean record, so the row cache does not stretch it.
- **The kept-leaf item** (`server/src/childReclaimSweep.ts#childReclaimLeafKept`). The row is purged by the time the
  item is derived, so the carrier is the reclaim line itself: a new meas key, `tmpInc` (`LifecycleMeas.tmpInc`), which
  PR 6's tail writes. The item names `~/.cc-tmp/<id>+<inc>`, asks its ends under the id (a `create`) and under the root's
  name (a `collect`, which ccd journals under the name it collected), and says the root could not be named for `-`.
  An absent key is the flat root, as before.
- **One composer** of the name, `childTmpRootName` (ccd's `_ws_tmproot_of` twin), which both readers call.

## Departures (numbers for the coordinator to issue)

- **D-TBD-temp-cleanup-server-paths** — this change itself (named by PR 6's note). It must land, and reach the server
  box, before PR 6 reaches the fleet box: `journalparse.ts` keeps only declared meas keys, so a line PR 6 writes before
  this server runs loses `tmpInc` at ingest for good.
- **D-TBD-temp-cleanup-meas-key-first** — `meas.tmpInc` is declared before ccd emits it (`ccd-lifecycle-contain`'s count
  42 -> 43); PR 6 adds the emit. `LIFECYCLE_MEAS_KEY_MAP`'s last seven single-key lines are joined into one to keep
  `shared/api.ts` under its cap (5140, measured 5135 after).
