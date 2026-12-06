# Effortless install wave 2 (`sizing-1`): the sizing decider

Plan: `docs/superpowers/plans/2026-12-05-effortless-install-w02-sizing-decider.md` (index
`docs/superpowers/plans/2026-12-05-effortless-install.md`). Spec: `docs/superpowers/specs/2026-12-05-effortless-install-design.md`
§2.6. This note records what was built, where the build departs from the plan and why, and the measurements behind each new
guard. It defines one deviation, D-9451. A second, D-9455 (the growth waiver for `ccd/ccrc-doctor-checks`), is defined in
the wave plan's `## Deviations found` section, where the growth check reads its D-numbers; both go to the index.

## What was built

- **The decider.** `shared/sizing.mjs` (L0, imports nothing) and `shared/sizing.d.mts`: `SIZED_KEYS`, `deriveSizing` and
  `sizedEnvText`, to the plan's formulas. `deploy/sizing-op.mjs derive [--json]` measures the machine (`os.totalmem()`,
  `os.cpus().length`, `SwapTotal` from `/proc/meminfo`, 0 on darwin) and prints the derived file, or the `Sizing`
  object with `--json`; `write <path>` writes it through a temp file beside the target (created exclusively, under a name with random hex,
  fsynced), then a rename, and removes the temp file when the write fails; a short write is a failure too (fix round 2,
  A2), so it never replaces the file. Both exit 3 when the machine cannot be measured, and 2 on a usage error. The op runs
  `main` only as the process's entry, compared by the real path of `process.argv[1]`, as the repo's other entry points do
  (fix round 2, F1): compared as typed, the op did nothing and exited 0 when reached through a symlinked `~/ccrc`, and
  `_inst_sizing` now also checks that the file exists before it says written. `server/test/sizing-decider.test.ts` holds
  the plan's table rows, the boundary block and a purity scan.
- **The `sized` layer.** `_ccrc_knob` reads `~/.ccrc/sized.env` (`CCRC_SIZED_FILE`) for a key in `SIZED_KEYS` that neither the
  environment (outside `file` mode) nor `ccrc.env` names, after the test box overlay branch, by recursing once with the sized file
  as the file, and reports `KNOB_FROM=sized`. A bad line there refuses that key exactly as a bad `ccrc.env` line does, naming
  `sized.env`. The generated settings library carries `SIZED_KEYS` and `CCRC_SIZED_FILE`. `server/test/sizing-layer.test.ts`
  pins the order, the refusal, the two key lists equal in both directions, the two key sets disjoint, and the same cases through
  the library sourced alone.
- **The three pane-scope keys.** `CCRC_PANE_SCOPE_MEMORY_HIGH` (8G), `CCRC_PANE_SCOPE_MEMORY_MAX` (12G) and
  `CCRC_PANE_SCOPE_SWAP_MAX` (2G) join `CCRC_SETTINGS`, both box settings tables (family `session-slice`, applied on the next
  `ccd-cap-scopes` tick) and `deploy/ccrc.env.example`. `ccd/ccd-cap-scopes` sources the installed settings library and reads
  them.
- **The graph path** (`ccd/graph-resolve`'s `_gr_knobs`) takes `sized` as a measured value, like `file`: no WARN, no fallback.
- **`_inst_sizing`**, after `_inst_env` in the spine: it rewrites `sized.env` where one exists, writes one on a first install,
  and otherwise writes nothing. `cmd_install` decides the first install once, before the spine, as `INST_FRESH`: none of the
  installed record, the build stamp and `~/ccrc` exists. `INST_FRESH` is assigned at file scope, so the environment cannot set it.
- **Doctor's `sizing` check** prints its verdict, then a `value:` note per applicable key (value, source word, and why), and,
  on a box that is not sized, a `would change:` note per key whose effective value differs from the derived one. On darwin it
  lists only the four counts. The notes use a new `_dr_note`, printed in the `remedy:` line's shape. No production code parses
  doctor's lines (every reader uses its exit code); the fleet shape test reads the notes as continuations.
- **The source word.** `BoxSettingSource` gains `sized`; `cmd_settings` emits it and the console's box settings card names it.

## Where the build departs from the plan

1. **D-9451** (`doctor-sizing-two-more-verdicts`): plan step 8 lists four verdict lines for doctor's `sizing` check. The build
   has two more, both PASS or SKIP, never a WARN, so a healthy box's WARN set (wave 10's "exactly these WARNs" case) is unchanged:
   - `PASS sizing: not sized; what sizing would change could not be measured: <why>`, when the box is not sized and the derive
     fails (no Node, or the machine cannot be measured). A box running its defaults is healthy; doctor says what it could not
     measure rather than failing.
   - `SKIP sizing: a setting could not be read, which the box-settings check reports: <keys>`, when a sized key is refused by
     `ccrc.env` itself (not by `sized.env`). That refusal already has its WARN and remedy in the box-settings check; a second
     WARN here would report one fault twice.
2. **The memory keys are never sized in the dangerous direction** (fix round 1, the coordinator's call 3753, which the
   coordinator carries into spec §2.6 and the wave file's table). The review measured the plan's formulas on the sizes
   machines report, which are below nominal, and found small limits that a first install applies at once: 3.82 GiB gave
   pane high and pane max both 1G, so no throttle band before the kill, and every box under 96 GiB got pane limits below
   the built-ins. A pane at its MemoryMax is OOM-killed inside its scope, so too small is the dangerous direction. Five
   rules now apply, all in `shared/sizing.mjs`:
   - Memory and swap are measured in MiB and rounded to the nearest GiB (`wholeGiB`), so a VM reporting 3.82 GiB is the
     4 GiB row, and a "2 GiB" swap file a few kB short is 2.
   - The three pane keys are never sized below the built-in defaults (8G, 12G, 2G, exported as `PANE_BUILT_INS` and
     pinned equal to `ccd/ccrc`'s defaults, because an L0 file cannot read the bash table). Where the formula gives less,
     the key is not written to `sized.env`, and the built-in applies.
   - A session slice under 3G, one run's budget, is not written, nor is its swap (a quarter of the slice).
   - The slice's swap follows the pane rule (fix round 2, the coordinator's call 3778): it is never sized below its 6G
     built-in (`SLICE_BUILT_INS`, pinned to `ccd/ccrc`'s default the same way), so where the formula gives less, the key
     is not written. Slices below the pane's 8G high on 5 to 13 GiB machines are accepted as ruled.
   - Pane high is always below pane max, comparing the effective values. A sweep over every whole GiB from 1 to 1024
     and the reported sizes pins this, together with the other four rules.

   So a 4 GiB machine sizes only the counts, a 16 GiB one sizes the slice (14G; its swap stays the built-in), a 32 GiB
   one with 8 GiB of swap sizes the slice swap too (28G, 7G), 64 GiB adds pane swap 2G, and
   from 96 GiB the pane keys are 8G, 12G and 2G. `server/test/sizing-decider.test.ts` holds the plan's nominal rows with
   these results, and rows for the reported sizes 3.82, 7.75, 15.6 and 31.3 GiB.
3. **A key pinned in `ccrc.env` is never a `would change:` line.** `sizing apply` writes `sized.env`, which `ccrc.env` beats, so
   applying would not change that key's effective value; doctor's count and notes say what would change on the box.
4. **`ccd-cap-scopes` keeps capping without the library.** With the installed settings library absent or unreadable, or a key
   refused, it uses the built-in value for that key, stays silent apart from its `capped N` line, and exits 0: it is the OOM
   guardrail and must not stop. The settings census gains `TOLERANT_SWEEPS` (one row, its own pinned loader, guard `W29-S5t`) for
   this, the recorded "legitimately different" reason beside the sweeps that stop when the library cannot load. The library
   also carries `_slice_limit_ok`, so the cap never applies a bare number as bytes; a library older than this change (no
   `_slice_limit_ok`) falls back to the built-in values.
5. **The box-settings doctor check leaves the sized layer to `sizing`.** It lists a `sized` key as neither set nor unset, and a
   refusal from `sized.env` gets no `ccrc.env` remedy there; a refusal from `ccrc.env` itself is reported exactly as before.
6. **`CCRC_NODE`** (the interpreter wave 5 will set) is read from the environment only, and is classed `handshake` in the
   settings census. Wave 9 added the same key for `ccd/ccrc-setup`; the merge keeps one row, whose reason names both
   readers (fix round 2).
7. **The console's family fold line counts `sized` rows** (`FamilyGroup.inSized`), so a family set only by `sized.env` does not
   read "none set".
8. **Files beyond the wave file's list, each forced by the new keys:** `README.md`'s settings paragraph, doctor's sweeps list,
   the count pins in `ccrc-settings-verb`, `graph-knobs`, `testbox-knobs` and the console card test, the eighteen box-settings
   corpus fixtures (regenerated), the single-definition census of the record and stamp paths, and the install and doctor
   fixture trees, which now carry the op. `server/test/census-w5/paneScopes.test.ts`, which the wave file lists, needed no
   edit: its pins match the `set-property` sites and their fixtures, and nothing in this wave changed them.
9. **The op counts `os.cpus()`, not `os.availableParallelism()`.** It takes no deviation number: the coordinator's call
   3743 is the record. The plan's Interfaces line
   names `os.availableParallelism()`, which a cgroup CPU quota limits (on the large box it answered 14 of 16 inside the session
   slice, so the counts came out 1/3/3/4 instead of 2/4/4/5). So the op counts `os.cpus().length`, falling back to
   `os.availableParallelism()` only when that list is empty, so the large box keeps its counts and the values do not depend on
   which slice the op runs in. The op exports `coresOf`, and `server/test/sizing-decider.test.ts` drives it with stubs, so
   a mutant to `min(cpus, availableParallelism())` goes red. In a container with a CPU or memory quota, `os.cpus()` and
   `os.totalmem()` read the host's values, so the counts and limits would be the host's; containers are not a listed
   platform, and that is a note for wave 3.

## Temporary wording until wave 3

This is not a deviation. The plan's step 8 has doctor name `sizing apply`, and the build first had install name it too.
That verb comes with wave 3, so until then no printed line names a verb or a step that does not work today (the
coordinator's call 3754):
- Doctor's not-sized line says the box uses the built-in limits. Its `would change:` notes name the keys and values, with
  no verb.
- The remedy of the `sized.env unreadable` WARN is to move the file aside, which returns the box to the built-in limits.
- Install's line for a box that was never sized says what happened (none was written, and the box keeps the built-in
  limits). The degraded first-install line says what happened and offers no remedy: running install again does not size
  a box whose first install could not.

Wave 3's brief restores the plan's words with its verb. It also carries the real remedy for a degraded first install,
and the case of a checkout cloned to `~/ccrc` itself, which is never a first install.

## Measured

- Every guard below was deleted or mutated in turn and its own case went red, then restored green:
  - `INST_FRESH`: the condition forced true reds the installed-box and `deploy.sh`-box cases; each of the three signs dropped
    alone reds its own single-sign case.
  - `ccd-cap-scopes`: each of the three size checks, the three refusal fallbacks and the old-library guard (seven mutants) reds
    exactly one case.
  - The box-settings check's two sized arms each red their own case.
  - Fix round 2: the op's old entry guard reds the op case run through a symlinked directory and the install case run
    through a symlinked tree; a single unchecked write reds both short-write cases; the slice swap floor removed reds
    seven cases; `_inst_sizing`'s file check removed reds the case whose op exits 0 and writes nothing.
- A box that was never sized gains no `sized.env` on update: the installed-box case, the `deploy.sh`-box case and the
  three single-sign cases.
- `shellcheck` over `ccd/ccrc` does not finish on the build box (it runs out of memory), so the shellcheck ratchet for that
  file is CI's.
