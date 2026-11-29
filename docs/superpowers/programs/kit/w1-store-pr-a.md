# Kit W1, PR A: the store, the layers, the deciders and the drift read (task note)

**Task note** · 2026-11-29 · Run 4354 (programme wave 2 of 7, the spec's W1) · Plan:
`docs/superpowers/plans/2026-11-29-kit-w1-store.md` (Tasks A1 to A9) · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md`
§3, §4, §7, §8 wave 1.

## What landed

- **Context C12 Kit**, registered beside C11: `CCD_CONTEXTS`, the architecture spec's context list, sentence, table row
  (`kit/**`) and dependency paragraph, the `ccd/contexts.tsv` legend and rows, and CLAUDE.md's Rings bullet.
- **The vocabulary** (`shared/kit.ts`, L0): package, source, layer, kit entry and kit, the decision and its refusal words,
  the census wire (`CensusLine`) and the drift wire (`DriftRow`). One type-only import, so the census's part states derive
  from the read-failure vocabulary's owner.
- **Three deciders** (`server/src/kit/`, L1): `decideKit` (the union of role, project and flow layers, the `ccrc` built-in
  always added, then the policy: unknown package, untrusted source, a package that may carry a hook on the Overlord's
  role), `seedOf` (the census to the store's starting packages, trusted sources and role layers; "most homes" is strictly
  more than half of the homes measured), `driftOf` (one session's kit beside what its home loads, or why it cannot say).
- **The store** (`kitStore.ts`, L3; migration 143, after main took 142): `kit_packages`, `kit_sources`, `kit_layers`, `kit_events`, one writer
  each, one transaction per write with its event row.
- **The census** (`ccd kit-homes --all`, read-only, cap word `kit-homes-v1`, enrolled on `--all` in the agent's
  whitelist) and its adapter (`homeCensus.ts`, L3). It reports names, versions, sanitized source locations, read states
  and 12-hex hook fingerprints, not hook commands or MCP arguments.
- **Six doors** (`routes.ts`, L4) under `/api/kit`: the store view, the drift read, the seed preview and apply, a layer
  write and a source's trust. Reads behind the session gate; writes behind the account gate, with the step-up on a
  widening. Their census describe is in `box-token-census.test.ts`.
- **The launch-profile lane reports the roles it decided** (`ProfileLaneResult.roles`), which the watcher keeps for the
  drift read. No write of the lane changed.

Nothing changes a launch: every launch profile row and digest is byte-identical, no home is written, and the one new ccd
verb reads only.

## Departures from the plan (each in the plan's "Deviations found")

- **D-9191**: the census grows `ccd/ccd` past the growth check's per-PR limit; waiver
  `server/test/growth-waivers/D-9191-ccd-ccd.json`.
- The census does not decide "ccrc's own hook": the server does, against `LAUNCH_HOOK_COMMAND`'s fingerprint.
- The drift read takes each session's role from the launch-profile lane instead of assembling role facts.
- A home the census could not measure for seed never votes. An unread home stays unmeasured for drift unless the
  role does not load user settings. The Overlord is that exception (D-9192 in the plan); its launch profile is unchanged.
- A present hooks or tool-server declaration of the wrong shape, including `null`, is unreadable. Any unreadable
  sighting at the selected version makes the stored parts `unmeasured`, and the Overlord refuses the package as it
  would a hooked package. Measured sightings at the same exact version are combined; a lower version contributes no parts.
- The seed preview supplies both counts and a digest of the proposed rows. Apply refuses a changed plan even when the
  counts are unchanged. Drift refuses a failed current listing rather than showing the last broadcast fleet.
- The box-token section names all six Kit doors. The Kit census pins the method and path in both directions without
  changing any coordination-write count.
- The fast-CI fix round adds those six routes to the auth sweep without changing the exemption map. It also preserves
  the Docs dispatcher usage sequence, reuses `RowStandingFacts`, and makes the measured runner's not-ran check explicit.
  The redactor census now pins exactly one Kit-specific jq projection, up from no inline sites. The update launcher's
  origin-only redactor cannot preserve repository paths or return SCP sources.

## For the ledger and the next waves

- **Migration slot:** 142 was the next slot on main at the draft's migration conflict sync. Re-measure before landing and move
  Kit after any migrations that land first; this draft does not reserve the slot.
- **PR B** (the console's Kit place at `/kit` and its browser check) is a new run, per the coordinator's ruling.
- **Before PR B polls the drift read:** time one census on a fixture of realistic size (homes × plugins × agents); the
  verb has no row in the remote runner's timeout table (it takes the flat default) and the door has no single-flight.
- **Wave 3 inherits:** the kit's projection into `launch-profiles.json` (and so its digest); the `ccrc` package as a real
  store row; version rolls (K10); the Overlord's hook approval (§10); and the measurements wave 0 owed (a plugin's own tool
  server).
- Version selection is not semver-aware: dotted numeric releases sort above nonnumeric strings, with string order
  for nonnumeric versions and numeric ties. A malformed plugin part is reported as unreadable on the wire; the seed
  event does not trace operator rows the seed kept.
