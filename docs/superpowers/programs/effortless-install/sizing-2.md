# Effortless install wave 3 (`sizing-2`): the sizing command

Plan: `docs/superpowers/plans/2026-12-05-effortless-install-w03-sizing-command.md` (index
`docs/superpowers/plans/2026-12-05-effortless-install.md`). Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md`
§2.6 and §5. This note records what was built, where the build departs from the plan and why, what became of each item
wave 2's reviews carried here, and the measurements behind each new guard. It defines one deviation, D-9467.

## What was built

- **`ccrc sizing` and `overlord sizing`** (`ccd/ccrc-sizing`, dispatched from `ccd/ccrc`). One row per applicable key: the key,
  the value it reads now, where that comes from (`ccrc.env`, `sized.env`, `default`, or `unreadable`), the derived value and the
  term that derived it. The value is read by doctor's own reader (`_dr_sizing_reads`), so the verb and doctor's `sizing` check
  read a box one way; the derived values are `deploy/sizing-op.mjs derive --json`, so nothing recomputes one. A key the decider
  leaves unwritten (below its built-in) shows `-`. A first line says whether the box is sized, a server box says it reads none
  of the settings, a derive that cannot run is said with its reason, and the measured machine is printed, so that inside a
  container (where the op reads the host's figures) the operator sees what was measured. `--json` prints the same as one object
  (`role`, `state`, `unmeasured`, `machine`, `rows`). Read-only; exit 0, 2 on a usage error.
- **`ccrc sizing apply`**, the operator's opt-in (D8, D12): `_ccrc_operator_only "sizing apply"` first, then nothing on a server
  box, else `_sizing_write`, each key whose value or source moved printed with its from, its to and why, then the install's own
  renderers re-render the session slice's drop-in and the graph sweep's unit (each only where the install placed it), and one
  `systemctl --user daemon-reload`. It restarts nothing. On macOS it stops after the write: the counts take their values at
  their next read.
- **`_sizing_write`** (`ccd/ccrc`), the one run of the op's `write` onto `sized.env`, shared by `_inst_sizing` and `apply`. It
  answers success only when the op exited 0 and the file at the path is a new one: its device and inode moved, which the op's
  temp-file-and-rename always does (review 5179 M1). Otherwise `SIZING_WHY` names the cause, the op's exit 3 included.
- **The forbidden rows.** The classifier (`approvalguard.ts`) refuses `ccrc sizing apply` and `overlord sizing apply`, and a
  direct run of `ccd/ccrc-sizing` with `apply`; bare `ccrc sizing` and its JSON stay open, in `approvalguard.test.ts` and in
  `fixtures/account-deny/must-allow.json`. `childDenyRules` (`shared/api.ts`) and its bash twin in `ccd/install-session-hooks.sh`
  carry `sizing apply` under both names, beside the update verbs and `setup`. `CLAUDE.md`'s SAFETY section has the bullet.
- **The characterization case** (plan step 1, the ledger's next-wave brief): a box an earlier release installed, with no
  `sized.env`, takes a real `ccrc update` to a release carrying the sizing (the update fixture's FULL flavour, so the staged
  tree's own spine runs); the `settings` array of `ccrc settings --json`, read by the same tree's `ccrc` before and after, is
  byte-identical, and no `sized.env` appears. This also answers review 5152's M14 (a real update over a never-sized box).

## Where the build departs from the plan

1. **D-9467** (`sizing-verb-own-file`): the plan's Files list puts `cmd_sizing` in `ccd/ccrc`. The verb lives in its own file,
   `ccd/ccrc-sizing`, with one dispatch line in `ccd/ccrc`, as wave 9 placed `ccrc setup` in `ccd/ccrc-setup`: `ccd/ccrc` is
   growth-listed at 40 code lines per pull request, and the verb with this wave's carried fixes to `_inst_sizing` and
   `_ccrc_knob` does not fit. The file sources `ccd/ccrc` and `ccd/ccrc-doctor-checks` for its helpers. Two consequences: the
   classifier gains a second row for a direct run of the script with `apply` (wave 9's D-9454 shape), and the install fixture
   tree lists the new file. The session hook's own deny arm (`ccd/session-hook.sh`, held by another programme's worker) has no
   row for either form; `apply` itself refuses inside a session (`CLAUDECODE`), and the child deny file names the verb.

2. **The doctor check table and its core test** (`ccd/ccrc-doctor-checks`, `server/test/ccrc-doctor-core.test.ts`) were held by
   wave 10 (claim 9883). Its worker answered a peer packet YES (mail 53780), and the diff was applied as sent. Wave 5 (the
   private Node) holds hunks of its own for `ccd/ccrc`, `ccrc-install-tree.test.ts` and `installTreeFixture.ts`. I answered
   its packets YES (mail 53791): both apply over this branch, and whichever PR lands second merges main.
3. **`ccrc-settings-carveouts.test.ts`, one characterization row moved on purpose**: `_slice_limit_ok MemoryMax
   9999999999999999E` answered rc 0, and now answers rc 1 (M11 below). `7E` joins the table as the largest accepted `E`.
4. **The shellcheck pin of `ccd/lib/ccrc-settings.sh`** reads one finding under its pin (5 against 6). The new `KNOB_REFUSER`
   assignments carry a `shellcheck disable=SC2034` each: the variable is read by `ccd/ccrc-doctor-checks` and the sizing
   verb, which shellcheck does not see from `ccd/ccrc`. In the generated library, the directive also covers the
   `KNOB_WHY` on the same line. The ratchet passes a lowered count and prints the new pin; the pin is left for whoever next
   holds the baseline file.

## The carries from wave 2's reviews

Each item is copied from the coordinator's list (rulings 3754, 3756, 3777 and 3797), re-found by its text on `main` at
3da719edab (wave 2 merged), and is followed by what this wave did. "Red without the fix" is measured: the fix removed, the
named case run, the fix restored byte for byte (sha1 checked).

- **F1** (review 5152) — every message named `overlord sizing apply` while the verb did not exist; fix round 1 reworded
  them to name nothing. **Done.** The verb exists, so the plan's words are back:
  - doctor's not-sized PASS is `not sized: <n> values would change; run <ccrc> sizing apply`, or `not sized, nothing would
    change`;
  - the unreadable WARN's remedy is the verb;
  - install's not-sized line names `sizing` and `sizing apply`.

  `<ccrc>` is the proved command name, `ccrc` or `overlord`. Cases: doctor-core's not-sized, pinned, darwin and full-run
  cases, and install-tree's installed-box case.
- **F3** (review 5152) — a degraded first install leaves a box that a re-run no longer reads as fresh, and a box whose
  `~/ccrc` is a clone is never fresh, so "re-run install" never sizes either. **Done**, by wording the remedy to the working
  path:
  - the degraded line ends `once the cause is fixed, run '<ccrc> sizing apply'`;
  - the not-sized line names the verb.

  Cases: install-tree's degraded and silent-op cases. The tree-only case now makes `~/ccrc` a real git clone and asserts the
  remedy.
- **F4's container case** (review 5152) — the op measures the host inside a CPU- or memory-limited container. **Done as a
  note, not a fix:** `ccrc sizing` prints the measured machine (`mem=… cores=… swap=… os=…`), followed by "inside a container
  these are the host's figures: pin a value in ccrc.env there". The op itself is unchanged; containers are not a listed
  platform. Case: ccrc-sizing's never-sized rows case asserts the machine line.
- **M4** `README.md` — "applied within a minute by the cap timer" was wrong: `ccd-cap-scopes` caps only scopes still
  uncapped. **Done:** the README now says that a new pane's scope takes the values at the timer's next pass, and names
  `overlord sizing` and `overlord sizing apply`. It is prose, so no case.
- **M5** (stale comments naming "environment, then ccrc.env, then default") — **done in `ccd/ccrc-doctor-checks`** (the
  scopes comment). **Carried:** `deploy/deploy.sh`, `deploy/systemd/ccd-graph-sweep.service` and `ccd/ccd`, which this wave
  does not otherwise touch (the review: "any later wave touching those files").
- **M6** — doctor decided which file refused by matching "sized.env" in the reader's sentence. **Done:** `_ccrc_knob` sets
  `KNOB_REFUSER`, the file its refusal names (ccrc.env, the test-box overlay or sized.env). Both `_dr_sizing_got` and the
  box-settings check compare it with `$CCRC_SIZED_FILE`. No input reaches a sentence that names the other file: the reader
  never quotes a line and prints the home as `~` (probed with five ccrc.env shapes). So the case plants the reader's answer:
  - a ccrc.env refusal whose words name sized.env;
  - a sized.env refusal whose words name no file.

  Against the old code, both planted refusals go the wrong way in both checks (measured).
- **M11** `ccd/ccd-cap-scopes` — **in part.** `_slice_limit_ok` now refuses a size of 2^63 bytes or more
  (`9999999999999999G`, `8E`, `8192P`, `8388608T`, `9007199254740992K`), because systemd's 64-bit field cannot hold it and
  the sweep's whole set-property failed every tick. The comparison is `n < 2^(63 - shift)`, so it forms no product. Cases:
  slice-limits-config gains the edges on both sides (`7E`, `8191P`, `8388607T`, `9007199254740991K`), and the garbage list
  gains the overflows. Red without the fix: all four garbage rows. **Carried:** the sweep's robustness when it sources the
  library (a library that runs `exit 7` or trips `set -u`), and a retry with built-ins when set-property fails. Both are in
  `ccd/ccd-cap-scopes`, which this wave does not touch.
- **M12** — neither install nor doctor looked at the box's role. **Done:**
  - `_inst_sizing` on a `--role server` box writes nothing and says so;
  - doctor's sizing check SKIPs on a box that records `CCRC_ROLE=server`;
  - `sizing apply` writes nothing on a server box.

  Cases: install-tree (fresh server install), doctor-core (server SKIP) and ccrc-sizing (apply on a server box). The first
  two went red without their fixes.
- **M14** — no case drove a real update over a never-sized box. **Done:** ccrc-sizing's characterization case runs a real
  update, using the update fixture's FULL flavour. The box gains no `sized.env`, and the settings array is byte-identical.
- **T2** — the op's exit-3 arm was unpinned, and the install test accepted any exit. **Done on the bash side:**
  - `_sizing_write` names exit 3 ("exit 3: the machine could not be measured");
  - ccrc-sizing's apply case drives it with a `node` stub that exits 3, and asserts exit 1, that line, and nothing written.

  **Carried:** the op's own measurement has no seam to make it fail, so the op side stays unpinned, as the review found.
- **T4** — no case showed a fresh install rendering from what it had just sized. **Done:** ccrc-sizing's fresh-install case
  reads `sized.env` and asserts two things:
  - the slice drop-in's `MemoryMax=` and `MemorySwapMax=` equal it;
  - the graph unit's `TimeoutStartSec` equals the sized budget × 1200 + 600.
- **A3** (review 5167) — the unreadable WARN said to move the file aside, but left out two facts: the rendered units keep
  their values, and a box with no file is never re-sized. **Done:** the remedy is `sizing apply`, which writes the file
  afresh and re-renders. The remedy says to move a non-file aside first, and why moving the file aside alone is not the fix.
  Case: doctor-core's unreadable case.
- **A4** (review 5167) — the degraded install test accepted any `exit \d+`. **Done:** it asserts the op's own line
  (`sizing-op: could not write …`) and exactly `(exit 1)`. The case can no longer pass on a machine the op cannot measure,
  where the op exits 3 and no temp file is made.
- **M1** (review 5179) — the rewrite arm printed "rewritten" when the op exited 0 and wrote nothing. **Done:**
  `_sizing_write` takes a write only when the path's device and inode moved. The op renames a temp file over the path, so
  they always move on a write. Case: ccrc-sizing's apply case runs a stub that exits 0 on `write` over an existing
  `sized.env`. It asserts exit 1, the cause, and a file unchanged byte for byte. Red without the fix (measured). The review
  suggested comparing realpaths; device and inode also catch a write that leaves the path the same.

## The verification

- Suites run through `ccrc test` (the test box): ccrc-sizing, ccrc-install-tree, ccrc-install-role, slice-limits-config,
  ccrc-doctor-core, the settings census, lib, carveouts and verb, sizing-layer, sizing-decider, graph-knobs, cap-scopes,
  approvalguard, account-deny, install-session-hooks, shellcheck-ratchet, the suites that read `CLAUDE.md` (box-token-census,
  coord-pause-route, load-flakes-pin, landing-entry-census, coordinator-skill, mail-hardening, the `*-prose` suites,
  topology-clean), and the guards (deviation-refs, anchors, citations, growth-check, ccrc-cli, install-census,
  single-definition) and `ledger-guard`. All green, except as listed in the wave-done.
- The first fast run, at `1bab6e2029`, was red on two pins of the child deny list that the plan's list did not name:
  `ccd-spawn-child-settings` (the whole list) and `rebrand-command-names` (each `ccrc` rule's second name). Both now carry
  the `sizing apply` rows, the way wave 9 added `setup`'s. A search for every test that pins the `rollout` rule finds only
  these two.
- Mutants, each red then restored: the twin row in `ccd/install-session-hooks.sh` (four cases), the classifier's verb row,
  the classifier's script row, `_sizing_write`'s device-and-inode test, `_inst_sizing`'s server arm, the 2^63 ceiling, and
  doctor's server SKIP.
