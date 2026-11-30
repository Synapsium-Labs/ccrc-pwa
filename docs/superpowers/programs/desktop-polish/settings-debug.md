# A Debug section in Settings (desktop polish wave 214, run 4473)

The task note for wave 214, written by its worker for the coordinator to fold into the ledger. It builds section 2 of the
Debug section's design note (`2026-11-30-settings-debug-section-design.md`, read from the read-only copy the brief named;
it lands with the programme's ledger pull request), on the operator's direction of 2026-11-30: one Debug section for
what has no use to an operator running the fleet, every such setting moved there. Each claim says whether it was
**measured** on this branch or **inferred**.

What changes for a person: the Settings index ends with Debug and no longer lists Reader lab or Measure highlighting;
Automation loses Shadow lanes, Work in transcript folders and Test box, Updates loses Box settings, Security loses
Permission prompts (M38); the Debug page holds those five cards, then the doors to Reader lab and Measure highlighting.
Nothing is removed, no setting changes value, and no agent file, route, wire field or migration changes. Fix round 1
(section 8) changed words only in `shared/`, `server/` and `ccd/`, and one path, so that each one that pointed at a
moved card now points at Debug, as the coordinator ruled.

## 1. What each task did

| Task | What it did |
|---|---|
| T1 | `'debug'` is the last row of `SETTINGS_SECTIONS` (`pwa/src/lib/routes.ts`), so its route `/settings/debug` and its palette command `go-settings-debug` ("Go to Settings › Debug") are derived from the one list, as every section's are; no second list. Its index row has its icon (`SECTION_ICON.debug`, `folder-code`, vendored and unused until now) and the note's purpose line (`SETTINGS_INDEX_TEXT.purpose.debug`, the note's 2.3 sentence). It has no status line: `sectionStatus` (L1) answers a new `{ kind: 'none' }` for Debug, with or without the frame's view, and the index row draws nothing for it. `sectionStatus` now also takes a null view and answers the skeleton for every measured section, which is what the index did inline before; the decision moved into the decider. `SettingsFrame` maps `debug` to `DebugSection`. |
| T2 | `pwa/src/screens/settings/DebugSection.tsx` (new, L4, context of `screens/settings/**`) mounts, in the note's order, Shadow lanes (its replay quiz block is inside `ShadowLanesSection`, untouched), Test box, Work in transcript folders, Box settings and Permission prompts, then the two doors. Each card left its old page in the same commit: `AutomationSection` (fourteen cards now), `UpdatesSection` (`UPDATES_CARDS` is three) and `SecuritySection`. Each card keeps its component, words and reads: Test box and Box settings take the frame's one view as before (Box settings is drawn when the updates view has a node, as on Updates); Shadow lanes, transcripts and the census read what they read before. The doors are `SettingsIndexRow`, now exported, so a door to a measurement page is one shape wherever it stands; they keep `/settings/reader-lab`, `/settings/measure-highlighting`, `go-reader-lab` and `go-measure-highlighting`. Kit stays a door on the index. |
| T3 | The index lists the sections (Debug last), then the Kit door only. The pins that count or order the index, the sections, the cards and the settings commands follow (section 4). |

Two calls the note left open, mailed to the coordinator, who kept both (mail 44995):

- The moved cards keep their word keys where they are in `SETTINGS_CARDS` (`automation.shadowLanes`, `automation.testbox`,
  `automation.transcripts`, `updates.boxSettings`, `security.approvalCensus`), and `SETTINGS_CARDS.debug` is empty: the
  card components read those keys, and `ShadowLanesSection.tsx` is held by the Kit live-arm wave. **Follow-up:** the keys
  move under `debug` in a later wave, once Shadow lanes is free. Moving the keys changes no word a person reads. (The
  words elsewhere that named Automation as the moved cards' page did need changing: section 8, F2.)
- Debug's icon is `folder-code`, and its two doors reuse the index row component.

## 2. Red first

The new suite, `pwa/test/settings-debug.test.tsx`, was run against `main`'s sources on a scratch clone (measured: 10 of
10 red), then against the change (10 of 10 green):

- T1: `debug is the last of the one section list, titled Debug`; `the index draws Debug last, with its icon, its purpose
  line and no status line, before and after the reads land`; `its status is none, never a skeleton, where every measured
  section waits on the view`; `go-settings-debug is derived from the route table: Go to Settings › Debug, at
  /settings/debug`; `the page is Debug under the h1 Settings, its title Debug · Settings · ccrc`.
- T2: `mounts Shadow lanes, Test box, Work in transcript folders, Box settings and Permission prompts, in that order,
  then the two doors`; `a fleet with no node has no Box settings card on Debug, as before on Updates`; `each moved card
  is drawn on exactly one page, Debug, once`; `a door is its command: an ordinary click lands on its own route, a
  modified one is left to the browser`.
- T3: `lists no Reader lab or Measure highlighting row; Kit stays the one door under the sections`.

## 3. Mutants

Each new decision was broken by hand on a scratch clone under the session's temp root (never the work tree), the
`settings-debug` and `settings-frame` suites run against it, and the file restored with git there. The mutation runner
the skill ships drives Python modules only, so these were TypeScript mutants by hand. Measured: 3 mutants, 3 killed.

| Mutant | The decision it breaks | Killed by |
|---|---|---|
| M1 | Debug dropped from `SETTINGS_SECTIONS` | 25 cases, among them `debug is the last of the one section list`, `each moved card is drawn on exactly one page, Debug, once` and settings-frame's `Settings has exactly eight sections…` |
| M2 | a moved card mounted on both pages (Test box back on Automation beside Debug's) | `each moved card is drawn on exactly one page, Debug, once`; settings-frame's heading-levels case (`its fourteen cards`) and its scope census |
| M3 | Debug's status the skeleton while the view is pending, not none | `its status is none, never a skeleton, where every measured section waits on the view` |

## 4. The pins that changed, and why

Every one changed because the index, a section's card list or the palette's list changed, as the note's section 2 asks.

| File | Assertion | Why |
|---|---|---|
| `settings-frame.test.tsx` | `SIX` became `DRAWN` (seven sections without `overlord-v1`); index rows 6 → 7, links 9 → 8, diagnostic rows 3 → 1 (Kit); `SETTINGS_SECTIONS` 7 → 8 with `debug` last; Automation's heading levels for 14 cards, not 17; Security's loading skeletons 4 → 3; the card ORDER table loses the moved cards from Updates, Automation and Security and gains Debug's five; the Reader lab and Measure highlighting cases find them as doors on `/settings/debug`, after the page's last card, and a modified click stays on `/settings/debug` | Debug joins the list; the cards and doors moved |
| `settings-integrations.test.tsx` | `is the last section` → `is the last section before Debug` | Debug follows Integrations |
| `command-registry.test.ts` | `SETTINGS_SECTIONS` 7 → 8; `go-settings-debug` in the door table and read apart from the measured rank table; new pins: `debug` ranks `go-settings-debug` alone, right after `go-settings-overlord`; `go-measure-highlighting` now right after `go-settings-debug` | the palette's Go to list gains Debug, after the Overlord's |
| `command-layer.test.tsx` | the two diagnostics' doors are found on the Debug page; the Go to list counts 10 Settings options, not 9, and names Debug | the doors moved; one more section |
| `app.test.tsx` | `/settings/debug` joins the route probes | every route row needs a probe |
| `settings-screen.test.tsx` | the index's section order gains `debug`; the index's one diagnostic row is Kit (8 links, not 9); Automation's card list loses Shadow lanes, Work in transcript folders and Test box | as above |
| `settings-security.test.tsx` | Security's last cards are Box token and Approvals; armed, five cards, not six | Permission prompts moved |
| `settings-updates.test.tsx`, `box-settings-card.test.tsx` | Updates is Fleet version, Nodes, Update policy; Box settings is the fourth card on Debug, from the frame's one poll, and `UPDATES_CARDS` no longer names it | Box settings moved |
| `tap-targets.test.tsx` | 7 rendered index section rows, not 6 | Debug joins the index |
| browser: `settings-diagnostics` | split in two: the index (Kit after seven section rows, Debug last with no status line) and the Debug page (the two doors after its cards), each door measured as before | the doors moved |
| browser: `testbox-card`, `testbox-manage`, `testbox-builds`, `testbox-connect`, `shadow-lanes-card`, `transcript-work-card`, `confirm-focus` | they open `/settings/debug` for a moved card (`confirm-focus` keeps Automation for Worktrees left behind) | the cards moved |

`registry.ts`, `commands.ts` and `control-census.test.ts` needed no change (measured: green unchanged).

## 5. Peer packets

Four files the wave had to touch were held by other runs' live claims. Each got a packet first, a unified diff against
`main` 7b6874aa34 per file, and was edited only after its holder's yes to those exact hunks; the tree's files were then
compared byte for byte with the packet copies (measured: identical).

| Holder | Files | Packet | Answer |
|---|---|---|---|
| the Flows landing worker (Kit wave 7, run 4434) | `routes.ts`, `app.test.tsx` | mail 44987 | yes (44994): no line of theirs touched |
| the rebrand worker (Overlord wave 282, run 4395) | `SettingsFrame.tsx`, `settingsText.ts`, `settings-frame.test.tsx`, `settings-integrations.test.tsx`, `command-registry.test.ts` | mail 44988 | yes (44997), after a three-way merge onto its own branch, clean in all five; it warned that its title change on the `overlord` row of `SETTINGS_SECTIONS` sits on the line above Debug's, so the PR that lands second meets a conflict there, resolved by keeping both: `{ id: 'overlord', title: 'The Overlord' }`, then Debug's comment and row |
| wave 213's worker (run 4465) | `command-layer.test.tsx` | mail 44989 | yes (45007): its branch does not change the file |

`ShadowLanesSection.tsx` (held by the Kit live-arm wave) was not edited: only its mount moved.

## 6. Screenshots

Before (`main`) and after, from the browser suite's own fixture app (`browser/app.ts`, the production build), Refined
light, at 390 px (a phone) and 1280 px (a desk): the index, Automation, Updates, Security and Debug, twenty files in the
session's scratchpad under its temp root, `shots/<before|after>-<390|1280>-<index|automation|updates|security|debug>.png`.
Before, `/settings/debug` draws the index with "That section does not exist."

## 7. Evidence

All measured on this branch's tree, each file alone through the supported runner with the local flag:

- the pwa type check: clean;
- 40 pwa suites that read the settings index, `SETTINGS_SECTIONS`, a moved card or the settings commands, the changed and
  added ones among them, and 73 more pwa suites that walk the source tree: 113 runs, all green;
- 68 server guard suites, `single-definition/*`, `rings/*`, `growth-check` and `growth-caps`: all green;
- the browser files that open a settings page (24, run on the scratch clone that carries the whole change, as CI runs
  them only in the merge queue): the 8 changed files green (164 cases), the 16 unchanged ones green but for 2 cases of
  `refined-phone`'s phone panel (`the control is 42 tall`), which passed when that file ran alone, on the change and on
  `main`: a load flake of a fleet control, nothing in Settings.

No deviation number was needed.

## 8. Fix round 1 (review 4483 at 692e40b4e0)

The review found nothing lost or mounted twice, and three important findings. The coordinator widened the wave for F1 and
F2: the words and the one path, with no change to logic, routes, wire fields or migrations. Each file was claimed first; no
other run held one.

| Finding | What changed |
|---|---|
| F1 | `UNTRUSTED_BUILD_SETTINGS_PATH` (`shared/ledgers.ts`) is `/settings/debug`, and its comment says an item written before this wave still names `/settings/automation`. The server item's first step (`server/src/coord/untrustedBuildItem.ts`) now reads "… in the Test box's build list on the Debug page: …". Its pins follow: `server/test/untrustedBuildItemCases.ts` and `pwa/test/untrusted-build-item-link.test.ts`. A new case in `settings-debug.test.tsx`, `the untrusted-build item's path opens the page that mounts the Test box card`, renders the section the path routes to and finds the Test box card's heading there exactly once. It derives the page from the path, so moving the card again turns it red. The mutation-set row in `server/test/sim/approvalEnvelopeSets.ts` (UB-9) still matches the source's text, so it was left as it is. |
| F2 | Every operator-facing string that named Automation as the page of a moved card now names Debug: `shared/coordinatorAdvisor.ts` and `shared/plainAutoMemory.ts` (the Shadow lanes pointer under each row), `server/src/continuity/quiz.ts` (both forms of the weekly item's first step), `server/src/buildCaptureLane.ts` (the push when a capture is given up; its pin in `server/test/push-outbox-characterization.test.ts` follows), and the two remedies in `ccd/ccrc-doctor-checks` (the Test box remedy and the auto-memory remedy). A search of `shared`, `server`, `ccd`, `agent` and `pwa` found no other operator-facing string that pairs Automation, Updates or Security with Shadow lanes, Test box, Work in transcript folders, Box settings or Permission prompts. The rest of the search's hits are comments, test names and route census notes, which no operator reads, so they were left. **Outside the ruling's roots:** `deploy/ccrc.env.example` has a config comment that says "The Test box card (Settings, Automation)". An operator editing the example file reads it, and it is left to the coordinator's ruling. Shellcheck of the doctor file alone found the same findings, by code, before and after the edit (66, all pre-existing). |
| F3 | `settings-debug.test.tsx`'s title case no longer contains the literal title. It renders the index, reads the frame's own title from it, and expects `Debug · <that title>`. The frame keeps its title inline (`SettingsFrame.tsx`), with no constant to import, and adding one would edit the very line #3859 rewrites. Checked on the scratch clone by changing the frame's product word as the rebrand does: the case stays green. |
| A1 | The Reader lab and Measure highlighting doors now draw Debug's `folder-code` glyph. On the index they drew Automation's. This came with the approved icon and row component (mail 44995). |
| A2 | `DEBUG_DOORS` (`DebugSection.tsx`) derives each door's title and href from its `ROUTES` row, and its command id from that path's own row in `GO_TO`. Nothing is written again. A new case, `DEBUG_DOORS is the two routes' own rows and their own Go to commands, in the note's order`, pins it to both lists. |
| A3 | `box-settings-card.test.tsx`: the Debug case pins the page's exact list of five cards, and a new case pins Updates exactly (`Fleet version`, `Nodes`, `Update policy`, equal to `UPDATES_CARDS`' titles) after waiting for `Nodes`, which only the poll can draw. The no-node case now waits for the poll's own answer before asserting no Box settings card, where before it waited on the census heading, which is drawn at once. |
| A4 | `command-registry.test.ts` reads `go-settings-debug` apart from the "before" rank rows, as the file already does for the Overlord and Integrations commands. Its rank against the other settings commands on `go`, `settings`, `s` and `se` is unpinned. Its own `debug` row and its place in the empty-query list are pinned. |
| A5 | Three test changes section 4 did not name. In `box-settings-card.test.tsx`, "the rest of the page still renders" now finds the Permission prompts heading (the Channel group stayed on Updates), and the no-node case's wait changed (A3 above). In `settings-screen.test.tsx`, the modified-click case now clicks Kit, the index's one door left. The ordinary-click checks of Reader lab and Measure highlighting moved to the Debug page, in `settings-debug.test.tsx`, `command-layer.test.tsx` and `settings-frame.test.tsx`. |

The review's note on `sectionStatus` (a new `none` kind, and the "no view yet" skeleton moved from the index into the
decider) is disclosed in section 1, T1. It stays as it is, within the rings.

**Red first and mutants (measured, scratch clone).** F1: with the old path, 3 cases are red (`the path is Settings' Debug
section, a routed page`, `the item's step draws it as an in-console link`, `the untrusted-build item's path opens the page
that mounts the Test box card`), and all are green with the fix. One mutant per new decision, each killed:

| Mutant | The decision it breaks | Killed by |
|---|---|---|
| M4 | the Test box card dropped from Debug, with the path still there | `the untrusted-build item's path opens the page that mounts the Test box card`, plus the T2 order and exactly-once cases (3 red) |
| M5 | a door's command id written by a pattern, not read from `GO_TO` | `DEBUG_DOORS is the two routes' own rows …`, the T2 doors case and the door-click case (3 red) |
| M6 | Box settings drawn for an empty node list | `a fleet with no node has no Box settings card, as Updates has no Nodes card` (1 red) |

F3's check is the other way round: with the frame's title changed as the rebrand changes it, `settings-debug.test.tsx`
stays green (12 of 12).

**Evidence (measured, each file alone through the supported runner with the local flag, on this tree).**

- The pwa and server type checks: clean.
- 118 pwa files: the 40 that read settings and the 73 source-tree scanners from section 7, the changed files, and the
  readers of the changed shared words (`untrusted-build-item-link`, `settings-coordinator-advisor`,
  `settings-plain-auto-memory`, `ledger-links`, `item-view`, `waiting-screen`). All green.
- The server files: the 68 guards from section 7 (`single-definition/*`, `rings/*`, `growth-check`, `growth-caps`), the
  8 docs guards, the changed pins, the suites that run the changed strings (the untrusted-build item, the build capture
  lane, the replay quiz, the advisor and auto-memory rows, the doctor's test box and auto-memory checks, the item-text
  pins, the mutation-set floors), and every server test that reads `ccd/ccrc-doctor-checks` as text: 116 files, 115
  green. The one red was `sim/mutation-floors`, whose full run failed 5 sets (two in the overlaps lane, three in the
  Overlord acts store), none of them reading a file this round changed. They failed on vitest's 120 s timeout and a
  worker killed by SIGKILL, at a load average near 12. The sets that read this round's files (the untrusted-build item,
  the replay quiz, the plain auto-memory row: 9 cases) were re-run alone and passed. The CI fast run is the arbiter for
  the rest.
- Shellcheck of `ccd/ccrc-doctor-checks` alone: the same findings by code before and after.
