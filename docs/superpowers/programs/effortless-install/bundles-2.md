# effortless-install, wave 6 (`bundles-2`): the updater takes its bundle; nothing builds on the box

What the ledger should learn from wave 6 (run 5320). The coordinator folds it into the ledger on its own ledger branch;
this note edits nothing else.

- **Plan:** `docs/superpowers/plans/2026-12-05-effortless-install-w06-bundle-picker.md`, under the index's global
  constraints. Spec §2.3, §2.8, D10.
- **Deviation number:** D-9469 is this wave's, and only if a real deviation is found (call 3793).

## The wave file checked against the merged wave 5 (#4469, 97f1deb57d)

- The wave file names `_inst_private_node`. Wave 5 built `_pn_inst_tree`, in `ccd/lib/private-node.sh`; this wave calls
  that one. `INST_PN_TARGET` and `CCRC_NODE_PATH_PREFIX` are the names that merged, as the wave file says.
- The pin is `deploy/node-pin.conf` (call 3695), not `deploy/node-pin.env` as the index's "In short" still says.
- `cmd_update` decided the private Node in a local (`upd_pn`) and passed it to `_pn_preflight` as a one-call
  environment. It did not set `INST_PRIVATE_NODE`, which the wave file says the picker reads. This wave sets it there,
  before `_upd_resolve`.

## The carries (copied from the coordinator's list of 2026-12-07)

Every item is this wave's unless it says "note only". A red test comes first where the item is a behaviour. An item that
does not fit this wave's code paths goes into "Left over" below, with the reason, and the coordinator carries it again.

### A. The plan's own corrections

1. The wave file names `_inst_private_node` and `INST_PN_TARGET`; wave 5 built `_pn_inst_tree` in
   `ccd/lib/private-node.sh`. Use the names that merged.
2. The pin is `deploy/node-pin.conf` (call 3695), not `node-pin.env`.
3. The code map's `building` WARN on a fresh box: a fresh install shows doctor's graphify line as `WARN … building`,
   never FAIL, while the background build runs.

### B. Wave 4 (`bundles-1`), review 5165 round 3 and earlier

4. I1: a link re-entering through the root name `tree` passes `br_link_inside` (`deploy/build-release.sh`). Red case,
   then refuse it.
5. I2: no test reaches the `br_pty_helpers` call in `build-release.sh`. Add one.
6. N4: a newline in a link's name. Refuse or quote it, with a case.
7. M2: when a placed tree's private Node is checked on the box, compare each link with `MANIFEST.links`, so a link that
   differs from what the build recorded refuses.
8. A mac bundle check: the darwin bundle's agent `spawn-helper` keeps its execute bit through the bundle path the
   picker installs (prove the box side with the bundle the box unpacks).

### C. Wave 5 (`bootstrap-3`): call 3904 and review 5309 (call 4001)

9. The inherited `CCRC_NODE` in a hand-run session (a pane that exported it before an update).
10. Concurrent fetches of the same Node into the store.
11. The kept-tree `npm ci`: which Node runs it (both arms, `npm ci` and the bundle's modules, use the target Node).
12. The update-phases bounds pin; D-9475's exit condition; the unmeasured bounds of the update-private-node cases.
13. F1 (low): `--downgrade` lifts the version floor only; the capability floor needs `--below-cap`. Doctor's remedy
    `update --to <v> --downgrade --private-node --force` dies "pass --below-cap" on a box that a `rollback --below-cap`
    left on an older build. The remedy names what it needs, or says so in its words, with a case.
14. Minors (review 5309's "Minor list"): the stale "Doctor." bullet of `bootstrap-3.md`; its fix-round-2 line not citing
    call 3981; the two unanchored `toContain` remedy assertions in `ccrc-doctor-private-node.test.ts`; no case pinning
    the floor arm's remedy; no case with a stamp version the regexp refuses (`v1.2`, `1.0.0`, `v1.0.0-rc.1`); the
    `existsSync` that was already true before the update; the remedy's run printing `ccrc` where doctor printed
    `overlord`.

### D. Wave 3 (`sizing-2`), review 5206 (call 3857), minors M-c to M-l

15. M-c `KNOB_REFUSER`'s empty arm has no red test. M-d `sizing --json` is not redacted where the text form is. M-e the
    apply's graph unit is not asserted. M-f the WARN text against 2^63. M-g the env-first render against the report.
    M-h it renders from its own tree, not `~/ccrc`. M-i no `update.lock` around `sizing apply` (a partial apply). M-j
    `jq` absence unchecked. M-k the shellcheck pin's slack. M-l cosmetic. (F1, M-a and M-b are another ticket's.)

### E. Wave 10 (`finish-2`): calls 3932, 3976 and 4017; after #4473 merges

16. `overlord setup --github` checks the token's `repo` scope.
17. `ccd/ccrc`: the macOS install line, and the two stale comments that still say a missing linger FAILs.
18. m1: the first-run purity scan misses a dynamic `import(` at the start of a line.
19. m2: the Fleet screen re-reads `/api/setup` on every session-count change.
20. F1 (review 5312): `pwa/src/fleet/FirstRunPanel.tsx`'s success handler runs `'absent' in a` before
    `readFirstRunWire(a)`; a 200 whose body is `null` or a primitive throws there and leaves the read on loading. Guard
    the object first, with a case.
21. F2: a hung first-run read shows loading cards and no New project door for up to 20 s. Give `api.setup()` a short
    timeout, or record it as a residual.
22. F3: no browser case draws the panel itself (no fixture answers `/api/setup` with a wire). Add one.
23. The seven minors in review 5312's "Minor" list (unknown step word, `getJsonOrAbsent<unknown>`, the microtask flush,
    two case names, a comment, `finish-2.md`'s count, the loading cards on every empty mount).
24. Note only: the setup record over the agent link in remote fleet mode stays a residual (call 3822); not this wave.

### F. The operator's ruling of 2026-12-07 (ticket `defaults-1`, call 3900)

"Every setting ccrc reads should be created by install with default values; nothing should depend on a file a person has
to create by hand."

25. Install writes a commented template, with each default, for every settings file a reader on the box reads and that
    a person would otherwise create by hand. Audit every reader: an absent file or an all-commented file never errors
    and never WARNs. Opt-in records keep their meaning when absent (`sized.env`, `setup.json`, `exposure.env`: absence
    there is a fact, so no template). `ccclip.env` gets its Mac-side template. Check the server-role files on a fresh
    box as well. Start from a census test that lists each reader and the file it reads, red on a file install does not
    write. If it grows past the wave, stop at the census and the cheap templates, and mail the coordinator the rest.

## What shipped

(Filled in as the wave lands.)

## Left over

(Filled in as the wave lands.)
