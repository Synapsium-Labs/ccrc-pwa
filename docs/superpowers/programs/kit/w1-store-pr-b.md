# Kit W1, PR B: review 4374's carries and the console's Kit place (task note)

**Task note** · 2026-11-29 · Run 4383 (programme wave 3 of 8, the spec's W1 PR B) · Plan:
`docs/superpowers/plans/2026-11-29-kit-w1-store.md` (section "PR B carries (review 4374)", Tasks C1 to C8, then B1 to
B3) · Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` §4, §7, §8 wave 1, §10.

## What landed

- **The carries of review 4374** (the coordinator's rulings, each with its failing test first):
  - C1: the census reports a marketplace whose location could be a local path by name only, so no such path reaches
    `kit_sources` or any answer. After review 4391 (F1, F2) the rule fails closed: a location is kept only as a URL
    whose scheme is `https`, `http`, `ssh`, `git`, `git+https` or `git+ssh` (userinfo, query and fragment removed), an
    SCP source written with a user (the user removed), or a bare `owner/repo` from a bare string source or a `repo`
    field. A `path` field's value is blank whatever the kind; a scheme URL needs a real host, a run that starts with a
    letter or a digit and holds no `/`, `:` or `@`, before an optional `:port` (review 4393 N1); everything else is
    blank. The query and fragment are dropped first, before every other test, so nothing after a `?` or `#` survives
    (review 4397 F1). Before even that, a scheme URL whose original text holds an `@` anywhere after the end of its
    authority (the first `/`, `?` or `#` after the `//`) is blank, so text that stood before an `@` is never printed
    (review 4402 F2). Each arm has its own canary.
  - C2: the seed leaves a package whose marketplace no read home lists, or whose key has no `@`, out of every seeded role
    layer. The store still holds it, and the preview lists it in `leftOut` with the reason `untrusted-source`. A worker's
    drift row after the seed is not refused for it.
  - C3: a plugin manifest that names `skills`, `agents` or `commands` reads that plugin's parts as unreadable (the seed
    stores them `unmeasured`), never as empty.
  - C4: the seed apply refuses `role-layers-exist` (409) when any role layer is stored, writing nothing. The check runs
    inside the writer's transaction, after `already-seeded`. The preview answers `roleLayersHeld`, so the console says
    so before Apply. A project layer never blocks the seed. No door removes a layer, so the coordinator ruled (a): the
    layer door refuses a role-scope write while the store is unseeded (`seed-first`, 409), decided in L1 beside
    `seededOf`, and the console shows role layers without controls until the seed. A project write is unaffected.
  - C5: a non-boolean `enabledPlugins` value makes its settings file `malformed`. The full-home case that pinned the old
    drop changed on purpose; the odd value now has malformed cases of its own.
  - C6: guards that go red: the `description` key of a plugin hooks file, the fail-closed arms of the settings reader and
    of both final assemblies (planted with a PATH shim in the fixture home), and ccd's source-kind list against
    `KIT_SOURCE_KINDS`. The no-write snapshot plants the harness stubs itself, with no warm-up run of the verb.
  - C7: a project name with a slash (`project-a%2Fb`) is refused `bad-project` and writes nothing, through `isWsProject`.
  - C8: stale text in the store test, the vocabulary header and the plan (migration 143, D-9192's exception, the
    `account-unmeasured` word, open choice 4 worded as Task A3 is).
- **The console's Kit place** (`/kit`, context C12, opened from a door row on the Settings index, not a counted section):
  Drift (per session: account, project, role, state, missing and extra, its home-only names, a reason in words for every
  unmeasured row, and the summary line; a session with home-only items never reads "Same"), Layers (per role, then per
  stored project layer: remove, and add from the store's packages; a package whose source is not trusted is marked, with
  a sentence pointing at that source's Trust control, and a package whose key names no marketplace is never offered),
  Packages and sources (version, source, parts, a warning line for a hook or unmeasured parts, a trust toggle per
  source), and Seed (only while unseeded: the counts, the majority, the left-out packages, the held role layers, and
  Apply carrying the preview's expectation; a seeded store says so). Every wire and refusal word maps through
  `kitWords.ts` (L1), which also decides what to mark untrusted, what the picker offers, a drift row's label and
  home-only lines, whether the Seed part shows and what a held role row says. A refused or unreadable read says which
  part failed, in words. Every write row, Apply and every Trust toggle are held while any store read is in flight, so a
  superseded read never frees a row early (review 4393 N2); the drift read after a write runs unawaited. The screen
  reads on open and on Read again (held while a read is in flight); it never polls, since each drift or preview read
  runs one census on the fleet box.
- **ccrc's own skills leave the home-only list** (review 4393 N3, K12): the census reports per home `ccrcSkills`, the
  skills named `ccrc-<x>` whose tree the install spine staged at `~/.cc-sessions/<x>-skill` (the doctor's own naming
  rule; no second list of names), and `driftOf` leaves them out of `homeOnly`. An older ccd without the field reads them
  as home-only, as before.
- **The doors' answer shapes** the console reads (`SeedPlan`, `SeedExpectation` and the three read answers) are in
  `shared/kit.ts`; `seedOf.ts` re-exports the first two, so the PWA imports no server file.
- **The browser check** (`pwa/browser/kit-screen.browser.test.ts`) at 390x844 and 1440x900: the screen loads from mocked
  reads, nothing scrolls sideways (the page and the Kit place itself), the drift rows are reachable, and the layer editor
  sends the expected bodies; at 390x844 it also draws an unseeded store's Seed part and a refused read.

No launch changes, no home is written, no coord.db migration is added, and `ccd/ccd` grows by a few net lines (the
`ccrcSkills` helper of review 4393 N3), within the growth check's per-PR limit, so this PR needs no growth waiver.

## Departures from the plan

- The browser file is `kit-screen.browser.test.ts`, not `kit-screen.spec.ts`: the browser suite includes only
  `*.browser.test.{ts,tsx}` (recorded in the plan's "Deviations found", without a number).
- The Kit screen keeps its own small read hook (`useKitRead`) beside the settings cards' shared `useCardRead`, which
  turns a refusal into an HTTP status and returns an untyped view; the kit reads go through the API client's
  `readAnswer` so each refusal word reaches `kitWords.ts`. The architecture spec's C12 paragraph names the screen's PWA
  edges (the settings cards' door hook and section context, and the step-up's confirm).
- `/kit` has no "Go to" palette command: the palette offers top routes and pages under one, so the Settings index row is
  its door.

## Known limits

- A store that already holds a role layer written before the seed (possible only before `seed-first`) can never be
  seeded: no door removes a layer. No box has seeded, so none is known to hold one.
- A bare string source or a `repo` field holding a one-slash relative path (`dir/file`) cannot be told from
  `owner/repo` and is kept; the same text in a `path` field or a `git` url is blanked.
- An SCP source written with a user keeps its remote path, so `u@localhost:/home/x` reads `localhost:/home/x` (review
  4393 A7). A scheme URL whose password holds a raw `/`, `?` or `#` is no longer a limit: an `@` after the end of the
  authority makes the location blank (review 4402 F2).
- The `graphify` skill is ccrc's own (the spec's §2 counts it with ccrc's copied skills), but the staged-tree rule cannot
  name it without a second list: it has no `ccrc-` name and no staged tree. Until wave 4 (the spec's W2, the `ccrc`
  package and one lane live), a home with `graphify` reads "Same, with items of its own" and lists `graphify`. The fix
  is W2's: the `ccrc` package names `graphify`, and the census reads ccrc's own skills from that package (review 4397
  F3, ruled a known limit).
- Every successful write starts its own drift read, unawaited, so several censuses can run on the fleet box at once if
  the operator writes quickly; the newest answer wins, so nothing is wrong, it only costs (review 4397 A6).
- After a refused or step-up Apply, the button reads "Applying…" beside the refusal line until the store and preview
  reads settle; and Apply's hold counts the store read only, so after Read again the store can land before the preview
  and Apply is offered with the older expectation. The server refuses a moved census (`census-changed`), so no wrong act
  lands (review 4397 A7).
- Two devices writing the same layer at once: the door replaces the whole list (as PR A built it), so the later write
  wins. The Kit place holds its own controls until its re-read lands, which covers one device only.

## For the ledger and the next waves

- Review 4374's A2 (a plugin's hooks declared in skill or agent frontmatter are not read by the census) is not in this
  PR: the coordinator named it worth a ruling for the later waves, before any lane composes the Overlord's kit.
- The fuller drift view, a session's kit beside what its home loads now (spec §7), is a later wave's; this PR draws
  missing, extra and home-only names (plan open choice 4).
- A `no-marketplace` left-out reason decided in the seed would let the console stop testing `source === ''` itself.
  `GET /api/kit` still answers `events`, which the shared answer type does not describe and the console does not read.
- Display predicates still in the screen (`KitScreen.tsx`, L4) rather than `kitWords.ts`, each over a field of the
  wire: a role row is read-only while the store is unseeded (a restatement of the door's `seed-first` rule, so a change to
  that rule changes in two places), and a source with an empty name has no Trust control. Moving them into `kitWords.ts`
  is a later cleanup. The held role layers have one owner, `roleLayersHeldOf` in `shared/kit.ts`, which the server's
  seed preview and the console's stored-layer reading both call.
- The staged-tree rule for ccrc's own skills also claims a home skill `ccrc-overlord` (its tree is staged too), and an
  unsearchable `~/.cc-sessions` reads as "not ccrc's" for every skill: the conservative direction, so those skills show
  as home-only.
- Every role with no packages draws its own empty picker, which makes the page long on a phone.
