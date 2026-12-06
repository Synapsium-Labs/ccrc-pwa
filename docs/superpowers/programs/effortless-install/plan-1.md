# effortless-install, wave 1 (`plan-1`): the implementation plan

What the ledger should learn from wave 1 (run 5110). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install.md`, the index, measured against `main` at `b64c781a00`.
  Each build wave has its own plan file beside it, `2026-12-05-effortless-install-w02-sizing-decider.md` to
  `2026-12-05-effortless-install-w11-install-proof.md`, listed in the index's section 3.
- **Waves:** ten build waves, 2 to 11, each one pull request. Waves 2, 4, 7 and 9 can start together once the plan lands.
  Wave 5 waits for waves 4 and 7, and wave 8 waits for waves 5, 6, 7, 9 and 10. The order and the reasons are in the
  index's section 2.
- **Plan record changes** (the coordinator ruled yes and makes them):
  - add `bundles-2` (the updater picks its own bundle; nothing builds on the box) to the bundles epic, at the checkpoint
    `bundles-start`;
  - add `bootstrap-3` (the private Node, its resolver, its shim and its fetcher) to the bootstrap epic, at the checkpoint
    `bootstrap-converges`;
  - narrow `bundles-1`'s title to the release side.
- **Deviations defined**, all in the index's "Deviations found" section:
  - D-9447 `large-box-slice-not-kept` (memory and swap limits);
  - D-9448 `box-wide-keys-stay-file-only`
  - D-9449 `first-account-is-the-seeded-row`
  - D-9450 `macos-proof-not-a-clean-machine`

  The block's other numbers stay unused. This note does not spell them, because any mention of a number raises the
  ledger's floor.
- **Open choices:** the coordinator ruled yes to all five recommendations (the index's "Open choices" section).
- **Known limit:** no Intel macOS leg unless a hosted Intel runner exists when wave 11 is built (the index's "Known
  limits").
- **Go core and Windows collisions to name in pull request bodies:**
  - wave 3: `ccd/ccrc` (also the Windows port) and `ccd/install-session-hooks.sh` (the deny twins);
  - wave 4: `deploy/build-release.sh` (also the Windows port), the two release workflows and `build-release.test.ts`;
  - wave 5: `ccd/ccrc` (also the Windows port; its `_inst_tree`, which both branches edit), `deploy/deploy.sh` (the
    eighth library) and `ccd/install-session-hooks.sh` (its Node call);
  - waves 2, 6 and 8: `ccd/ccrc` (also the Windows port);
  - wave 9: `ccd/ccrc` (also the Windows port) and `ccd/install-session-hooks.sh` (the deny twins);
  - wave 11: `release-stable.yml`.
