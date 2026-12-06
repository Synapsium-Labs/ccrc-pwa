# effortless-install, wave 1 (`plan-1`): the implementation plan

What the ledger should learn from wave 1 (run 5110). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install.md`, measured against `main` at `b64c781a00`.
- **Waves:** ten build waves, 2 to 11, each one pull request. Waves 2, 4, 7 and 9 can start together once the plan lands.
  The order and the reasons are in the plan's section 2.
- **Plan record changes asked of the coordinator:**
  - add `bundles-2` (the updater picks its own bundle; nothing builds on the box) to the bundles epic;
  - add `bootstrap-3` (the private Node, its shim and its fetcher) to the bootstrap epic;
  - narrow `bundles-1`'s title to the release side.
- **Deviations defined** (the first five numbers of the programme's block):
  - D-9446 `private-node-follows-the-pin`
  - D-9447 `large-box-slice-not-kept`
  - D-9448 `box-wide-keys-stay-file-only`
  - D-9449 `first-account-is-the-seeded-row`
  - D-9450 `macos-proof-not-a-clean-machine`

  The block's other five numbers stay unused. This note does not spell them, because any mention of a number raises the
  ledger's floor.
- **Open choices for the coordinator's yes:** five, listed in the plan's "Open choices" section. They are the large box's
  slice rule, the ticket split, the first account, `gh` without the `repo` scope, and where the proof runs.
- **Go core collisions to name in pull request bodies:**
  - wave 4: `deploy/build-release.sh`, the two release workflows and `build-release.test.ts`;
  - wave 5: `deploy/deploy.sh`.
