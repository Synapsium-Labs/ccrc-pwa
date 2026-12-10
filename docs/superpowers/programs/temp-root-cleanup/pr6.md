# Temp root cleanup PR 6: incarnation roots, the writer

The plan's PR 6 (`docs/superpowers/plans/2026-12-02-temp-root-cleanup.md`, spec §5.1, §5.6), stacked on PR 5's readers.
The plan is not edited; the coordinator folds these lines into its ledger.

## Decisions inside the plan's latitude

- **The mint is `cmd_ws_add`'s.** `_ws_tmproot_mint` draws 4 base36 characters with `_ws_slug_tail`, the draw a
  generated name's tail already takes (#4038; one draw, which a test names), and makes `~/.cc-tmp/<id>+<inc>` with
  `mkdir -m 0700` and no `-p`, and draws again on a clash, up to 8 times. `cmd_ws_add` writes `$REG/<id>.tmpinc` once,
  right after the `.child` marker. `_reg_purge`'s glob already drops the field with the row.
- **The tail reads `.tmpinc` from the registry, not the tombstone.** The field is set once and never rewritten, and the
  row is purged last, so a resume reads what the fresh arm read. A field that names no root keeps the temp root
  `unmeasured`, its reason the field's; the rows rung refuses such a reclaim first, as a leaf it cannot measure.
- **Respawns keep the root** because every spawn (ensure, swap, restore, the supervisor's) composes TMPDIR through
  `_child_tmpdir`, which reads the same field.

## Departures (numbers for the coordinator to issue)

- **D-TBD-temp-cleanup-unminted** — The spec says a missing `.tmpinc` on a new row refuses (`tmproot-unminted`), and that
  a row with none is a row made before the change. ccd cannot tell the two apart by absence, so a mint that fails
  writes `unminted`, which no reader takes for an inc: `_child_tmpdir` refuses it, the collector reads it as
  unmeasured. Absence keeps meaning "made before incarnations", and such a row keeps today's flat root, `mkdir -p`
  included, for life (§5.5). Only a `ws-add` whose `.tmpinc` write itself failed (warned) lands there now.
- **D-TBD-temp-cleanup-sun-seam** — The 108-byte check (§5.6) falls back for every fixture HOME, which is longer than a
  box's. `_child_tmpdir` takes `CCD_CHILD_TMPDIR_SUN_MAX` when it is a whole number of 1 to 5 digits, and
  `makeCcdHarness` sets it to 4096; `ccd-tmproot-mint.test.ts` pins the shipped 108 with the seam unset and the boundary
  byte with it set. A flat root is never moved for the limit.
- **D-TBD-temp-cleanup-server-paths** — Two server readers composed `~/.cc-tmp/<id>` from the row id:
  `server/src/coord/approvalguard.ts#rootsForChild` (the approval classifier's child TMPDIR root) and
  `server/src/childReclaimSweep.ts#childReclaimLeafKept` (the kept-leaf item's path). The server-first change (its own
  pull request, off main, the operator's ruling of 2026-12-10) teaches both: the registry reads `.tmpinc`, and the
  reclaim line carries `meas.tmpInc`, which this PR's tail writes (the root's `<inc>`, nothing for a flat root, `-` when
  it names none). It must merge, and reach the server box, before this PR reaches the fleet box: the journal keeps only
  declared meas keys, and `ccd-lifecycle-contain` stays red here until this branch has it.

## Not done here

- `_ws_slug_leftover` (#4038, on main) already lists `<id>` and `<id>+*`, so the generated-names change sees a minted root as a
  leftover of its id once its row is gone.
