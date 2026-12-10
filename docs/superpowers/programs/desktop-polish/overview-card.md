# The session overview card, wave A: the card's sections (desktop polish wave 212, run 4440)

The task note for wave 212, written by its worker for the coordinator to fold into the ledger. It covers plan wave A
(tasks A1 to A4) of `docs/superpowers/plans/2026-11-30-session-overview-card.md`, built against the spec
`docs/superpowers/specs/2026-11-29-session-overview-card-design.md`, both read from the read-only copies the brief named
(they land with the programme's ledger pull request). Each claim says whether it was **measured** on this branch or
**inferred**.

Nothing is mounted in this wave: the session header, the session screen and the Inspector rail render as on `main`.

## 1. What each task did

| Task | Commit | What it did |
|---|---|---|
| A2 | `refactor(pwa): HeaderChips splits into HeaderStatus and SessionFactChips` | A move. `HeaderStatus` is the lamp and the status word; `SessionFactChips` is every fact chip after it (lane, restart, repo, archived, model, effort, branch, details) and takes `details: false` for a place that draws the details itself. `HeaderChips` is `HeaderStatus`, the `afterStatus` slot, then `SessionFactChips`, so the markup and its order are unchanged. Characterised by `header`, `refined-session`, `session-header-view` and `card-header-facts`, green with no test edited (measured: 4 files, 234 cases). |
| A1 | `feat(pwa): inspector sections show a count and fold past five rows` | `inspector/overviewWords.ts` (L1) holds `OVERVIEW_ROWS` and `shownRows`, the one reader of the limit, and the fold's words. `InspectorSection` takes an optional `count`, drawn inside the heading so a reader hears "Tasks 7"; `ShowMore` is the fold's door (`aria-expanded`, `aria-controls`). Tasks, Mail and Helpers take an optional `fold`. Tasks slices its ordered rows; Mail hands `MailStrip` the slice; Helpers counts running plus finished rows and slices the running ones only, because the panel already folds the finished ones. |
| A3 | `feat(pwa): Overview, Session and Programme sections, composed in the spec's order` | `OverviewDoorsSection` draws `overviewDoors(view.menu)`: the menu's own Docs, History and Browser tools entries, each a `commandDoor` of its id and disabled where the menu offers it disabled. Terminal is never among them. `SessionSection` draws `SessionFactChips` with details off, then `SessionDetails placement="card"`: every detail in full at any width, with no details door and no lifted glance. `ProgrammeSection` draws the header's coordination line with the view's Goals door last on it, or the door alone before the first frame. Whether either has anything to draw is decided in L1 (`sessionSectionShows`, `programmeSectionShows`) from the header's own readings (`detailsHaveFacts`, `hasCoordinationClause`). One header-chip reader, `headerChip`, is now exported from `sessionHeaderView.ts`; the header's private `chipOf` gave way to it. |
| A4 | the same commit as A3 | `OverviewSections` composes Overview doors, Session, Programme, PR, the landing slot, Tasks, Mail, Helpers, Routing and Lane, the list sections with their fold. There is no History section (ruling 5: History is a door of the Overview section). `InspectorSections` is unchanged, as the rail still draws it. |

A3 and A4 are one commit, not two: `overview-sections.test.tsx` holds both tasks' cases and imports both, so a commit of
A3 alone would not compile. That is a departure from the plan's commit list only, not from its content.

## 2. The opt-in fold (the coordinator's ruling of 2026-11-30, mail 44687)

The plan puts the count and the fold inside `TasksBody`, `MailBody` and `HelpersBody`, which also draw Refined's Inspector
rail at 1600 px and wider. Built as written, the rail would have changed in this wave (a count beside each heading, a
fold past five rows), against the brief's rule that the Inspector renders as on `main`. Asked before building (mail
44683), the coordinator ruled the fold opt-in:

- `InspectorSection`'s `count` is optional; absent, the heading is the name alone, as on `main`.
- Tasks, Mail and Helpers take an optional `fold` that only `OverviewSections` passes. `InspectorSections` passes nothing,
  so the rail draws every row with no count, and its pin "the tasks section is always expanded" stands unchanged.
- A case each way: the card's section shows the count and folds past `OVERVIEW_ROWS`, and the rail's section at the same
  rows shows no count and no fold. The second case holds "the rail as on `main`" until wave F retires the rail.

## 3. Red first, and the mutants

The tests were written beside the code, not committed before it, so "red first" is shown by mutants: each new decision
was broken on a scratch clone under the session's temp root (never the work tree), and the named suites were run against
it. The runner replaces one exact string, runs the suites, and restores the file.

Measured: the baseline green first (5 files, 189 cases: `overview-words`, `inspector`, `overview-sections`,
`header-details-facts`, `card-header-facts`), then 22 mutants, 22 killed. The runner refuses to run mutants over a red
baseline. A first round ran over a red baseline (a wrong expectation in the new Programme case: the line says
"coordinated from" when no coordinator id is known) and is not counted.

| Mutant | The decision it breaks | Killed by |
|---|---|---|
| M1 | `shownRows` never folds | inspector: "Tasks with more rows than OVERVIEW_ROWS draws OVERVIEW_ROWS, then show N more…" |
| M2 | `shownRows` ignores `expanded` | the same case |
| M3 | the count not drawn in the heading | inspector: "a section carries its count in the heading a reader hears" |
| M4 | the Tasks count reaches the rail | inspector: "the rail's section at the same rows shows no count and no fold" |
| M5 | the Tasks fold reaches the rail | the same case |
| M6 | Mail not sliced | inspector: "Mail is sliced the same way…" |
| M7 | Helpers counts its running rows only | inspector: "Helpers counts every row and slices its running rows only" |
| M8 | Helpers not sliced | the same case |
| M9 | `ShowMore` not wired to its list (`aria-controls`) | inspector: the Tasks fold case |
| M10 | Terminal among the Overview doors | overview-sections: "draws the menu's doors… Terminal never" |
| M11 | the doors in the menu's order, not the card's | the same case |
| M12 | a door the menu offers disabled drawn enabled | overview-sections: "draws Docs only when the menu offers it…" |
| M13 | the card's details folded behind a door on a phone | overview-sections: "…every detail in full at a phone's width" |
| M14 | the Session section draws the header's details as well | the same case |
| M15 | the Session section drawn over nothing | overview-sections: "draws for each of its chips alone, and nothing over a view with none of them" |
| M16 | the Session section ignores a details row alone | the same case |
| M17 | the Programme section ignores the Goals door | overview-sections: "before the first frame the Goals door stands alone" |
| M18 | the Programme section drawn for a session in no programme | overview-sections: "draws nothing for a session in no programme…" |
| M19 | the Programme section drops the Goals door | overview-sections: "draws the coordination line and the Goals door from the view" |
| M20 | the landing slot before PR | overview-sections: "every section present draws in the spec's order…" |
| M21 | the card's Tasks without its fold | the same case |
| M22 | `SessionFactChips` drops the header's details by default | card-header-facts: the rendered header holds the card's facts |

The red-first names, by case: `overview-words.test.ts` (shownRows at and around `OVERVIEW_ROWS`; overviewDoors);
`inspector.test.tsx`'s block "the overview card's sections: a count and a fold past OVERVIEW_ROWS (A1)";
`overview-sections.test.tsx`'s blocks for the Overview, Session and Programme sections, "the card holds every header fact
but the name and the status" (both skins, 390 and 1440 px, seven row kinds) and "OverviewSections composes the card in
the spec's order (A4)".

## 4. Evidence

Every run went through the supported runner with the local flag, in the fleet test slice. Measured:

| What | Where | Result |
|---|---|---|
| A2's characterisation (`header`, `refined-session`, `session-header-view`, `card-header-facts`) | the move commit, no test edited | 4 files, 234 cases green |
| Every pwa suite this wave adds or changes, and every pwa suite that reads the inspector sections, `HeaderChips`, `SessionDetails`, `sessionHeaderView` or the session header (found as text across `pwa/test`) | `52eeecb146`, the last code commit | 38 files, 1515 cases green, no type errors |
| The first run of the wave's own suites | `0cccf2fdc5` | 1 red of 411: the new Programme case expected the programme's title where the line says its slug (a wrong expectation, fixed in the test) |
| The pwa tree scanners (25 suites: the control, markup, literal, role, focus-ring, hover, tap-target, CSS and boundary censuses among them) | `0cccf2fdc5` | 24 green; `control-census` asked for two rows, added (below) and green |
| The pwa type check (`tsc --noEmit`) | `0cccf2fdc5`; the source is unchanged since | clean |
| The browser files that read the session header (`session-header`, `role-fact`, `goals-door-height`), on this box's Chromium | the branch (`0cccf2fdc5`) and `main` (`1d089beb23`), each in a scratch clone | 3 files, 172 cases green on both |
| The server's ring guards (`server/test/rings`, which scan `pwa/src`) | after the `landingSlot` rename | 12 files, 135 cases green |
| Contrast | no new colour pairing: no stylesheet changed | not run |
| Single-definition, growth and the docs guards | the head with this note | see the wave-done mail |

The browser files run for real only in the merge queue, which is their arbiter. The control census's two rows went into
a file another session held (claim 8336); its holder said yes to the exact hunk first (mail 44750).

## 5. The before and after screenshots

Taken from the browser tests' own fixture app (`browser/app.ts`, served from a production build) by a scratch browser
file that is not committed: a workspace session with a PR, a hold and seven tasks, at 1440 and 1920 px, in both skins and
both palettes, once at `main` (`1d089beb23`) and once at this branch's head (`0cccf2fdc5`), each in its own scratch clone.
Saved under the session's temp root:

- before: `<temp root>/shots/png-before/session-<skin>-<palette>-<width>.png`
- after: `<temp root>/shots/png-after/session-<skin>-<palette>-<width>.png`
- `main` shot a second time, for the noise floor: `<temp root>/shots/png-before2/`

Measured: the branch differs from `main` by 0 to 69 pixels a frame. `main` differs from itself by 0 to 94 pixels a frame
(the task strip's animated glyph, the left panel's grouping select, its session row). Every 40 px cell in which the branch
differs from both `main` shots is a cell `main` differs from itself in some frame of the set, except one: 7 pixels at the
transcript's right edge beside the code block, in Refined's dark palette at 1440, a place no file of this wave draws.
Nothing differs in the header or, at 1920, in Refined's Inspector rail, which draws all seven tasks with no count and no
fold.

## 6. For the ledger

- The plan's A4 line "with none present only Overview doors, Session and History draw" reads "Overview doors and Session"
  under ruling 5; the case asserts that.
- `OverviewDoorsSection` uses `commandDoor`, not the Inspector's `useSessionDoor`, as the plan says: the card mounts
  inside `SessionScreen` (wave B), where the command target is always published.
- `OverviewSections`' landing slot is the prop `landingSlot`, not the plan's `landing`. Measured on the pull request's
  first fast run: `server/test/rings/pwa-one-owner.test.ts` counts every identifier named `landing` in `pwa/src` as a
  reader of the row's landing fact, whose one reader is `landingOf`, and the slot reads none. Wave E fills the slot under
  the new name. The first push's local evidence had not run `server/test/rings`; the fix round ran it whole.
- No deviation was found that needs a number.

---

# The session overview card, wave B: the card placed at a desk (desktop polish wave 213, run 4465)

The task note for wave 213, written by its worker for the coordinator to fold into the ledger. It covers plan wave B
(tasks B0 to B5) of the same plan and spec, read from the read-only copies the brief named, with the coordinator's rulings
of 2026-11-30 (ruling 1: every 1280 / 1279 reads 1040 / 1039) and two rulings asked for in this wave (section 3). Each claim
says whether it was **measured** on this branch or **inferred**. Line numbers are not used; trust the code.

What changes for a person: at a desk the session's overview card is placed in the session pane, in both skins; Refined's
Inspector rail is no longer placed; the task, mail and helpers strips leave the chat at every desk width. The phone is as
on `main` (wave C), and so is the header, less one door added (the Overview button) and nothing removed (wave D).

## 1. What each task did

| Task | Commit | What it did |
|---|---|---|
| B0 | `fix(pwa): wave A's carried review findings…` | F1 (the coordinator's ruling): the Mail section hands `MailStrip` every delivery and folds nothing; the strip is its own fold, so its count, newest headline and parked, blocked and held marks cover them all, and the heading's count is the strip's. F3: `SESSION_CHIP_KINDS` is derived from a complete `Record` over `SessionChipKind` (the header's chip kinds less `status`, `coordination`, `pr` and `details`), so a kind the header gains is a compile error until it is placed; the test's samples are typed over the same type. F4: `helpersView(input, drawn)` takes the rows the card draws, so the "not known" notes count the drawn rows alone while the counts stay whole. F5: a case renders the rail itself and holds its Helpers section to no count and no fold. F6: one literal case pins `OVERVIEW_ROWS` at 5. |
| B1 | `test(pwa): characterise useMeasuredColumn…`, `refactor(pwa): useMeasured owns the element observer`, `feat(pwa): overviewPlacement decides…` | A move, characterised first: `use-measured.test.tsx` was green against the hook in `runColumn.ts` before the observer moved to `lib/useMeasured.ts`, and green after with no edit. `inspector/overviewPlacement.ts` (L1): `OVERVIEW_COLUMN_MIN = 1040`, `OVERVIEW_FLOAT_WIDTH = 320`, `overviewPlacement(desk, paneWidth)` (sheet below the desk; at a desk a column from 1040, else float, an unmeasured pane included), `overviewOpensOn`, `overviewHoldsStrips`. The CSS census case is in `skin-axis-census.test.ts`, committed with `overview.css` in B3's commit, where the file is born. |
| B2 | `feat(pwa): toggle-overview replaces toggle-inspector` | The command context's `inspector` field is `overview` (`OverviewCommandTarget { placement, open, toggle }`); the slot moved from `inspectorShown.ts` to `inspector/overviewTarget.ts` with `OVERVIEW_ID`; `toggle-overview` ("Show or hide the overview", `i`) replaces `toggle-inspector`; `OverviewToggle` replaces `InspectorToggle` in Refined's chrome and, after `HeaderDoors`, in the shared header. The rail publishes nothing, so `InspectorToggle.tsx` and the frame's `flipInspector` went with the command (wave F's list had them). |
| B3 + B4 | `feat(pwa): the overview card opens as a column beside the chat, and floats below 1040` | One commit: the column, its fold and the float are one component (`OverviewCard`). `SessionScreen` wraps `.chat` in `.session-pane` (`data-overview` = the decider's answer), measures the pane with `useMeasured`, and renders `<OverviewCard key={id} …/>` beside the chat; the chat keeps its node. The column is open on arrival, 320 wide, full height beside the chat; the button or `i` folds it to a rail holding an unfold door, for the visit; nothing is stored. The float is closed on arrival; opened, 320 wide under the header (`--session-head-h`, measured on the pane) and above the composer; it closes on the button, `i`, Escape (a window listener in the capture phase, prevented, so `useEscapeInterrupt` never reads it; focus to the Overview button) and a pointer down in the chat (capture, never prevented or stopped; the Overview button excepted). Hover opens nothing. The strips follow `overviewHoldsStrips`. Refined's set places no inspector (`Inspector: null`), so no skin draws the frame's aside. The card is a `<section aria-label="Overview">` inside `main`. |
| ruling B | `feat(pwa): until wave D the card's Session section leaves the details to the header` | Section 3. |
| B5 | `test(pwa): overview card placement in a browser`, `test(pwa): three more browser pins read the overview card`, `test(pwa): Instrument's header at 900 is held to 201 px until wave D` | A new browser file (section 5); the browser files that read the rail or the strips at a desk read the card. |
| fixes | `fix(pwa): the pane defines --session-head-h…`, `fix(pwa): the Overview button shows its glyph alone below 1280…` | Section 4's first full run, and section 3's header growth. |

Decisions of mine, each with its case: Escape from a text field closes the float but is not prevented, so the field keeps
its own Escape and focus stays there ("Escape from the composer closes the float…"); a screen re-pointed at another
session opens the card afresh because the card is keyed by the id itself (the App also keys the screen); the Overview
button shows its glyph alone below 1280, as the Goals door does. As first pushed, a placement change (column to float)
took the new placement's opening rule and a return restored the choice made there; fix round 1's ruling 1 replaced that
(section 7).

## 2. Red first, and the mutants

Red first, measured: B0's cases against the code before their fix: F1 "Mail hands MailStrip every delivery and folds
nothing…" (`expected '5' to be '8'`), F4 "Helpers' "not known" notes count only the rows drawn while folded…" (`… to
contain 'tokens not known for 5 workflows'`), F3 by the type check (`TS2724: no exported member 'SessionChipKind'`). The
decider's suite against no module (fails to resolve). B2 to B4's tests at the head over the source as it stood before B2
(`9ca5a43752`, B2 to B4's added files removed), in a scratch clone, one run of 9 files: 11 cases red, all of them:
`command-registry` (2), `control-census` (2), `helpers-section` (1, "at a desk, in either skin, the column draws no Helpers
strip…"), `inspector` (5: the rail cases and "at a desk the task and mail strips are not in the column…") and `target-slot`
(1); and three files red at load (`overview-card`, `skin-axis-census`, `skin-switch`). `skin-switch`'s case "a folded column
stays folded across a switch…" was measured red in a run of its own (`open to begin with: expected null to be 'true'`), so
it is not among the 11. The B2 to B4 cases were written after their code was drafted and before it was run, so
each "never" was also measured by a mutant. Ruling B's case was red first ("the details are drawn once": 2 found).

Mutants: each one exact text swap in a scratch clone under the session's temp root, the named suites run through the
supported runner, the file restored. 25 mutants, 25 killed.

| Mutant | The decision it breaks | Killed by |
|---|---|---|
| F1-mail-slice | the strip handed a slice | inspector: "Mail hands MailStrip every delivery…" |
| F4-notes-whole | the notes count every row | inspector: "Helpers' "not known" notes count only the rows drawn…" |
| F5-rail-helpers-fold | `<HelpersSection fold />` in the rail | inspector: "the rail's own Helpers section has no count and no fold" |
| F6-rows-6 | `OVERVIEW_ROWS = 6` | overview-words: "folds past five rows: OVERVIEW_ROWS is 5" |
| F3-new-chip-kind | a header chip kind the card forgets | the type check (`overviewWords.ts` and the test's samples: TS2741) |
| P-threshold-gt | a column from 1041 | overview-card: the column cases, both skins |
| P-unmeasured-column | an unmeasured pane taken for a column | overview-placement: "a desk pane not yet measured floats…" |
| P-window-not-pane | the window's width, not the pane's | overview-card: the column cases and "the folded rail's door…" |
| P-column-closed-on-arrival | the column closed on arrival | overview-placement and overview-card |
| S-strips-stay-in-chat | the strips never leave the chat | inspector (strips at a desk) and overview-card (strips once) |
| K-card-not-keyed-by-session | the fold kept across sessions | overview-card: "a screen re-pointed at another session…" |
| E-escape-not-prevented | the turn stopped by the card's Escape | overview-card: "Escape closes an open float and does not interrupt…" |
| E-escape-bubble-phase | the listener in the bubble phase | the same case, and "with the float closed, Escape still interrupts" |
| E-escape-focus-not-returned | focus left on the body | the same case |
| E-text-field-escape-taken | the composer's Escape prevented | overview-card: "Escape from the composer closes the float…" |
| C-press-swallowed | the press prevented and stopped | overview-card: "a press in the chat closes the float and still does what it does…" |
| C-press-ignored | no close on a press in the chat | the same case |
| C-press-on-own-door-closes | the Overview button's press closes it first | overview-card: "a press on the Overview button itself is the toggle…" |
| H-hover-opens | hover opens the card | overview-card: "hover opens nothing" |
| D-command-offered-everywhere | `toggle-overview` offered with no card | overview-card: the command cases, both skins, and the shortcuts sheet |
| L-card-an-aside | the card an `<aside>` in `main` | overview-card: the column cases |
| W-css-width-300 | a width in `overview.css` that is not the decider's | skin-axis-census: "every pixel width…" |
| R-rail-placed-again | Refined's set placing an inspector | inspector: the rail cases |
| B-details-in-card-again | ruling B's prop ignored | overview-card (1 case), session-panel-words (12), delegation-rows (16) |
| G-overview-word-below-1280 | the button's word shown below 1280 | session-header: Instrument at 900 (2) |

## 3. The coordinator's rulings asked for in this wave

- **Ruling B (mail 45001): the details once.** At a column desk the card's Session section drew `SessionDetails` while
  the header still drew every fact, so the worktrees section and its controls were on the page twice (measured: the two
  browser files `session-panel-words` and `delegation-rows`, run together, 28 red; per file, 12 and 16, from the
  B-details mutant's runs of each file alone, the one per-file measurement; the split this line first gave, 8 and 20, was
  mine, not measured). Until wave D the card passes `details={false}` to
  `SessionSection`, which then draws the fact chips only (`sessionSectionShows(view, withDetails)`). The two browser files
  read "once" as they did.
- **Ruling A (mail 45073): Instrument's header at 900.** The Overview button is a new door in the shared header. With its
  word from 900 Instrument's header at a 900 window measured 241.6 px; glyph-only below 1280 it measures 200.8 px, over the
  accepted 188. `HEAD_900_PX` is 201, with the reason beside it. Related, under my own brief and confirmed by the same mail:
  `goals-door-height`'s "equal where the line has slack" pin leaves Instrument at a 1200 window (the button took that slack);
  its "at most the door's own row" bound still holds at 1200 and at every desk width.

## 4. Evidence

Every run went through the supported runner with the local flag, foreground, one at a time. Measured:

| What | Where | Result |
|---|---|---|
| The first whole pwa suite after the implementation: vitest's whole pwa run, in one (722 files) | `14666d9395` | **red**: 2 of 24,203 cases (24,199 green, 2 skipped), `css-vars` ("leaves nothing unresolved"; "and reds on the exact defect…"): `--session-head-h` read in `overview.css` with no stylesheet defining it. Fixed: the pane defines its default |
| The whole pwa suite again, in two halves cut from my own list of 717 files | `548027a46a` | 24,190 cases: 24,188 green, 2 skipped. A second measurement over a smaller file set, not the first run re-counted: my list left out the four suites under `src/fleet/` (and one more file the first run counted, not identified), so the two totals are 13 cases apart |
| Every pwa suite this wave adds or changes, and every one that reads the inspector, the rail, `data-inspector`, the strips, the command registry or the session screen (91 files, found as text across `pwa/test`) | `14666d9395` | 3,632 green, no type errors |
| The pwa suites that read `chat.css` or the keycap words (36 files, contrast and the control census among them) | `8dc7a83dc0` | 1,929 green |
| The pwa tree scanners and censuses (32 files: control, literal, role, shape, skin-axis, css-vars, w7 single readers, docs scans…), contrast and review contrast | `14666d9395` (inside the whole run above) | green but `css-vars` (above) |
| The pwa type check | `7b11b97dac` | clean |
| The server's ring guards (`server/test/rings`), growth, anchors, citations, D-TBD, ownership, single-definition, deviation refs | `548027a46a` | 74 files, 2,051 green, 3 skipped |
| The wave's browser files, on this box's Chromium: `overview-card` (new), `helpers-rail`, `chat-width`, `session-panel-words`, `delegation-rows` | `14666d9395` | 175 green |
| More browser files that read the chat, the strips or the header: `goals-door-height`, `instrument-desk`, `lanes-row`, `session-header` | after their edits (`7b11b97dac`) | 29, 33, the ring cases and 76 green |
| Other browser files that read the chat or the strips (`console-spacing`, `archive-claims-sheet`, `chat-foot`, `compaction-fold`, `ask-inline`, `frame-cost`, `one-waiting-page`, `refusal-copy`, `session-timers`, `chat-history`, `role-fact`, `tool-activity`, `instrument-group-seen`, `mail-rows`, `tool-well-colour`, `tool-group-fit`, `sheet-stack-hide`) | `14666d9395` | green |
| The merge of `main` at `8e426171ab` (Flows #3904: the probe exited 1 on `command-registry.test.ts`'s rank rows, resolved by keeping both): the pwa type check, `command-layer`, and 28 pwa test files: the 14 under `pwa/test` that the two merged `main` commits changed, and the wave's own and nearby files (`command-registry`, `control-census`, `contrast`, `overview-card`, `skin-switch`, `inspector` among them) | the merge commit | clean; 29 files, 949 green |
| The docs guards over this note (`ledger-guard`, `ci-ledger-guard`, anchors, citations, D-TBD, deviation refs, `docs-scans`) | this note | ledger-guard passed by the trailer, layout ok; 6 files, 280 green |

The browser files run for real only in the merge queue, which is their arbiter; the files not named above were not run
locally. The hunks in files other sessions held went in only after their holders' yes to the exact hunks: `commands.ts`
and `command-registry.test.ts` (mails 44953 and 44969), `contrast.test.ts` (44979), `instrument-desk.browser.test.ts`
(45055).

## 5. The before and after screenshots, and the browser proof

`browser/overview-card.browser.test.ts` places the card at 900, 1280, 1440 and 1920 px windows in both skins, dark
(Phosphor) and light, and asserts the decider's answer for the pane each gives: a column at a pane of 1040 and wider (1440
and 1920 in both skins), a float below (900 and 1280). It carries the retired `inspector-hide` browser file's guards in the
card's terms. With `CCRC_SHOTS=<dir>` it saves one picture per view.

The before and after pictures come from the browser tests' own fixture app (a working session with a PR, seven tasks and
one mail) by a scratch browser file that is not committed, at 1280, 1440 and 1920 px in both skins and both palettes, once
over `main` (`fd0d3866de`) and once at `14666d9395`, each in a scratch clone. Saved under the session's temp root:

- before: `<temp root>/shots/before/session-<skin>-<palette>-<width>.png`
- after: `<temp root>/shots/after/session-<skin>-<palette>-<width>.png`, and at 1280, the float opened:
  `…-1280-overview-open.png`

Read by eye: at 1440 and 1920 the card is a column beside the chat in both skins and the strips are gone from the chat; at
1280 the float is closed on arrival and, opened, stands under the header and stops above the composer.

## 6. For the ledger, and for wave D

- **Wave D's first steps** (the coordinator's word): remove `SessionSection`'s `details` prop and the card's
  `details={false}` (`OverviewSections.tsx`); re-pin Instrument's header height at 900 (`HEAD_900_PX`, 201 until then);
  retire `browser/goals-door-height.browser.test.ts` (Instrument 1200 is out of its `EQUAL_WIDTHS` until then). And, by fix
  round 1's ruling 2: the header's copies of the Goals door, the coordination line and the model and effort doors leave
  the header, which until then draws them beside the card (the card's Programme section, its Session chips and Routing).
- Done in this wave from wave F's list, because their only caller went in B2: `InspectorToggle.tsx` and the frame's
  `flipInspector`. `inspector-hide.test.tsx` keeps only the stored choice's case (wave F retires the choice and the file);
  `browser/inspector-hide.browser.test.ts` is deleted with its timing row in `slowFirst.ts`, its guards carried by
  `overview-card.browser.test.ts`. `InspectorRail.tsx` stands, unplaced, until F.
- `helpers-section.test.tsx` reads the strip's wide form at 899 (`WIDE_STRIP`), where it read 1280: the strip is drawn
  only below the desk now.
- The plan's B3 "Refined's frame has an empty `<aside>`" reads "no aside": with `Inspector: null` the frame draws none,
  as in Instrument; the case asserts no rail and `data-inspector="none"`.
- The plan's B4 Escape cases are in `overview-card.test.tsx`, not `session-screen-refusals.test.tsx` (unchanged).
- A slip, no harm: one edit to my own new test file (`use-measured.test.tsx`) went through a shell `sed -i`, not the file
  tools; every other tree edit went through the file tools.
- No deviation was found that needs a number.

## 7. Fix round 1 (review 4487 at `c345f099e1`, the coordinator's rulings)

The review's one must-fix (F1), three guards that were right in the code and missing in the suites (F2 to F4), the
coordinator's two rulings on its questions, three minor cases (F6 to F8) and three word fixes (F5, F9, F10). Measured unless
said otherwise.

- **F1, the sign-in resume banner on a phone.** The two phone rules in `fleet/fleet.css` that hold the banner and the chat
  in one viewport-tall column selected `.chat` as a child of `.shell-detail`; the pane wrapper made it a grandchild, so on a
  phone with the banner showing the composer ended below the viewport. The rules now go through the pane: the detail pane is
  the column when it holds the banner and a `.session-pane` holding the chat, the pane is the column's item and a column
  itself, and the chat fills it. `fleet.css` was held by the rebrand session (claim 8389); its yes to the exact hunk is mail
  45162. `browser/auth-resume.browser.test.ts`: **8 of 16 red** at `c345f099e1` (every 360 and 390 px case, both skins and
  palettes: "the composer stays inside the viewport"), **16 of 16 green** with the hunk. That file pinned only the chat's
  rule of the three: the column rule and the pane rule each survived their removal, and the column rule did at `main` too
  (`8e426171ab`: with it unmatched, 16 of 16 green). So the file gains one assertion (claim 8404): on a phone the composer
  stands at the viewport's foot (measured 0 px from it with the hunk), the chat taking what the banner leaves. With it, the
  removal or mismatch of each of the hunk's rules is red (8, 8, 8 and 4 cases), and the file is 16 of 16 green.
  - **The search the coordinator asked for**, over every stylesheet in `pwa/src` and `ui/src`, for a rule that selects
    `.chat`, a strip or the composer by its parent (a `>`, `+` or `~` before it, or `:has(> …)` round it): the two
    `fleet.css` rules above, now through the pane, and nothing else outside the chat. Inside the chat, which the pane does
    not change: `.chat[data-ask-inline] > .chat-body` (twice in `session/chat.css`), and `.mail-strip-row + .mail-strip-row`
    (`ui/src/components/mail-strip.css`), between a strip's own rows. Rules that select the chat as a descendant
    (`shell.css`'s `.shell-detail .chat`, the skins' frames) still match through the pane.
- **F2, focus when the card folds or closes with focus inside it.** "folding with focus inside the card puts focus on the
  Overview button, by i, the button and the rail door" (and focus outside the card moves nowhere), and "closing a float with
  focus inside it puts focus on the Overview button". The review's mutant (the focus line in `toggle` deleted) is red in both.
- **F3, a press in the chat is never stopped.** The press case now listens on the pressed control itself and asserts its
  own pointerdown handler ran. The review's stop-only mutant is red.
- **F4, the float's two Escape guards.** "Escape with a dialog open over the float is the dialog's: the float stays open"
  (the More menu's dialog over an open float) and "an already-prevented Escape leaves the float open". Each guard's
  removal is red in its case.
- **Ruling 1, the live crossing** (the coordinator's ruling on the review's question 1). Entering the float, by a session's
  arrival or by the pane crossing 1040 live, starts closed; the column's fold lasts the visit across crossings. As first
  pushed, a return restored the choice made in that placement (an opened float came back open). `OverviewCard` now keeps
  one answer per placement: the column's for the whole visit, the float's set again to its opening rule each time the pane
  enters the float. Red first: "a folded column comes back folded after the pane narrows to a float, the float is opened,
  and the pane widens" (`the column comes back folded: expected 'true' to be 'false'`) and "an opened float comes back
  closed after the pane widens to a column and narrows again" (the float still drawn) were red against the code as pushed,
  green after. `overview-card.test.tsx`'s header and `OverviewCard.tsx`'s say so.
- **Ruling 2, controls in both the header and the card until wave D.** The Goals door, the coordination line and the
  model and effort doors are accepted in both until wave D; added to section 6's list for wave D.
- **F6, a float taller than the room above the composer.** A third fixture session in the browser file (thirty tasks,
  twelve mail rows, every fold opened) at a 1280 window, both skins: the card's content is asserted taller than the room
  between the header and the composer (so the case is not vacuous), and the float stops above the composer. With the
  float's `max-height` removed, 8 cases of the file are red.
- **F7, the reader after the card is shown again.** "folding the column at the newest turn keeps the reader at the newest
  turn" now shows the card again and asserts the chat narrowed back, the reader is still at the newest turn and the newest
  turn is on screen: the retired rail file's last assertion, carried.
- **F8, the visit-only fold and the census.** "a column folded on A, then B opened, then A opened again: A opens open"; a
  fold kept per session id in memory is red in it (and in the column cases). `skin-axis-census.test.ts` now admits only
  what `overview.css` writes, the card's width (`OVERVIEW_FLOAT_WIDTH`) and no pixel threshold, and reads every inline-axis
  pixel size: `width`, `inline-size`, their `min-`/`max-` forms, `flex-basis`, `flex`, `grid-template-columns`,
  `grid-auto-columns`, inside `calc()` and `minmax()` too. A second case feeds its reader each form a stray width could
  take. A `width: 1040px`, a `300px` grid column, a `calc(100% - 300px)` width and a `@media (min-width: 1040px)` are each
  red.
- **F5, the counts.** Section 2's red-first count and its list now reconcile (11 cases in one run; `skin-switch`'s case in
  a run of its own). Section 4's two whole-suite rows say which measurement each is: the first a whole vitest run of 722
  files, the second two halves over my own list of 717, which left out the four suites under `src/fleet/`; they are 13
  cases apart. Section 3's per-file counts for ruling B are the measured ones (12 and 16; 28 together).
- **F9, the merged `main`.** It is `8e426171ab`, the merge's second parent. The merge commit's message (`67b81003ba`)
  names `5cb276566c`, which is the tree id the probe printed, not a commit; the message stays as pushed. Section 4's merge
  row says what was run: 28 pwa test files, the 14 under `pwa/test` the two merged `main` commits changed among them.
- **F10, four stale comments.** `OverviewToggle.tsx` (its word from 1280, not 900), `use-measured.test.tsx` (the move
  commit left it untouched; it imports `useMeasuredColumn` from `runColumn.ts`), `overview-card.test.tsx` (no longer "as
  `inspector-hide.test.tsx` loads them"), and `useMeasured.ts` (one observer for a layout decided from an element's width;
  the session screen's two height observers publish CSS variables and decide nothing).

Mutants for this round, each one exact text swap in the scratch clone, the named file run alone through the supported
runner: 16, 16 killed. The three F1 rows that read "the column", "the pane" and "the pane in the `:has`" survived until
`auth-resume` gained its composer-foot assertion, and were re-run after it.

| Mutant | What it breaks | Killed by |
|---|---|---|
| FR1-F2-toggle-focus-removed | focus left on the body when the card folds with focus inside | overview-card: the two focus cases |
| FR1-F3-press-stopped | the press stopped after the close | overview-card: "a press in the chat closes the float and still does what it does…" |
| FR1-F4-dialog-guard-removed | the float takes a dialog's Escape | overview-card: "Escape with a dialog open over the float…" |
| FR1-F4-prevented-guard-removed | the float takes a prevented Escape | overview-card: "an already-prevented Escape leaves the float open" |
| FR1-R1-float-reenters-open | the float re-entered open | overview-card: "an opened float comes back closed…" |
| FR1-R1-column-fold-reset-on-crossing | the column's fold lost on a crossing | overview-card: "a folded column comes back folded…" |
| FR1-F8-fold-per-session-id | the fold kept per session id | overview-card: the A, B, A case, the re-pointed screen and a column case |
| FR1-F8-css-width-1040 | a stray 1040 px width | skin-axis-census |
| FR1-F8-grid-column-300 | a 300 px grid column | skin-axis-census |
| FR1-F8-calc-300 | a `calc()` width of 300 px | skin-axis-census |
| FR1-F8-threshold-1040 | a `@media` width threshold | skin-axis-census |
| FR1-F6-float-cap-removed | the float's height cap gone | overview-card browser: 8 cases |
| FR1-F1-chat-rule-unmatched | the chat's banner rule not through the pane | auth-resume browser: 4 cases |
| FR1-F1-column-rule-unmatched | the banner column rule matching nothing | auth-resume browser: 8 cases (the composer-foot assertion) |
| FR1-F1-pane-not-in-banner-column | the column's `:has` reading `> .chat` again | auth-resume browser: 8 cases (the same) |
| FR1-F1-pane-rule-removed | the pane not a column round the chat | auth-resume browser: 8 cases (the same) |

Evidence for this round, at the fix round's code, each run alone through the supported runner with the local flag:

| What | Result |
|---|---|
| The pwa suites this round changes and their neighbours, every suite that reads `fleet.css`, and the pwa tree scanners and censuses (contrast, review contrast and `css-vars` among them) | 70 files, 3,103 green |
| The pwa type check | clean |
| Browser files, each alone, on this box's Chromium: `auth-resume`, `overview-card`, `instrument-fab`, `instrument-desk`, `chat-width`, `helpers-rail`, `session-panel-words`, `delegation-rows`, `lanes-row`, `session-header`, `goals-door-height` | 16, 24, 6, 33, 46, 5, 26, 76, 89, 76 and 29 green (`auth-resume` 16 again after its assertion) |
| The server's single-definition and ring guards, growth, anchors, citations, D-TBD, ownership, deviation refs and the ledger guard's suite | 75 files, 2,083 green, 3 skipped |
| The docs guards over this note at the round's head: `ledger-guard` (by the head commit's trailer) and the pwa `docs-scans` | ledger-guard passed, layout ok; `docs-scans` 199 green |

# The session overview card, wave C: the phone (desktop polish wave 215, run 4513)

Built on `main` at `77e8f9e8a0` (wave B, #3935). Plan wave C (C1, C2) and wave B's carry (C0, review 4502 F-A), with the
coordinator's rulings on the three questions C2 left open.

What changes for a person: on a phone, a handle stands above the composer. A tap on it, or a pull up, opens the overview
card as a sheet; a tap on the sheet's own handle, a pull down, a tap on the scrim or Escape closes it, and the focus goes
back to the handle. A desk is as after wave B.

## 1. What each task did

- **C0, the tall-card float case.** `browser/overview-card.browser.test.ts`'s "a float taller than the room above the
  composer…" clicked the Tasks section's "show N more" again (it keeps its class when open) and never opened the Mail strip.
  It now opens each closed fold once, by its own door while it is closed (`.insp-more` and the Mail strip's head), and says
  so truly: it asserts no fold is left closed and all thirty tasks and twelve mail rows are drawn. The file's header and the
  fixture's comment say the same.
- **C1, the handle and the pull decider.** `overviewPlacement.ts` (L1) gains `PULL_OPEN_PX = 32`, `pullOpens(startY,
  nowY)` (an upward pull of 32 px or more; never downward) and `overviewDoor(placement)` (`header` at a desk, `handle` on a
  phone: the card's one door at each placement). `OverviewHandle.tsx` (new, L4) is a full-width button at the tap floor, a
  door to `toggle-overview` (`commandDoor`), so a tap, a pull and `i` run one command: a pull past the threshold, with the
  pointer captured on the press, runs the door once and swallows the click that ends it. It is named Overview, says its
  state (`aria-expanded`, a title), names the card (`aria-controls`) and announces `i` while closed. The session screen
  mounts it as the strips container's last keyed row, right above the composer, only where `overviewDoor` answers
  `handle`, so the composer keeps its node as it comes and goes. The header's Overview button mounts only where the door is
  the header's.
- **The short phone (the coordinator's ruling).** The plan put the handle between the strips
  and the composer. Running the phone browser files found that at 360 x 520 with the Session details open, Instrument's
  header is 427 px tall, so a 44 px row beside the strips pushed the composer to 471-545 px, 25 px below the viewport (at
  `main` it stands at 446-520), and the handle lay under the clipped Helpers head, intercepting the HF2 case's click.
  Ruled (a): the handle is the strips' last row, so the rule that already yields height on a short phone (`chat.css`: the
  strips shrink and scroll) covers it. The composer stays in the viewport and the handle keeps its 44 px, reached by
  scrolling the strip area on such a screen; on an ordinary phone it shows without scrolling, right above the composer.
  **Wave D, which slims the header, is where the handle stops needing the strip area's scroll.**
- **C2, the sheet.** At `sheet` the card publishes its target (so `i` opens it) and renders `@ccrc/ui`'s modal `Sheet`,
  titled Overview: its first row is the same handle, expanded, in the Sheet's eyebrow slot (ruling Q1: the modal covers the
  foot handle, so the sheet carries its own, and a tap on it closes), then a `<section id="overview" aria-label="Overview">`
  with the column's sections in the column's order less Tasks, Mail and Helpers (ruling Q3: `OverviewSections` gains a
  `strips` prop, fed by `overviewHoldsStrips`, so the three stay in the chat's strips and are mounted once). The sheet is
  closed on arrival and on every entry, as the float. Before an open the foot handle takes the focus, so the Sheet (the one
  focus owner) reads it as the opener and gives the focus back there on every close, however the sheet was opened. `i`
  under the open sheet does nothing (ruling Q2: the shortcut layer holds every key under an open dialog, D-5457); Escape,
  the scrim, a pull down (vaul's drag) and the sheet's handle close it. `overview.css` styles the handle: a grip and the
  word when closed, a chevron when open, `touch-action: none` so a pull is the handle's and never a page scroll, its ink
  (`--ink-secondary`) beside its own ground (`--bg-page`, and `--bg-sheet` in the sheet).
- **Guards and censuses touched:** `control-census.test.ts` registers the handle (TOKEN: `.overview-handle` declares the
  floor); `contrast.test.ts`'s comment on `overview.css` now says it declares one ink. `tasks.test.tsx` (held by the rebrand
  run; the holder's yes to the exact hunk came first) names the task strip's head by its text, because a phone's
  session screen now holds a second collapsed button, the handle.
- **refined-phone's browser file** gains a case at 360, 390 and 438 under the touch screen over the 34 px home indicator:
  the handle is at least 44 x 44, the composer stays in the viewport, the header draws no Overview button, nothing scrolls
  sideways. **session-panel-words' HF2 case** (360 x 520, both skins, the Session details open) gains the short phone's
  assertions: the composer wholly in the viewport, the handle 44 px tall and reachable once the strip area is scrolled.

## 2. Red first, and the mutants

Each case below was measured red before its code, by name, except where said.

| Case (file) | Red before the code |
|---|---|
| "…a float taller than the room above the composer stops above it and scrolls itself" (overview-card browser, Refined and Instrument) | `{ closed: 2, tasks: 5, mail: 0 }` against `{ closed: 0, tasks: 30, mail: 12 }` |
| "the handle is the phone's door…", "opens from 32 px up, never at 31 or downward", "pins the pull at 32 px" (overview-placement) | 3 red: the functions and the constant did not exist |
| The five handle cases (overview-handle): "a phone places the handle above the composer…", "the composer keeps its node…", "a tap on the handle opens the sheet", "a pull up of 32 px opens the sheet…", "a pull down from the closed handle opens nothing…" | 5 red: no handle |
| The seven sheet cases (overview-card, "the sheet (C2)", two of them per skin) and the three phone cases the wave changes on purpose ("toggle-overview is offered only while a card is placed…" in both skins, "the shortcuts sheet lists the overview's i…") | 10 red |
| "an open sheet comes back closed after the window widens to a desk and narrows again" (overview-handle) | written after the code; mutant M10 stands in |
| The four phone browser cases (overview-phone, new) and refined-phone's six handle cases | written with the code; mutants M13 and M14 stand in |
| session-panel-words HF2, Instrument at 360 x 520 (before the ruling's fix, at `12029a1d20`) | red: the Helpers head's click intercepted by the handle; the composer measured at 471-545 in a 520 px viewport |

Mutants, one at a time on a scratch clone under the session's temp root (real installs there), each restored by git after:

| Mutant | What it breaks | Killed by |
|---|---|---|
| C0-float-cap-removed | the float's height cap gone (`overview.css` `max-height`) | overview-card browser: 8 red, both tall cases among them ("never over the composer") |
| M1-threshold | `pullOpens` at more than 32 | overview-placement "opens from 32 px up…", overview-handle "a pull up of 32 px…" |
| M2-down-opens | a pull either way opens | the same two and "a pull down from the closed handle opens nothing…" |
| M3-door-header | `overviewDoor` answers header on a phone | 16 cases: 1 in overview-placement, 6 in overview-handle and 9 in overview-card (the first round's note said 12; review 4523 F5 counted them) |
| M4-header-on-phone | the header button's door check removed | "a phone places the handle…" and both skins' "toggle-overview is offered only…" |
| M5-no-capture | no pointer capture on the press | "a pull up of 32 px opens the sheet, with the pointer captured…" |
| M6-pull-click-toggles | the click ending a pull toggles again | the same case ("still open after the pull ends") |
| M7-sheet-draws-strips | the sheet draws Tasks, Mail and Helpers | both skins' "a tap on the handle opens the sheet…" and "with the sheet open, each of tasks and mail is mounted once…", by their Tasks and Mail parts only: no fixture drew a helper, so Helpers alone was unpinned until fix round 1 (R1, B1 below) |
| M8-no-focus-first | the handle does not take the focus before an open | the sheet's handle, Escape, scrim and `i` cases (4) |
| M9-no-sheet-handle | the sheet without its own handle | "the sheet's own handle, first in the sheet, closes it…" |
| M10-sheet-not-reset | the sheet re-entered open | "an open sheet comes back closed…" |
| M11-handle-below-composer | the handle after the composer | "a phone places the handle above the composer…" |
| M15-handle-beside-strips | the handle back between the strips and the composer (the plan's first place) | session-panel-words browser HF2, both skins (Instrument: the Helpers head's click intercepted; Refined: the handle not found in the strip area) |
| M12-composer-remounts | the composer keyed by the door | "the composer keeps its node and its text…" |
| M13-no-tap-floor | the handle's `min-height` removed | overview-phone browser 4 and refined-phone browser 6 ("the handle is 390 x 26") |
| M14-touch-action | `touch-action: none` removed | overview-phone browser 4 (a real finger's pull up no longer opens the sheet) |

## 3. Evidence

Each run alone, one at a time, through the supported runner with the local flag, foreground; the code at `503c8597e6` (the
short-phone fix) unless said, and the last two hunks (the held files' yes) measured after them. The pushed head adds only
the session-timers hunk and this note.

| What | Result |
|---|---|
| The wave's own pwa suites: `overview-placement`, `overview-handle` (new), `overview-card`, `overview-sections`, `control-census`, `contrast`, `tasks` | green: 9, 6, 35, 37, 13, 382 and 20 |
| Every pwa suite that reads the session screen, the composer, the strips, the card or `Sheet`, found as text across `pwa/test` (179 paths, 174 test files), in six batches, after the move | 174 files, 6,820 green |
| The pwa tree scanners and censuses (`docs-scans`, `fixture-census`, `go-fleet-census`, `literal-census`, `markup-census`, `mockup-census`, `mockup-prescan`, `model-name-census`, `reader-lab-scans`, `role-census`, `session-store-pairing`, `settings-retry-census`, `shape-census`, `w7-single-readers`, `w7-storage-keys`, `target-slot`, `shell-css`, `skin-axis-census`, `css-vars`, `review-contrast`) with the wave's own files | 27 files, 1,334 green |
| The door suites (`add-workspace-door`, `answer-questions-door`, `auth-door`, `inspector-session-doors`, `item-parity`, `resume-door`) | 6 files, 78 green |
| The pwa type check | clean |
| Contrast over the handle and the sheet in every theme (`design/contrast-check.mjs`, the auditor `contrast.test.ts` runs): `.overview-handle` (`--ink-secondary` on `--bg-page`) and `.overview-sheet .overview-handle` (on `--bg-sheet`) in all twelve themes | all pass, lowest 6.14 (Catppuccin Latte); the gate's 13,032 pairs pass |
| The server's single-definition and ring guards, growth (check and caps), anchors, citations, D-TBD, deviation refs, ownership and the ledger guard's suite | 75 files, 2,083 green, 3 skipped |
| Browser files, each alone, on this box's existing Chromium (nothing installed), after the move: `overview-phone` (new), `refined-phone`, `session-panel-words`, `session-timers` (with its hunk), `auth-resume`, `phone-bar`, `paste-chips`, `long-paste-attach`, `session-header`, `overview-card`, `chat-width`, `helpers-rail`, `instrument-desk`, `lanes-row`, `goals-door-height`, `delegation-rows`, `ask-inline` | 4, 61, 26, 17, 16, 58, 33, 40, 76, 24, 46, 5, 33, 89, 29, 76 green and 500 green with 12 skipped |
| The docs guards over this note, at the head that carries it: `ledger-guard` (by the head commit's trailer), `docs-scans`, and the server's D-TBD, deviation refs, anchors, citations and ledger guard suites | ledger-guard passed by the trailer, layout ok; `docs-scans` 199 green; 5 files, 81 green |

The browser files run for real only in the merge queue, which is their arbiter. The hunks in files the rebrand run holds
went in only after the holder's yes to the exact hunks: `tasks.test.tsx` and `session-timers.browser.test.ts`.

## 4. The before and after screenshots

From the browser tests' own fixture app (`browser/overview-phone.browser.test.ts`, a working session with two tasks and one
mail, `CCRC_SHOTS` set), at 390 x 844 under a touch screen, both skins, Phosphor and light. Before: `main`'s `pwa/src`
(`77e8f9e8a0`) with this file's first picture, in the scratch clone (there is no handle and no sheet before, so the file's
later steps fail there by design). After: the branch. Under the session's temp root, not committed:

- before: `<temp root>/shots-before/phone-<skin>-<palette>-390.png` (4)
- after: `<temp root>/shots-after/phone-<skin>-<palette>-390.png`, the handle closed, and `…-390-open.png`, the sheet
  open (8)

Read by eye (Refined Phosphor and Instrument light, closed and open): the handle is a grip and the word Overview, the
strips' last row, right above the composer; the sheet rises over a dimmed chat with its grabber, the handle's chevron, the title, then the
Overview doors, Session, Routing and Lane; the task and mail strips stay in the chat.

## 5. For the ledger

- **The plan's C1 interface** reads `OverviewHandle(props: { open; onOpen; label })`. As built it takes no props: it is a
  door to `toggle-overview` and reads `open` from the card's published target, as the header's `OverviewToggle` does, so
  the open state has one owner (the card) and a tap, a pull and `i` run one command. Its name is the fixed "Overview".
- **The coordinator's rulings on C2**: Q1 (a), the sheet's own handle closes it; Q2 (b), the shortcut hold
  stands, so `i` opens the sheet and does nothing under it; Q3 (b), the sheet omits Tasks, Mail and Helpers. Built as
  ruled, each with its case and its mutant above.
- **The coordinator's ruling on a short phone**: the handle is the strips' last row, not the plan's keyed
  child between the strips and the composer. Wave D, which slims the header, is where it stops needing the strip area's
  scroll on a very short phone.
- **The header's Overview button is off on a phone**, from `overviewDoor` (L1); the target is published at `sheet`, so
  `toggle-overview` is offered there and the shortcuts sheet lists `i` on a phone.
- The Overview doors section's heading also reads "Overview", under the sheet's title of the same word; the plan names
  both, so both stay.
- No deviation was found that needs a number.

## 6. Fix round 1 (review 4523, at `d91ca31e37`)

The review found nothing at a desk changed and no design defect, and two must-fix items; the coordinator ruled on those
and on six of its follow-ups. Main had moved (#3946, the ui package's new name beside the old one); the merge probe was
clean, so nothing was absorbed.

- **M2, a pull swallowed the next press.** A finger's pull past the slop brings no click, so the mark the pull set to
  swallow its own release's click stayed set, and the next Enter or Space on the foot handle, where every close puts the
  focus, was eaten (the review measured it in a real Chromium). Now the mark is cleared when the release's task ends: the
  click a mouse release brings, which comes in that same task, is still swallowed, and nothing later is.
- **M1, the Helpers half of Q3 had no case.** No fixture drew a helper, so the sheet could draw Helpers without a red.
  The sheet cases in `overview-card.test.tsx` and the phone browser file now seed one running helper: the column draws
  `helpers`, the sheet does not, and the page holds it once, in the chat's strips.
- **F1, a pull is one pointer's.** The pull is the primary pointer's, pressed with the main button, and its moves and end
  are read by its `pointerId`; a cancel ends it. A second finger, a right press and a cancel each have a case.
- **F3, a desk crossing keeps the focus.** Widening out of the sheet takes the foot handle, and an open sheet, away in one
  commit, so a focus in either fell to the body. The card now moves it to the Overview button (or the shown landmark where
  none is placed) once the crossing's task ends, and only if it is on the body then; the header's button mounts only after
  the card's new target is published, which is why the move waits.
- **F2 and F6, the handle's name for the card and its key.** `aria-controls` keeps naming the card while the sheet is
  closed and the card is not in the document: tolerated beside `aria-expanded="false"`, as the header's button does for
  the closed float, so one rule serves both doors (a case pins both). `aria-keyshortcuts="i"` is on the closed handle
  only, absent on the open sheet's handle and on the foot handle under it (a case).
- **F4, F5.** The handle's CSS comment now says it is the strips' last child; the M3 row says 16 cases.
- **F8, Instrument at 360 and 438.** The phone browser file measures Instrument at 360 and 438 x 844 too, both palettes:
  the handle stands above the composer, a tap opens the sheet and its handle closes it with the focus back at the foot.
  With the 390 cases, both skins are now measured at all three widths (Refined's in `refined-phone`).
- **F7 needs nothing** (the squash merge). **The note** names no claim or mail ids; "the holder's yes" stands for them.

Red first: against the first round's code, with this round's cases, four jsdom cases red by name ("after a finger's pull
opens the sheet and Escape closes it, the next activation…", "a pull is the primary pointer's…", both "widening to a desk
with the sheet open / closed…"), and the phone browser file's four 390 cases red at the first Enter after a pull
(`waitForSelector` timed out, the press swallowed). The M1 cases and the `i` and name case pass on that code, which was
right; their mutants stand in.

| Mutant | What it breaks | Killed by |
|---|---|---|
| R1-helpers-in-sheet (the review's Helpers-only mutant) | the sheet draws Helpers | overview-card: both skins' "a tap on the handle opens the sheet…" and "…each of tasks, mail and helpers is mounted once, in the chat" (3) |
| B1-helpers-in-sheet | the same, in a real browser | overview-phone browser: the four 390 cases ("tasks, mail and helpers stay out of the sheet") |
| R2-pull-mark-kept | the mark not cleared at the release's task end (the first round's clearing) | overview-handle "after a finger's pull…" |
| B2-pull-mark-kept | the same, in a real browser | overview-phone browser: the four 390 cases (the first Enter opens nothing) |
| R3-no-cancel (the review's mutant A) | no `pointercancel` handler | overview-handle "a pull is the primary pointer's…" |
| R4-no-primary | a second finger starts a pull | the same case |
| R5-move-any-pointer | any pointer's move counts | the same case (strengthened in this round so a second finger passes the first finger's threshold too) |
| R6-end-any-pointer | any pointer's release ends the pull | the same case |
| R7-any-button | a right press starts a pull | the same case |
| R8-no-crossing-focus | no focus move on the crossing | both "widening to a desk…" cases |
| R9-i-on-open | `i` announced on the open sheet's handle | "the closed handle announces i…" |
| R10-no-i | `i` never announced | the same case |
| R11-controls-open-only | the card named only while open (the other answer to F2) | "a phone places the handle…" and "the closed handle announces i…" |

Evidence for this round, at the round's code, each run alone through the supported runner with the local flag:

| What | Result |
|---|---|
| The wave's own pwa suites: `overview-placement`, `overview-handle`, `overview-card`, `overview-sections`, `control-census`, `tasks`, `contrast` | green: 9, 11, 35, 37, 13, 20 and 382 |
| Every pwa suite that reads the session screen, the composer, the strips, the card or `Sheet` (the first round's list), in six batches | 174 files, 6,820 green |
| The pwa tree scanners and censuses (the first round's list, with `tap-targets`, `focus-ring` and `hover-states`) | 24 files, 1,006 green |
| The pwa type check | clean |
| Contrast in every theme (`design/contrast-check.mjs`) | all 13,032 pairs pass; the handle's lowest 6.14 (Catppuccin Latte) |
| Browser files, each alone, on this box's existing Chromium: `overview-phone`, `refined-phone`, `session-panel-words`, `session-timers`, `overview-card`, `phone-bar`, `helpers-rail`, `instrument-desk`, `session-header`, `chat-width`, `auth-resume` | 8, 61, 26, 17, 24, 58, 5, 33, 76, 46 and 16 green |
| The server's single-definition and ring guards, growth (check and caps), anchors, citations, D-TBD, deviation refs, ownership and the ledger guard's suite, over the tree with this note | 75 files, 2,083 green, 3 skipped |
| The docs guards at the head that carries this note: `ledger-guard` (by the head commit's trailer) and the pwa `docs-scans` | in the wave-done |

Screenshots after this round (the fixture now draws one running helper), under the session's temp root, not committed:
`<temp root>/shots-after-r1/phone-<skin>-<palette>-390.png` and `…-390-open.png` (8). Read by eye (Instrument light
closed, Refined Phosphor open): the Helpers strip ("Helpers · 1 running") stands in the chat between the mail and the plan,
the handle below them; the open sheet shows the grabber, the chevron, the title, then Overview doors, Session, Routing and
Lane, and no Tasks, Mail or Helpers.

# The session overview card, wave E: the landing line moves into the card (desktop polish wave 216, run 4524)

Built on `main` at `422d683989` (wave 214, #3931). Plan wave E (E1, E2, E3), the operator's word of 2026-11-29 ("landing
line could move over there too") and the coordinator's ruling 4: the project's landing line moves from the project card
in the left panel into the session overview card's Landing section, between Pull requests and Tasks, and the project
card keeps a one-line marker that opens the same view.

**E2 is deferred to a later wave** (the coordinator's word of 2026-12-01, mail 45561). E2 fills the card's `landingSlot`
in `OverviewCard.tsx`, which wave C's #3949 holds and which is in its own fix round; rather than hold this wave, it ships
E1, the poll's move to the chrome, D-9224's fix and E3, and E2 is briefed as a wave of its own once #3949 has merged.
Until then the line is reachable on every project from the card's marker and its sheet, ruling 4's view; nothing yet
reads `mine` outside its tests, and the Landing section, `LandingSection.tsx`, is not built.

## 1. What each task did

- **E1, this session's PR in the line.** `landingRowOfPr(card, pr)` (L1, `fleet/landingLineView.ts`) answers the row of a
  PR as the card draws it, or `null` for no PR or one the line does not hold; `landingSummaryFor(card, mine)` reads that
  row's PR and role first (`SUMMARY_MINE`, "This session's #104: in line."), then the card's summary unchanged.
  `LandingLine` takes `mine?: number | null`: the row carries `data-mine` and a "this session" tag (`TAG_MINE`), and the
  rolled-up summary is `landingSummaryFor`'s. No `mine`, a `null` one, or a PR not in the line draws as before.
- **The one poll moves to the chrome** (the coordinator's Q2 ruling, before E2, a move commit of its own). The single
  `useLandingLines` call moves from `FleetCards` into `FleetChromeProvider`, over the projects the cards are drawn for
  (`groupFleet`, which `fleetTree` maps), as `chrome.landingLines`; `FleetCards` reads it. Characterised: at the move
  commit, every pwa suite that names `FleetChromeProvider`, `renderFleet`, `FleetCards`, `useLandingLines` or
  `LandingLine` (41 files, 1,014 cases, 2 skipped) passed with no test edited. Not quite a move in behaviour (review
  4533 F4, corrected in fix round 1): the poll now runs wherever the chrome provider does, so also where no card is
  drawn (section 6).
- **E3, the project card lets the line go** (ruling 4 and the Q1 ruling, A). `landingMarkerOf(state)` (L1) is the one
  reader of "this card has a line": `null` with nothing to say, else "N in the landing line" (`MARKER_COUNT`), or
  "Landing line paused" (`MARKER_PAUSED`) for an operator pause on an empty line. `LandingMarker` (L4, new) draws it as one
  quiet button where the line was, between the card's head and its body and outside the fold; the button opens the same
  `LandingLine` in a `Sheet` titled "Landing line of <project>", fed by the chrome's poll state and reload, with the marker
  as the sheet's opener. The sheet outlives an emptied line (it says "Nothing is in the landing line now.", and since fix
  round 1 that sentence is the line's focus fallback, inside the open sheet) and, closed then, gives the focus to the
  card's section, since the marker has gone with the line.
  The no-sessions split reads the marker, so a project with an entry and no sessions stays out of the closed group, and
  the card's part of the view-hold key shrinks to the marker's presence (`m`). The fold-state key stays in `foldState.ts`;
  `LandingLine` reads it wherever it is drawn, and `FleetCards` no longer does.
- **D-9224, a sheet opened over an open sheet takes the focus** (the coordinator's ruling A; section 6). Found by E3's
  sheet: Withdraw in the marker's sheet stacks the withdraw sheet over it.

## 2. The coordinator's rulings asked for in this wave

- **Q1, what the marker opens: A**, a sheet holding the same `LandingLine`, one target, never "the overview of some
  session".
- **Q2, one poll per project: yes**, lift the one `useLandingLines` call into `FleetChromeProvider`; `FleetCards` and the
  Landing section read `chrome.landingLines`; the move is its own characterised commit.
- **D-9224: A**, fix it at its one owner, the Sheet's focus hook, in a commit of its own before E3's, red first.

## 3. Red first, and the mutants

Each case below was run and seen failing before the code it guards existed, through the supported runner with the local
flag:

- E1, `landing-line-view.test.ts` ("this session's PR in the line (wave 216)"): "landingRowOfPr: the session's PR found
  is its row, as the card draws it", "landingRowOfPr: a PR not in the line, and no PR, are null", "the summary reads the
  session's PR and its role first, then the line's summary unchanged", "no PR, or one not in the line, leaves the
  summary exactly as today; an empty paused line still has none".
- E1, `landing-line.test.tsx` ("the open session's PR (wave 216)"): "open: only the session's row carries data-mine, and
  it alone is tagged as this session", "rolled up: the summary reads the session's PR and its role first". Its third
  case ("no mine, a null mine, and a PR not in the line each draw as today") passed before and after, as a
  characterisation should.
- E3, `landing-line-view.test.ts` ("the project card's marker (wave 216)"): "no state and none draw no marker", "a line
  says how many entries are in it, whatever its status or rows' roles", "an operator pause on an empty line says the
  line is paused", "a stale line keeps the marker of the line it last read", "the hold part is the marker's presence:
  empty without one, one letter with one, whatever the line holds".
- E3, `landing-line-hold.test.tsx` ("the project card draws its line's marker, never the line (wave 216)"): "no card in
  the list draws a landing line region; each card with a line draws its one marker, with the count", "the marker opens
  the same view in a sheet: the line, its pause control and its Withdraw doors; closing gives focus back", "the
  fold-state key is read in the sheet: a line opened there is open the next time the sheet opens", "the sheet stays
  open when a re-read empties the line, and says so".
- E3, `project-card.test.tsx` ("the landing line's marker on the card (wave 216)"): "a line state draws the marker, not
  the line, between the card's head and its body", "a collapsed card still draws it", "the marker opens the line in a
  sheet named for the project".
- D-9224, `sheet-stacked-focus.test.tsx` (new): "drawn inside it: the new sheet takes the focus", "drawn beside it: the
  new sheet takes the focus", "the new sheet's own first focus (initialFocus) is honoured over an open sheet". The two
  give-back cases passed before and after.
- The landing browser file's two "focus moved into the sheet" checks failed in all 20 runs of its first family before
  D-9224's fix.

Twelve mutants, each one edit on a scratch clone under the session's temp root at `b0273ebc2c` (E3 before the reorder
below, the same code), each against the suites named, each killed by a named case: `landingRowOfPr` never finds;
`landingSummaryFor` without the lead; the marker's two words swapped; the split ignoring the marker
(`fleet-empty-projects`: the entry-keeps-it-listed case and the withdraw case); the hold part always empty; no
`data-mine`; no "this session" tag; the summary drawn without `mine`; the marker gone while its sheet is open over an
emptied line; no focus fallback after an emptied close (`fleet-empty-projects`' withdraw case); the card drawing the line
again beside its marker; the marker opening no sheet. A first round ran on a clone whose `node_modules` were links into
the workspace, where `fleet-empty-projects` cannot load (Vite refuses a file outside the clone), so its two mutants read
"killed" with no case named; the clone was given its own install and every mutant run again.

## 4. Evidence

At the pushed code, each run through the supported runner with the local flag, in the foreground:

| What | Result |
|---|---|
| The whole pwa suite, its first full run after the code was complete | 734 files, 24,478 green, 2 skipped |
| Each changed or added pwa suite alone: `landing-line-view`, `landing-line`, `landing-line-hold`, `project-card`, `fleet-empty-projects`, `sheet-stacked-focus`; and alone the ones beside them: `landing-line-rolled-up`, `use-landing-lines`, `rollup`, `sheet-focus`, `contrast`, `review-contrast` | 50, 32, 5, 117, 41, 5; 26, 11, 47, 17, 382, 7 green |
| Every pwa suite that opens a `Sheet` (179 files found as text), on D-9224's fix | every case green (the whole-suite run above includes them) |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| The ui stories build (`build-storybook`) | built |
| `storybook-a11y` (axe over the stories in both skins) | **unmeasured** here: it needs a Playwright browser install, which this wave does not run against the shared browser cache; CI's advisory job is its measure |
| Browser files, each alone, on this box's Chromium: `landing-line` | 104 green (its two "focus moved into the sheet" checks fail in all 20 runs of the first family without D-9224's fix) |
| Browser files that open sheets, each alone: `sheet-stack-hide`, `confirm-focus`, `limit-wait-row`, `add-project-sheet`, `delegation-adopt-card`, `models-sheet`, `model-sheet-labels`, `waiting-close-run`, `waiting-doors`, `waiting-controls`, `ask-surface`, `testbox-manage`, `shadow-lanes-card`, `linear-workspaces`, `delegation-rows`, `auth-resume` | 10, 16, 78, 7, 36, 8, 16, 18, 28, 134, 42, 60, 16, 16, 76, 16 green |
| Browser files that read the project card, each alone: `fleet-empty-projects`, `fleet-reconnecting`, `refined-phone`, `row-fit` | 10, 8, 55, 133 green |
| The server's ring guards (`pwa-one-owner` among them), single-definition, growth, anchors, citations, D-TBD, ownership, deviation refs and the ledger guard's suite | 75 files, 2,083 green, 3 skipped, against a fresh `origin/main` (`7ce61d5395`); the deviation floor case was red once, with D-9224 defined only here, and is green with its dated plan |
| The merge probe against `main` at `7ce61d5395` (#3946) | exit 0: no absorb |

The browser files run for real only in the merge queue, which is their arbiter. The two new files, `LandingMarker.tsx`
and `sheet-stacked-focus.test.tsx`, import the design system by its former name, `@ccrc/ui`: this branch is on `main`
from before #3946's rename, where the new name does not resolve, and the former one still links to the same folder.

## 5. The before and after screenshots

Taken from the browser tests' own fixture app (`browser/app.ts`, served from a production build) by a scratch browser
file that is not committed: `project-a` with three entries (one next to land, one in line, one sent back) and
`project-b` with none, at 390 and 1440 px, both skins, the light palette, once at `main` (`422d683989`) and once at this
branch's code (E3). Saved under the session's temp root:

- before, the project card with its rolled-up line: `<temp root>/e216/shots/landing-before-card-<skin>-<width>.png`
- after, the project card with its marker: `<temp root>/e216/shots/landing-after-card-<skin>-<width>.png`
- after, the marker's sheet open over the fleet: `<temp root>/e216/shots/landing-after-sheet-<skin>-<width>.png`

The card loses the line's title, status and summary (three lines) for one line, "3 in the landing line", which opens
the same line, its title, status and summary, in the sheet. The overview card's Landing section is E2's, pictured with
it.

## 6. For the ledger

- The plan's E2 line "It reads `useLandingLines({ projects: [project] })`" reads "it reads `chrome.landingLines`" under
  the Q2 ruling: a second call would be a second poll of the project at a desk, where the left panel and the session are
  mounted together.
- The plan's E3 files name `landing-line-rolled-up.test.tsx`; it is unchanged, because it draws `LandingLine` beside a
  stand-in card, and `LandingLine` is unchanged in E3.
- `fleet-empty-projects`' withdraw case asserts that the focus is inside the stacked withdraw sheet, after a timer
  settle, and is red without D-9224's fix. The push before fix round 1 had dropped that assertion on the claim that
  jsdom moves no focus into a sheet stacked over another even with the fix; that claim was false (review 4533 F2): the
  case now lets a timer pass before it reads the focus, following `sheet-stacked-focus`'s settle.
- The poll's reach (review 4533 F4): since the lift, the landing poll runs wherever `FleetChromeProvider` does, every
  route but the Docs tab, so also where no project card is drawn: Instrument's Status view, the Waiting item route at a
  desk, and the first run. Nothing draws the line there until E2 draws it in the overview card; the coordinator accepted
  that reach, with no route gate.
- The project card keeps its section ref: it is where the focus goes when the marker's sheet closes over an emptied line
  (the line's own fallback while the sheet is open is the sheet's empty-line sentence, fix round 1).
- The commits were reordered once, before any push, so D-9224's fix comes before E3's commit as the ruling asks: the
  final tree is the same.

### The deviation this wave found

D-9224 is defined in its own dated plan, `docs/superpowers/plans/2026-12-01-sheet-stacked-focus.md` (the coordinator's
ruling B, call 2541), because the deviation floor guard counts definitions under `docs/superpowers/plans/` only; this
note cites it and does not define it.

What it is: a `Sheet` opened while another `Sheet` is open never took the focus. `useSheetFocus`
  (`ui/src/primitives/sheet.tsx`) moved the focus from the new panel's callback ref, during the commit, before the new
  dialog's focus scope was on Radix's stack; the open sheet's trap was still live, saw the focus leave its container and
  pulled it back to the control that opened the new sheet, which the new sheet then hid from assistive tech. Measured in
  jsdom with two bare `Sheet`s, the second drawn inside the first and beside it (`pwa/test/sheet-stacked-focus.test.tsx`,
  red before the fix), and in real Chrome by the landing browser file's first family (all 20 runs, both skins and
  palettes, every width: the focus stayed on the row's Withdraw behind the withdraw sheet). The fix keeps a single
  sheet's path exactly as it was and, when another dialog is open under the new panel (`overAnOpenLayer`), moves the
  focus at the panel's open autofocus event instead, which Radix fires once the new scope is on its stack; the event's
  own focus stays prevented. Session actions then Swap had the same shape.

## 7. Fix round 1 (review 4533 at `1c673b6ec0`, the coordinator's rulings, call 2549)

Main had moved to `ab17b98e50`; the merge probe against it exits 0, so nothing was absorbed and the two new files keep the
former package name (F10 does not apply).

- **F1, the line's focus fallback stays inside the marker's sheet.** The line inside the sheet fell back to the marker,
  behind the sheet's scrim, when it emptied while the sheet was open (Done after the last entry is withdrawn, or Resume
  emptying a paused line). Its fallback is now the sheet's own empty-line sentence (`MARKER_EMPTY`, focusable from
  script), which is drawn exactly when the line has gone. Red first on `1c673b6ec0`: `fleet-empty-projects`' withdraw
  case (its new check that the focus is inside the line's sheet after Done, at line 495), and two new checks of the
  landing browser file, after Done ("only entry withdrawn") and after Resume ("Resume on a line with no entries"), 40 of
  40 runs red. The reviewer's mutant (the card handed as the line's fallback) is killed by the withdraw case.
- **F2, the stacked withdraw sheet's focus in jsdom.** The withdraw case again asserts that the focus is inside the
  withdraw sheet, after a 20 ms timer settle as `sheet-stacked-focus` does; red without D-9224's fix (base `sheet.tsx`
  in a scratch clone, line 487), green with it. Section 6's line and the case's comment are corrected; the claim of the
  push before it (jsdom moves no such focus) was false.
- **F3, one read per project per poll** (`pwa/test/landing-one-poll.test.tsx`, new): the real chrome provider and the
  real `FleetCards` with a session open, the real hook and poll primitive, `api.landingLine` as the reader; one read for
  each project the cards name on mount and on each of two poll ticks, and no other project read. The reviewer's mutant,
  a second `useLandingLines` call in `FleetCards`, reds it. E2's own mutant (a second call in its Landing section) is
  that wave's.
- **F4**: "a move, no behaviour change" was not quite so; the poll's reach is now stated in `FleetChrome.tsx` and in
  section 6.
- **F5**: the comments that spoke of the overview card's Landing section as present now say it is pending (E2):
  `LandingMarker`, `FleetChrome`, `foldState`, `FleetCards`, `ProjectCard`, `landingWords`, `LandingLine` and the
  browser file's header.
- **F6**: a comment on `LandingMarker`'s last words says why the view-hold key reads no marker while the strip stays
  drawn under an open sheet over an emptied line.
- **F7**: "Landing line of <project>" is written once, `LINE_LABEL` (`landingWords.ts`); the line's region label, the
  sheet's title and the marker's name derive from it.
- **F8**: the Instrument Status-and-back branch checks again that the line left rolled up (project-b) stays rolled up.
- **F9**: `overAnOpenLayer` is kept and pinned: two new `sheet-stacked-focus` cases ("the opener under it is not
  focused again while the new sheet opens", nested and beside) red when it is forced to answer false, because the
  panel's ref then moves the focus out of the open sheet's live trap, which hands it back to the opener (its focus
  handlers run again) before the autofocus event moves it on.

Evidence for this round, at the round's code, each through the supported runner with the local flag, in the foreground:

| What | Result |
|---|---|
| The whole pwa suite (it includes the tree scanners and every suite reading the line, the card, `FleetCards`, `FleetChromeProvider` or `Sheet`) | 735 files, 24,481 green, 2 skipped |
| Alone: `fleet-empty-projects`, `landing-one-poll`, `sheet-stacked-focus`, `landing-line`, `landing-line-hold`, `project-card`, `landing-words`, `landing-line-rolled-up`, `use-landing-lines`, `sheet-focus`, `fleet-screen`, `render-fanout` | 41, 1, 7, 32, 5, 117, 45, 26, 11, 17, 121, 7 green |
| The pwa and ui type checks | clean, clean |
| Browser files, each alone: `landing-line`, `sheet-stack-hide`, `limit-wait-row` | 104, 10, 78 green |
| The server's ring guards, single-definition, growth, anchors, citations, D-TBD, ownership, deviation refs (against a fresh `origin/main`, `ab17b98e50`) and the ledger guard's suite | 75 files, 2,083 green, 3 skipped |
| The docs guards over this note: `ledger-guard` and the pwa `docs-scans` | ledger-guard passed (by the head commit's trailer), layout ok; `docs-scans` 199 green |

# The session overview card, wave D: the header slims to one line (desktop polish wave 217)

Built on `main` at `a83bf29f7e` (wave C, #3949). Plan wave D (D1 to D3) with D0, the coordinator's first step for this wave
(wave B's ruling B lifted) and review 4536's carries on the phone, read from the read-only copies the brief named. Each
claim says whether it was **measured** on this branch or **inferred**.

What changes for a person: in both skins the session header is one line: the crumb and title, the status word and its clock,
the row's own attention marker beside it, then Terminal, ⋯ More, the PR cap (only for a session with one), Overview (at a
desk) and `esc` (where no Escape key exists). The lane, the model and effort doors, the branch, the repository, the details
row with the worktrees, the coordination line and the Goals door are the overview card's, drawn there once at every width.

## 1. What each task did

- **D0, the details once.** The card's Session section draws `SessionDetails` itself: wave B's `details` prop on
  `SessionSection`, its `sessionSectionShows(view, withDetails)` argument and the card's `details={false}` are gone, and
  `SessionFactChips` no longer draws the details at all. `SessionDetails` lost its header arm (the phone's details door and
  the lifted glance) and its `placement` prop: it draws in full wherever it is drawn.
- **D0, review 4536's carries on the phone.** (a) and (b): a crossing between a phone and a desk records, in the crossing's
  own render (before its commit takes the foot handle, the sheet, the card or the header's button away), whether the focus
  was on the card or its door; `crossingFocusDoor` (L1, `overviewPlacement.ts`) answers the new placement's door only then,
  and only when the door changes (the column and the float share the header's). The move waits for the crossing's task to
  end, happens only if the focus is still on the body then, and a crossing back cancels it. Widening puts it on the Overview
  button, narrowing on the foot handle. A focus anywhere else (the composer, nothing at all) is left where it was. (c) a pull
  ended by a cancel clears its mark as a release does (one end handler); (d) a lost pointer capture ends the pull as a cancel
  does (`onLostPointerCapture`).
- **D1, the fault.** `CardMarker` (`fleet/SessionMeta.tsx`) is the row's marker cell, now exported: the spawn chip for a
  failed spawn, else the marker in its card form. The fleet row switched to it in the same commit, and the header draws it
  beside the status from `SessionHeaderView.fault`, which is exactly `cardFacts(facts).marker` (`null` before the first
  fleet frame).
- **D2, one line in both skins.** `HeaderChips`, `HeaderCoordination`, `HeaderGoalsKey`, the `chat-meta` row, Refined's
  `ref-chip-rail`, `GoalsSlot`, the view's `desk` input and `goals.slot` are gone. `HeaderStatusLine` (the status and the
  fault, `.chat-status`) stands in the title line (`.chat-title-wrap`, now a wrapping flex line) in both skins. Dead CSS
  went: the rail's rules in `refined.css`, the meta row's and the details door's in `chat.css`; the status rules moved from
  `.chat-meta` to `.chat-status`. `card-header-facts`' superset rule reads the header and the overview card together
  (`SessionHeaderHost`'s new `card` prop draws the card's own sections from the header's inputs), never the header alone.
- **D3, the browser.** `session-header` opens the card and reads its chips with the header's, re-pins Instrument's header
  at 900 (section 3), and pictures the header (section 4). `goals-door-height.browser.test.ts` is deleted, with its timing
  row in `slowFirst.ts`: it measured the Goals door in the header, which the header no longer holds; the door's case is in
  `overview-sections.test.tsx`. `overview-phone` gains the short phone (360 x 520, both skins). `delegation-rows`,
  `session-panel-words`, `role-fact` and `one-waiting-page` read the details, the worktrees and the Goals door in the card.

Departures from the plan's text, each a choice of mine:

- The plan's `CardMarker(props: { facts })` takes `{ marker, spawn }`: the row passes its own `cardFacts` answer and the
  header passes `view.fault`, so the header draws the view's one reading and never derives the marker a second time.
- D0, D1 and D2 are one commit: the card drawing the details, the header no longer drawing them and the header's fault move
  the same facts, and a commit of any one alone would draw a fact twice or nowhere.
- The doors keep their order (Terminal, More, the PR cap, Overview): the spec's figure puts Open PR before ⋯; the order
  is pinned by `header.test.tsx` and nothing in the plan asks to change it.
- `SessionFactChips` stays in `SessionHeader.tsx`, its only caller now the card's Session section.

## 2. Red first, and the mutants

Measured red before the code, by name, in a scratch clone under the session's temp root over `main`'s source:

| Case (file) | Red on `main` |
|---|---|
| "widening to a desk with the focus in the composer, or on nothing, leaves it where it was" (overview-handle) | the focus moved to the Overview button |
| "narrowing a desk to a phone with the focus on the header's Overview button / on the open float puts it on the foot handle" (overview-handle, 2) | the focus fell to the body |
| "a lost pointer capture ends the pull as a cancel does…" (overview-handle) | the sheet opened |
| "the header's fault is the row's marker, for every marker key (D1)" (card-header-facts, 17: one per `MARKER_ORDER` key and the no-marker case) | 17 red |
| "the rendered card is a glance, and the rendered header and overview card hold all of it" (card-header-facts, 34) and the verifier round's retargeted cases | red: the facts drawn twice, no fault |
| "the one-line header (wave D)" (header, 2), "Refined's chrome renders one line from the view…" and "no stylesheet selects the chip rail or the header's meta row any more" (refined-session) | red |
| "a short phone, 360 x 520 (wave D)" (overview-phone browser, both skins) | red: the header 110.75 and 85 px against 88 and 61.5 (main's details open) |

The three D0 cases that pass on `main` (the settle case, the crossing back, the cancel) are held by the review's mutants.

Mutants, each one exact text swap in the scratch clone at the branch's code, the named suites run through the supported
runner, the file restored after. 20 mutants, 20 killed.

| Mutant | What it breaks | Killed by |
|---|---|---|
| D0a-body-check-dropped (the review's) | a move made over a focus put elsewhere | overview-handle "a focus the reader puts somewhere before the crossing settles stays there" |
| D0a-timer-cleanup-dropped (the review's) | a move left over after crossing back | overview-handle "crossing back to the phone before the move happens cancels it" |
| D0a-focus-read-later-not-recorded | the focus not recorded at the crossing | overview-handle "widening … or on nothing…" and the crossing back |
| D0a-sheet-focus-not-read | a focus in the sheet not seen at the crossing | overview-handle "widening to a desk with the sheet open / closed…" |
| D0b-narrowing-moves-nothing | no move on a narrowing | overview-handle "narrowing…" (2), overview-placement |
| D0b-desk-focus-header-not-read | a focus on the header's button not seen | overview-handle "narrowing … header's Overview button…" |
| D0c-up-only-clearing | a cancel keeps the pull's mark | overview-handle "a pull that opened the sheet and ends in a cancel…" |
| D0d-lost-capture-ignored | a lost capture leaves the pull running | overview-handle "a lost pointer capture…" |
| D0-details-left-out-of-card | the card's Session section without the details | 56 cases: card-header-facts, overview-card, overview-sections, header-details-facts |
| D1-no-fault | no fault in the header | 34 cases: card-header-facts, header, refined-session |
| D1-header-spawn-drawn-without-its-chip | the header's spawn fault without its chip | card-header-facts "spawn: the view's fault is the row's marker…" |
| D1-row-marker-full-form | the marker cell's full form | 4 cases: card-header-facts, session-line |
| D2-header-draws-chips-again | the header drawing the chips | 15 cases: header, card-header-facts, session-header-view |
| D2-refined-draws-a-meta-row | Refined's header with a meta row again | refined-session (2) |
| D2-goals-in-the-header | a Goals door in the header | session-header-view (2), header |
| D2-dead-meta-row-css-back | the meta row's CSS left behind | refined-session "no stylesheet selects the chip rail…" |
| D2-status-rule-left-on-the-meta-row | the status rules on a row that is gone | header (2) |
| D3-title-line-row-gap | the title line taller | session-header browser: Instrument at 900, both palettes |
| D3-header-draws-its-chips-again | the header drawing the chips (browser) | session-header browser: Instrument at 900, both palettes |
| D3-short-phone-header-draws-its-chips-again | the short phone's header taller | overview-phone browser: Instrument at 360 x 520 |

Two candidate mutants on the short-phone case survived before the case held the header to its measured height (the
chips, then the chips and the details, back in the header: this fixture's details are short, so the handle still fit);
the pin above was added for them, and the third row is the one rerun after it.

## 3. The header's height, re-pinned

Instrument's header (the shared one) at a 900 window, the fixture with every chip and a long `with coordinator` status:
**83.31 px** in both palettes (measured on this box's Chromium; the status wraps under the title in the narrowest pane),
against 200.8 on `main`. `HEAD_900_PX` is **84**, with the reason beside it. At 1280 it measures 65 px, under the base
ceiling (108.25) that stays. On the short phone (360 x 520) the header measures 87.75 px in Instrument and 61 in Refined;
the case holds them at 88 and 61.5.

## 4. The before and after pictures

From the browser file's own fixture app (`session-header.browser.test.ts`'s pictured case, `CCRC_SHOTS` set), the
workspace session with every chip, at 390, 900 and 1440, in both skins and both palettes: once over `main` (`a83bf29f7e`)
in the scratch clone, once on the branch. Under the session's temp root, not committed:

- before: `<temp root>/shots-before/header-<skin>-<theme>-<width>.png` (12)
- after: `<temp root>/shots-after/header-<skin>-<theme>-<width>.png` (12), and `phone-short-<skin>-360x520.png`

Read by eye (Instrument Phosphor at 900, Refined light at 390): before, the header holds the title, the status, the lane,
the model, the effort, the branch and the details row, five rows at 900; after, the title with its status beside the doors,
one line, the chat starting right under it; at 390 in Refined the crumb, the title and the status beside Terminal, More and
the PR cap, and the foot handle above the composer.

## 5. Evidence

Each run alone, one at a time, through the supported runner with the local flag, foreground, on the branch's code.

| What | Result |
|---|---|
| The whole pwa suite, the first run after the implementation (740 files) | **red**: 12 of 24,592 cases (24,578 green, 2 skipped), in three files the text search for the header's readers had not found, because each reads the header through `SessionScreen`: `coordinator-waiting-screen` (6), `render-fanout` (2), `session-screen-worktrees` (4); each now opens the card (section 6) |
| The whole pwa suite again, after that fix | 740 files, 24,590 green, 2 skipped |
| Every pwa suite this wave changes and every one that reads the session header, `SessionChrome`, `SessionMeta`, `SessionDetails`, the card's sections or the overview handle (42 files, found as text across `pwa/test`) | 1,627 green |
| The pwa tree scanners and censuses (26 files: contrast, review contrast, control, markup, shape, literal, role, skin-axis, css-vars, tap targets, focus ring, hover states, `docs-scans` among them) | 1,488 green |
| The pwa type check | clean |
| Contrast | no new colour pairing: the fault's inks are the fleet row's marker rules, which the header's details row already painted on the header's ground |
| The server's ring guards, single-definition, growth (check and caps), anchors, citations, D-TBD, deviation refs, ownership and the ledger guard's suite | 75 files, 2,087 green, 3 skipped |
| Browser files, each alone, on this box's existing Chromium (nothing installed): `session-header`, `overview-phone`, `role-fact`, `one-waiting-page`, `session-panel-words`, `refined-phone`, `session-timers`, `overview-card`, `instrument-desk`, `auth-resume` | 88, 10, 66, 12, 26, 61, 17, 24, 33 and 16 green |
| `delegation-rows` browser | 68 of 76 alone; 76 of 76 over #3957's head (`2267c9f90a`) merged in the scratch clone (section 6) |
| The docs guards over this note, at the head that carries it: `ledger-guard` (by the head commit's trailer), the pwa `docs-scans`, and the server's D-TBD, deviation refs, anchors, citations and ledger guard suites | ledger-guard passed by the trailer, layout ok; `docs-scans` 199 green; 5 files, 81 green |

The browser files run for real only in the merge queue, which is their arbiter.

## 6. For the ledger

- **The worktree confirm over the phone's sheet needs wave E's stacked-sheet focus fix (#3957).** On a phone the
  worktrees and their controls are now in the modal overview sheet, so a worktree control's danger confirm opens over it. On this branch alone the confirm does not take
  the focus there: 8 of `delegation-rows`' 76 browser cases are red, all at 390 (both skins and palettes, "Cancel, Keep, a
  refusal and a dropped ask…" and "a row that leaves while its confirm is open…"). Wave E's deviation ("a Sheet opened over an
  open Sheet takes the focus", #3957) fixes it: over its head merged in a scratch clone the file is 76 of 76. The
  coordinator's ruling: no change in this wave and no skip; this pull request lands after #3957, and the merge queue is the
  arbiter of those cases.
- `refined-phone` and `session-timers` each had one red case in a batch run of ten browser files; each passed alone twice
  (61 and 17): load, not this wave.
- Three jsdom suites read the header through `SessionScreen` and were not found by a text search for the header's parts:
  `coordinator-waiting-screen` (the coordinator's state on a worker's coordination line), `render-fanout` (the coordinator
  line as the fleet frame's witness) and `session-screen-worktrees` (the worktrees on the session's page). The whole suite's
  first run named them; each now opens the overview card from the foot handle. A later wave that moves a header fact should
  search for `SessionScreen` mounts as well.
- No deviation was found that needs a number.

## 7. Fix round 1 (review 4558)

The review read the first head and found the one-line header held at every lens. It named one must-fix (F1), the merge
with `main` after #3957, and six follow-ups (F2 to F7). The coordinator ruled all of them into this round.

- **The merge.** `main` (`a2af1d0f24`, #3957) merged into the branch (a merge, not a rebase). The only conflict was this
  note's end, where both waves had appended a section: it keeps wave E's section as `main` has it, then this one,
  unchanged. The merge carries nothing else, and the merge probe against `main` is clean after it.
- **F1, the worktree focus.** When the last worktree left and the details region went with it, the worktree controls
  rested the focus on the header's title. On a phone that title is behind the overview card's modal sheet, and at a desk
  the move pulled the focus out of the card. `SessionWorktrees` holds the one reader of that fallback. It now rests the
  focus on the card that drew the details: the column or float at a desk, inside the open sheet on a phone. It uses the
  card, not its Session section, because that section can leave in the same commit (`sessionSectionShows`), and a
  removal's cleanup cannot tell a node that is leaving from one that stays. The comments in `SessionWorktrees` and
  `SessionDetails` follow. The `display: contents` walk went too: Refined's rule went with the header's rail in this wave.
- **F2, H3-5.** The case is rewritten on the real session screen. A worktree control sits in the open float, the window
  narrows to a phone, and the focus lands on the foot handle (the D0b door). The old case drew a static card double whose
  placement never changed, so it asserted a focus the app does not keep. `overview-handle`'s narrowing case focuses the
  float's first button, not a worktree control, whose leave-time hand-off moves the focus itself, so the case stays in
  `session-panel-sheds` rather than being deleted.
- **F3, the column and the float.** The two share the header's door, but the float is entered closed and a column can
  come back folded, so a crossing between them could take the card holding the focus away. `crossingFocusDoor` now also
  takes whether the card is open at the new placement (`openThere`: the column's own answer, else the opening rule). When
  the card is not open there, the focus goes to the Overview button once the crossing's task ends, as it does for the phone
  and desk crossings. `overview-card` holds one case each way, plus a control case: a float widened to an open column keeps
  the focus where it is.
- **F4, the 1280 ceiling.** `session-header`'s 1280 bound is now the one line it measures: **65 px** in both palettes,
  held at 65.5 (`HEAD_1280_PX`). It replaces the base's 108.25, which would let a chip row come back unseen.
- **F5, stale words.** The comments that named code this wave removed now say where the details are: the details'
  `placement` prop (`SessionHeader`, `overviewWords`), the header's details (`SessionMeta`), and the title fallback and
  Refined's `display: contents` (`SessionWorktrees`). The short-phone case no longer tries to open a "Session details"
  door that is gone.
- **F6, the short phone.** Its title and comment now say what it pins: the header's height. On this fixture's short
  details its handle assertion cannot red, so the height pin is what reds on `main`.
- **F7, the doors.** They now follow the spec's figure: Terminal, Open PR, More, then the Overview button, with `esc`
  keeping the outer edge in both skins (`HeaderDoors` is shared). No measurement argued for the old order, which this note's
  section 1 recorded as a choice. `header.test`'s two order cases pin the new one. The 84 px at 900 (the status wrapping
  under the title) is the coordinator's accepted figure, and with the new door order it still measures under it.
  `coordinator-waiting-screen` reads the open coordinator's status and lamp inside `.chat-head`.
- **A race that came with the merge (the coordinator's ruling: fix it at the hand-off).** Over `main` the worktree confirm
  opens over the open overview sheet (#3957's stacked sheet). When a row leaves while its confirm is open, the controls hand
  the focus to the section's heading or the details region once the confirm's trap has gone. By then the overview sheet's
  own trap could already have put the focus on its panel, because the element holding it left. The hand-off moved the focus
  only off the body or out of the confirm, so it left it on the panel. In `delegation-rows` at 390 this read as
  `'sheet-panel …'` on "a row that leaves while its confirm is open", a different variant each run. It was green alone.
  Measured at the merge commit, before this round's code: 72 of 76 twice, with the worktrees-alone case among the reds once
  in each run. `WorktreeControls`' one hand-off now counts a focus on the panel of an open sheet that holds the heading as
  not yet placed, and moves it there. A focus the reader put on a control stays theirs. `session-worktrees` holds both
  sides: the focus put on the sheet's panel before the hand-off runs (red first: the panel kept it), and the focus put on a
  control (it stays).

Red first, each case measured failing on the round's code before its fix:

| Case (file) | Red before the fix |
|---|---|
| "a session whose details are worktrees alone hands the focus to the overview card…" (delegation-rows browser, 12: 390, 1280 and 1920, both skins and palettes) | 12 of 12: `'header title'` |
| "H3-4: the overview card takes it, never the header's title" (session-panel-sheds) | the `h1.chat-title` held it |
| "a column narrowed to a float…" and "a float widened to a folded column…" (overview-card), the placement rule (overview-placement) | the body, twice; `null` for the rule |
| "holds the title, the status with its clock, the fault and the doors…" (header) | the doors in the old order |
| "R1 (review 4558): a row that leaves with its confirm open, the focus on the open sheet's own panel before the hand-off runs" (session-worktrees) | the panel kept it |
| `delegation-rows` browser, the whole file at the round's head before the race fix, 3 runs | 74, 75 and 76 of 76: 3 reds, each "a row that leaves while its confirm is open…" at 390, on `'sheet-panel …'` |

H3-5 passes before and after the fix: before it, the hand-off rested the focus on the details region, which the crossing
then removed, so the crossing's own move found it on the body. A mutant holds it instead. So does the race's second case,
"the focus on a control the reader chose", which keeps the focus there before and after.

Mutants, as before, in the scratch clone at the round's head. 9 mutants, 9 killed.

| Mutant | What it breaks | Killed by |
|---|---|---|
| R1-F1-fallback-on-the-title | the fallback back on the header's title | session-panel-sheds H3-4 (and the delegation-rows case, measured red first) |
| R1-F1-card-not-recorded | no card recorded for the fallback | session-panel-sheds H3-4 |
| R1-F3-open-there-ignored | the open card at the new placement not read | overview-placement, overview-card (3) |
| R1-F3-card-always-open-there | the card read as open after every crossing | overview-card (2) |
| R1-F3-column-fold-not-read | a folded column read by the opening rule | overview-card "a float widened to a folded column…" |
| R1-F2-float-focus-not-read | a focus in the float not seen at the crossing | session-panel-sheds H3-5 |
| R1-F4-1280-header-draws-its-chips-again | the header drawing its chips again | session-header browser: 1280, both palettes |
| R1-race-old-condition | the hand-off's old condition (no trap landing) | session-worktrees "…the open sheet's own panel…" |
| R1-race-any-focus-in-the-sheet | any focus inside the sheet moved, a reader's choice too | session-worktrees "…a control the reader chose…" |

Evidence for the round, each run alone through the supported runner with the local flag, foreground, at the round's code:

| What | Result |
|---|---|
| The merge probe against `main` (`a2af1d0f24`) after the merge | clean |
| Every pwa suite that reads the session header, the session screen, the card or its sections, the worktrees or `SessionDetails` (75 files, found as text across `pwa/test`) | 2,973 green, 1 red: `header.test`'s old door-order case, rewritten (F7); then `header.test` alone 109 green |
| The same, widened to every suite that reads the worktree controls, after the race fix (79 files) | 3,056 green |
| The pwa type check, before and after the race fix | clean, clean |
| The whole pwa suite before the race fix (its tree scanners, censuses and contrast among it) | 741 of 742 files, 24,622 green, 2 skipped; the one red is `highlight-measure` (a Docs test this branch does not touch), a 5 s timeout under load, green alone (18) |
| The server's ring guards, single-definition, growth (check and caps), anchors, citations, D-TBD, deviation refs (against a fresh `origin/main`), ownership, OSS metadata and the ledger guard's suite | 77 files, 2,118 green, 3 skipped |
| Browser files, each alone: `session-header`, `overview-phone`, `overview-card`, `instrument-desk` | 88, 10, 24 and 33 green |
| `delegation-rows` browser, the whole file after the race fix, 3 runs (the same count as before it) | 76, 76 and 76 of 76; the worktrees-alone case at 390, red at the merge commit, green in all three |
| `delegation-rows` at the merge commit (`3df2f430a0`, before any of this round's code), in the scratch clone, 2 runs | 72 and 72 of 76: the leaving-row case at 390 (2 or 3 variants a run) and the worktrees-alone case at 390, all on `'sheet-panel …'` |

The browser files run for real only in the merge queue, which stays their arbiter. Section 6's first bullet is settled:
the 8 cases at 390 that waited on #3957 are green over it, and the race the merge brought in is fixed above.

## 8. Fix round 2 (the merge queue's red, the coordinator's fix-round mail)

The merge queue's run of `7c13bc8f6b` over `main` at `7a12986fa4` failed `test (pwa)` on three browser files this branch
had not touched and had not run. A pull request's fast run runs no browser file, so the queue was the first to. Each
failure is the one-line header (task D1) moving something the file measured, so each fix is in the test, not the code:

| File | What failed in the queue | Why | The fix |
|---|---|---|---|
| `model-sheet-labels` | all 16 cases: `locator.waitFor` timed out on `.chat-head [data-command='session-model']` | the model chip left the header for the card's Session section, which is a column, a float or a phone's sheet by width | the sheet is opened by the ⋯ menu's Change model, at every width, and the measured dialog is the one holding the options |
| `ask-inline` T1d's clip case | Refined at 1280x390, both palettes: the premise "the question region runs past the card's inner edge" failed (266.4 against 279.5) | Refined's header lost 24px, so the card's contents moved up by as much and the case no longer bound at 390; Instrument's header kept its height | the window is one per skin: Refined at 366, Instrument at 390 |
| `chat-history` A3 | Instrument, phosphor, 390, idle: the reset row's bottom 638.25 against a view of 638 | the pane's height is now fractional, and `clientHeight` rounds it; a list held at its foot ends the row on the scroller's real bottom | half a pixel of slack on that one comparison |

The T1d window was measured, not guessed. A probe in the scratch clone at the round's head read the region's and the
header's margins at 390, 375, 370, 366, 362 and 358 in each skin and palette. Refined at 366 gives back 390's old margins
exactly: the region 10.9px past the card's inner edge, and the header 19.6px inside it. At 375 the region passed by only
1.9px. Instrument at 390 reads 13.4px and 15.6px, as before; at 375 its header is only 0.6px inside.

Mutants, in the scratch clone at the round's head: 3 mutants, 3 killed. Each restores the old line, and each red is
the queue's own message:

| Mutant | Killed by |
|---|---|
| R2-model-door-back-on-the-header | `model-sheet-labels`, Refined, phosphor, 390: `locator.waitFor` timed out |
| R2-t1d-refined-back-at-390 | `ask-inline` T1d, Refined at 390, both palettes: the premise, 266.39 against 280.5 |
| R2-a3-no-slack | `chat-history` A3, Instrument, phosphor, 390, idle: 638.25 against 638 |

Evidence, each file alone through the supported runner with the local flag, at the round's code: `model-sheet-labels`
16 of 16, `ask-inline` 500 green with 12 skipped, `chat-history` 46 of 46; the pwa type check clean; the merge probe
against `main` (`7a12986fa4`) clean, so nothing from `main` is absorbed. The queue stays these files' arbiter.

# The session overview card, wave E2: the card's Landing section (desktop polish wave 218, run 4559)

Built on `main` at `a2af1d0f24` (wave 216, #3957). Plan task E2, deferred from wave 216 by the coordinator's split, the
operator's word of 2026-11-29 ("landing line could move over there too") and the coordinator's Q2 ruling of wave 216: the
card's Landing slot, between Pull requests and Tasks, holds the session's project's landing line, its own PR marked, in
the column, the float and the phone sheet alike. The project card keeps its marker (wave 216's E3).

## 1. What the wave did

- **E2, the Landing section.** `LandingSection({ project, pr })` (`pwa/src/inspector/LandingSection.tsx`, L4) draws the
  card's usual frame, headed Landing, holding `LandingLine` as it is: its disclosure, rolled up by default, the fold-state
  key it reads wherever it is drawn (`foldState.ts`, shared with the marker's sheet), the pause control, the Withdraw doors,
  and `mine`, the session's PR. Its `data-section` is `landing-line`: the one-owner ring refuses the bare word as a string.
  It reads `chrome.landingLines`, the chrome's one poll and its reload, and never calls `useLandingLines` (the Q2 ruling,
  which overrides the plan's E2 interface). `OverviewCard` fills `landingSlot` with it at every placement; the project and
  the PR are the row's, read once in the card, and before the first fleet frame there is no row and no section.
- **What it draws** is `landingSectionDrawOf(state, drewLine)` (L1, `fleet/landingLineView.ts`), beside the marker's
  reader: `line` while the line has something to say (`landingMarkerOf`'s own test); before the section has drawn a line in
  the card's visit, `nothing` for a line unread or with nothing to say; after, `emptied`. The section outlives a line it has
  drawn for the rest of the card's visit (the coordinator's ruling A on this wave's Q1): its heading and the marker's
  empty-line sentence, `MARKER_EMPTY`, drawn by the one leaf both now share (`LandingEmpty`, `LandingMarker.tsx`), which
  is the line's focus fallback. So a withdraw sheet open over the section stays mounted when the re-read empties the line,
  and Done leaves the focus inside the card, and on a phone inside the sheet. Since fix round 1 (section 7) the fact that
  the section has drawn a line is the card's visit's, not the section's (`useLandingVisit`, handed as `visit`), so a fold,
  a closed float or sheet and a crossing keep it, and another session's card starts without it.
- **Outside a chrome provider** the section reads the chrome through `useChromeLandingLinesIfMounted` (`FleetChrome.tsx`,
  beside `useChromeHealthIfMounted`, D-7860's pattern) and draws nothing, rather than throwing. In the app every route but
  the Docs tab mounts the provider; 24 suites render the session screen or the card with none (`ask-inline`,
  `ask-structured`, `chat-memo`, `chat-repo-session`, `chat`, `composer-keys`, `coordinator-waiting-screen`, `header`,
  `helpers-section`, `hibernate-wake`, `history-tab`, `inspector-session-doors`, `inspector`, `lifecycle-ui`, `mail-strip`,
  `polish`, `session-flows`, `session-lifecycle`, `session-panel-sheds`, `session-pickers`, `session-screen-refusals`,
  `session-screen-worktrees`, `tasks`, `workflow-strip`).
- **Carries of review 4543** (wave 216, round 2). FU1: `LandingLine.tsx`'s comments that named "the card" as the line's last
  fallback say "the fallback the holder hands". FU2: `landing-one-poll` pins the poll's set: a listed project with no
  sessions and a line (from `/api/projects`, once a pools frame starts that read) is polled once per tick and its marker
  drawn; a project the tree does not name is never read. FU3: wave E's section 6 above and `fleet-empty-projects`' comment
  say the settle follows `sheet-stacked-focus`'s convention, without the causal claim the reviewer could not measure.
- The comments that called the Landing section pending (`FleetChrome`, `FleetCards`, `LandingMarker`, `ProjectCard`,
  `foldState`, `landingWords`, `LandingLine`, the landing browser file's header) say it is drawn.

## 2. The coordinator's rulings asked for in this wave

- **Q1, what the section shows after a re-read empties a line it drew: A**, it outlives the line for the card's visit,
  saying so; nothing for a line unread or empty on first draw.
- **My own calls, confirmed with it:** the usual frame headed Landing holding `LandingLine` as it is; `data-section`
  `landing-line`; the project and PR from the row, read once in the card; the tolerant chrome reader.

## 3. Red first, and the mutants

Each case below was run and seen failing before the code it guards existed (the section a stub drawing nothing, the
decider a stub answering `nothing`), through the supported runner with the local flag:

- `overview-landing.test.tsx` (new): "draws the line, its pause control and its withdraw doors under the Landing
  heading", "the session's row is marked, and its PR is read out first while the line is rolled up", "an operator pause on
  an empty line is drawn: its status and the control that resumes it", "a door's answer re-reads through the chrome's
  reload, and the section polls nothing of its own", and "column", "float" and "sheet: the section is drawn in the card,
  with the session's PR marked". "Nothing for unread and for none, and nothing outside a chrome provider" passed against
  the stub, as a guard against drawing too much should; its mutant below is what reds it. The Done cases ("Done after the
  last entry is withdrawn: the section stays, says the line is empty, and holds the focus", "in the phone sheet, Done after
  the last withdraw keeps the focus inside the sheet, in the section") and "a fresh section over an empty line draws
  nothing, even after another drew and emptied" were written after the ruling, and are red under the mutants that drop
  the section on none.
- `landing-line-view.test.ts` ("the overview card's Landing section (wave 218)"): "a line draws the line, whether or not
  one was drawn before", "after a line was drawn: an emptied line keeps the section, which says so"; "before a line was
  drawn: nothing for unread and for none" passed against the stub.
- `landing-one-poll.test.tsx`: the card's section beside the left panel ("a desk with the left panel and a session open,
  its card's Landing section drawn, …") was red until the card filled its slot.

Eleven mutants, each one edit on a scratch clone under the session's temp root (its own install, at `c3891db48a`, before
the shared leaf below, with the same logic), each against the suites named, each killed by a named case:

| Mutant | Killed by |
|---|---|
| a second `useLandingLines` call in `LandingSection` (the brief's) | `landing-one-poll`: the desk case and the set case |
| the chrome's set built without the known projects (FU2's) | `landing-one-poll`: the set case |
| the section dropped on none (the ruling's) | `overview-landing`: both Done cases, the fresh-section case |
| the decider forgetting it drew | `overview-landing`: both Done cases, the fresh-section case; `landing-line-view` |
| the decider drawing a line for none | `overview-landing`: the nothing case, both Done cases; `landing-line-view` |
| no `mine` | `overview-landing`: the marked-row case and the three placements |
| no reload from the chrome | `overview-landing`: the door's re-read case |
| the sheet's slot left empty | `overview-landing`: the sheet placement and the phone Done case |
| the column's slot left empty | `overview-landing`: the column placement; `landing-one-poll`: both cases |
| the chrome required (`useFleetChrome`) | `overview-landing`: the nothing case (outside a provider) |
| the card handing no PR | `overview-landing`: the three placements |

## 4. Evidence

At the pushed code, each run through the supported runner with the local flag, one at a time:

| What | Result |
|---|---|
| The whole pwa suite, its first full run after the code was complete | **red**: 19 files failed to load, because the server package's install (which the pwa's scanners import, `server/test/scan/parse.ts`) was made while the run went; no case failed. Run again, those 19 showed one real failure: `markup-census` ("registers every duplicated leaf") found the emptied line's sentence written twice, in the marker's sheet and in the section. It is now one leaf, `LandingEmpty` (`LandingMarker.tsx`), drawn by both |
| The whole pwa suite again, at the fixed code | 743 files, 24,609 green, 2 skipped |
| Alone, every pwa suite added or changed and every one that reads the landing line, the overview card or its sections, `FleetChromeProvider` or `FleetCards` (found as text across `pwa/test`), 62 files, among them `overview-landing`, `landing-one-poll`, `landing-line-view`, `fleet-empty-projects`, `markup-census`, `landing-line`, `landing-line-rolled-up`, `landing-words`, `use-landing-lines`, `landing-withdraw-sheet`, `sheet-stacked-focus`, `project-card`, `fleet-screen`, `render-fanout` | every file green, 1,870 cases; those named: 12, 2, 53, 41, 11, 32, 26, 45, 11, 20, 7, 117, 121, 7 |
| The pwa tree scanners | green in the second whole-suite run above, at the fixed code |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Contrast | not run: no new colour pairing (the section draws the line's own classes and the marker's sentence) |
| Browser files, each alone, on this box's Chromium: `landing-line` (its new family 8 of them), `overview-card`, `overview-phone`, `auth-resume` | 112, 24, 8, 16 green |
| The server's ring guards (`pwa-one-owner` alone: 42 green), single-definition, growth, anchors, citations, D-TBD, ownership, deviation refs (against a fresh `origin/main`, `a2af1d0f24`) and the ledger guard's suite | 76 files, 2,089 green, 3 skipped |
| The docs guards over this note: `ledger-guard` and the pwa `docs-scans` | ledger-guard passed (by the head commit's trailer), layout ok; `docs-scans` 199 green |
| The merge probe against `main` at `a2af1d0f24` | exit 0: no absorb |

The browser files run for real only in the merge queue, which is their arbiter. `storybook-a11y` is CI's measure (no
browser install against the shared cache here).

## 5. The before and after screenshots

Taken in real Chromium from the browser tests' own fixture app (`browser/app.ts`, served from a production build), on
`project-c`'s session, whose PR #301 is the line's one entry, at 390 (the phone sheet, opened by the handle) and 1440
(the column), both skins, light and dark. The before shots come from a scratch browser file that is not committed, run at
`main` (`a2af1d0f24`) in a scratch clone; the after shots from the new family of the landing browser file itself, with
`CCRC_SHOTS` set, its line unrolled. Saved under the session's temp root:

- before, the card with no Landing section: `<temp root>/e218/shots/before/overview-landing-<skin>-<palette>-<width>.png`
- after, the card's Landing section between PR and Routing:
  `<temp root>/e218/shots/after/overview-landing-<skin>-<palette>-<width>.png`

Before, the card goes from PR to Routing; the line is reachable only from the project card's marker in the left panel.
After, Landing sits between them: the disclosure, the pause control on the title row, the status, and the row of #301
with its Withdraw door and the "this session" tag.

## 6. For the ledger

- The plan's E2 interface reads `chrome.landingLines`, never its own `useLandingLines` call (the Q2 ruling of wave 216),
  and draws nothing for unread or none; the plan's "one read per mount and per reload" case becomes one read per project
  per poll with the card and the left panel both drawing the line.
- The plan's E2 focus fallback, "its own section ref", is the section's empty-line sentence (the ruling A): it exists
  exactly when the line has gone, the one case the line falls back.
- The plan's E2 interface `LandingSection({ project, pr })` gains `visit` in fix round 1: the card's per-visit memory of
  the section (the coordinator's F2 ruling), held in `OverviewCard`.
- No deviation was found.

## 7. Fix round 1 (review 4566 at `006909cc93`, the coordinator's rulings)

Main stands at `1295134ffe`; the merge probe against it exits 0, so nothing was absorbed. Wave 217, which holds
`OverviewCard.tsx` and this note, agreed to this round's card hunk (the one below) and to these note edits before they
were made.

- **F2, the ruling A is per visit, so the visit holds it.** The "has drawn a line" fact lived in the section (a ref), so
  a fold of the column, a closed float or phone sheet, and a crossing between placements, each of which unmounts the
  section, dropped it, and an emptied line was no longer drawn. It now lives with the card's visit: `useLandingVisit`
  (`LandingSection.tsx`), called once in `OverviewCard`, holds the project whose line the section drew for the session the
  card shows, and hands it to the section at every placement; the section records the draw (in an effect) and reads it
  back. A card re-pointed at another session, remounted or not, starts a new visit. One owner of the fact: the card's
  holder. The decider (`landingSectionDrawOf`) is unchanged.
- **F1, a line that fills again takes the focus.** When an emptied line fills again while the focus is on the empty-line
  sentence, the sentence leaves in the commit that draws the line; the section now moves the focus, in that commit, to
  the line's first control, its disclosure, never the page or the sheet's panel. The sentence keeps its record on a blur
  to nowhere (how a removed element loses the focus, in the engines that report it) and forgets it on a move to another
  element, and a focus elsewhere when the line comes back is left where it is. `LandingEmpty` takes the focus handlers;
  it is still the one leaf. The marker's sheet has the same shape; it is left as it is (the brief scoped F1 to the card),
  for a follow-up.
- **A1**: the case "a fresh section over an empty line…" tested React's key semantics. It is now "another session's visit
  starts fresh over an empty line, though the section is not remounted", and the card case "a card re-pointed at another
  session, with no remount, starts its section fresh" is new.
- **A2**: the lift keeps the fact, not the line: a fold or a close mid-withdraw still unmounts `LandingLine`, whose
  generation guard then skips the answer's re-read, so the chrome's poll shows the withdrawn entry until its next tick
  (60 s). No change; a follow-up.
- **A3**: "a door's answer re-reads through the chrome's reload, and the section polls nothing of its own" now counts the
  poll hook's calls made with `LandingSection` on the stack, on mount and after a tick's new state; a second call in the
  section reds it.
- **A4**: `landing-one-poll`'s desk case opens the line and asserts the session's PR row (`data-mine`, `#104`), not the
  rolled-up summary's words; the card handing no PR reds it.
- **A5**: `overview-landing`'s settle comment says it follows `sheet-stacked-focus`'s convention, without a causal claim.
- **A6**: `LandingMarker.tsx`'s long header line is wrapped.

Red first, on a scratch clone at `006909cc93` with the round's interface stubbed over the reviewed behaviour (the hook a
holder the section ignores): eight new cases of `overview-landing` red, each on its own assertion: "another session's
visit starts fresh…" (A1), "column", "float" and "sheet: an emptied section is back, saying so, after the card is closed
and opened again", "a crossing keeps it: from the column to the float and back" (F2), "a card re-pointed at another
session, with no remount, starts its section fresh" (A1), and "column" and "sheet: a line that fills again while the
focus is on the empty-line sentence takes the focus to its disclosure" (F1, the focus on the page body). The landing
browser file's family gains the same two steps at 390 (the sheet, closed by Escape and opened by the handle) and 1440
(the column, folded and unfolded by `i`): the section is back with its sentence, and a re-read that fills the line takes
the focus to its disclosure (inside the sheet at 390).

Mutants, each one edit on the scratch clone at the round's code, each killed by a named case:

| Mutant | Killed by |
|---|---|
| the drawn-line fact back in the section (the coordinator's) | `overview-landing`: the three close-and-open cases, the crossing case, both re-point cases; the browser family, red in both skins at both widths |
| the visit not reset for another session | `overview-landing`: both re-point cases |
| no focus move when the line fills again | `overview-landing`: both fill-again cases; the browser family, red in both skins at both widths |
| the focus moved even when it is elsewhere | `overview-landing`: "…while the focus is elsewhere… (moved after a blur to nowhere)" |
| a second `useLandingLines` call in the section (A3) | `overview-landing`: the door's re-read case; `landing-one-poll`: both cases |
| the card handing no PR (A4) | `landing-one-poll`: the desk case |
| the section dropped on none | `overview-landing`: both Done cases and every round-1 case that empties a line |

The two browser runs were each red; the runner's log cuts its list of failed cases at its length limit, after six of the
family's eight, and those six span both skins, both palettes and both widths. The "focus moved even when it is elsewhere"
mutant first survived: the case moved the focus straight to another
element, whose blur already forgot the record. Its second arm, a blur to nowhere and then a focus elsewhere, reaches the
check and reds it.

Evidence for this round, at the round's code, each through the supported runner with the local flag, one at a time:

| What | Result |
|---|---|
| The suites changed (`overview-landing`, `landing-one-poll`, `landing-line-view`) | 21, 2, 53 green |
| Alone, every pwa suite of section 4's list (each one that reads the landing line, the overview card or its sections, `FleetChromeProvider` or `FleetCards`) and the pwa tree scanners and layout suites the review ran (`markup-census`, `docs-tree`, `fixture-census`, `go-fleet-census`, `literal-census`, `mockup-census`, `model-name-census`, `role-census`, `settings-retry-census`, `shape-census`, `skin-axis-census`, `print-tree`, `render-tree`, `fleetTree`, `css-vars`, `design-system-boundary`, `doc-comment-heading-lines`, `fleet-css`, `screens-back-edges`, `ui-package-boundary`, `refusal-literal-ratchet`, `command-registry`, `tap-targets`, `hook-class-collision`, `focus-ring`, `fleet-pieces`, `instrument-shell`, `refined-session`, `session-line`, `sheet-desktop-arm`, `sheet-handle-only`, `utility-pairs`, `hover-states`, `lane-order`), 93 files | every file green, 2,649 cases, 2 skipped; among them `overview-card` 35, `fleet-empty-projects` 41, `landing-line` 32, `markup-census` 11, `sheet-stacked-focus` 7 |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Browser files, each alone, on this box's Chromium: `landing-line` (its wave 218 family 8, with the round's two steps), `overview-card`, `overview-phone` | 112, 24, 8 green |
| The server's ring guards (`pwa-one-owner` among them), single-definition, growth, anchors, citations, D-TBD, deviation refs (against a fresh `origin/main`, `1295134ffe`), ownership, `oss-metadata` and the ledger guard's suite | 77 files, 2,118 green, 3 skipped |
| The docs guards over this note: `ledger-guard` and the pwa `docs-scans` | ledger-guard passed (by the head commit's trailer), layout ok; `docs-scans` 199 green |
| The merge probe against `main` at `1295134ffe` | exit 0: no absorb |

No screenshot this round: nothing the section draws changed.

# The session overview card, wave F: the Inspector's remnants retire (desktop polish wave 220)

Built on `main` at `5708d0be40`, which holds waves A to E2 of the overview card and the visual polish pilot (#4018). Since
wave B the overview card has held what the Inspector rail held, so what was left of the Inspector was dead code: the
stored show-or-hide choice and its storage key, Refined's `InspectorRail`, the frame's inspector slot, and the skins' CSS
tracks for it. This wave deletes them and changes nothing that is drawn. A deletion wave: no new feature, no token, theme,
font, package or animation change, and no server, agent, `ccd` or `shared/` change.

## 1. What each task did

- **F1, the stored choice and its key** (`refactor(pwa): retire the inspector's stored choice`). `inspectorShown.ts` lost
  its choice half: the stored word, the page's copy, its setter, its reset and its hook. Only the width fact stayed, for
  the frame's attribute, until F2 removed it as well. The storage-key census (`w7-storage-keys`) drops `ccrc-inspector`
  and the case that drove the choice. `skins/refined/InspectorRail.tsx` and `test/inspector-hide.test.tsx` are deleted,
  with the reasons in the commit body. **A user's stored `ccrc-inspector` value stays in their browser and is ignored:
  nothing reads it and nothing writes it.** Nothing removes it either, because removing it would mean writing the key
  again for no gain.
- **F2, the frame slot and its tracks** (`refactor(pwa): the frame drops the inspector slot`). `SkinSet` has no
  `Inspector` part (`skins/types.ts`), and neither set names one (`refined/parts.tsx`, `instrument/parts.tsx`). The
  frame (`skins/frame.tsx`) draws no `<aside aria-label="Inspector">`. It has no `INSPECTOR_ID`, sets no `data-inspector`
  attribute, and has no `Inspector` in the Docs tab's empty parts. Its header's landmark list now says the card is a
  `<section aria-label="Overview">` inside the main landmark. `inspector/inspectorShown.ts` is deleted (its last reader
  was the frame's attribute), and `INSPECTOR_QUERY` with it (`useInspectorSession.ts`). `refined.css` loses the rail's
  rules: the empty-aside rule and the 1600 block that added a 320 track. `instrument.css` loses the
  `[data-inspector='placed']` 320 track at 1600. Every other landmark, track and width is unchanged (section 5).
  Comments that described the slot or the rail are corrected where they stood: the sections' header, the session reader's
  header, `overviewTarget.ts`, and two suites (`refined-shell`, `connect-sheet`).
- **F3, the contrast suite over the card.** `overview.css` draws two inks, `--ink-secondary` on `--bg-page` and on
  `--bg-sheet`. The other values it uses are grounds and edges. `overview.css` is in the contrast suite's covered list.
  `contrast` (383) and `review-contrast` (7) are green, and the gate (`design/contrast-check.mjs`) reads ALL 13104 PASS.
  No pair failed, so nothing changed and there is no commit.

## 2. What was already gone on `main`

The plan predates waves B to E2, and some of wave F had already happened:

- `pwa/src/inspector/InspectorToggle.tsx` was gone. Wave B replaced it with `OverviewToggle.tsx`.
- `pwa/browser/inspector-hide.browser.test.ts` was gone. Wave B deleted it, with its timing row, and
  `overview-card.browser.test.ts` carries its guards.
- `flipInspector` and `toggle-inspector` were gone with wave B's `toggle-overview`.
- Both sets already had `Inspector: null` (Refined since wave B), so no skin drew the aside, and the frame's attribute
  always read `none`.
- Nothing in `pwa/src` imported `InspectorRail`. Two suites still mounted it (section 3).
- The plan's line numbers (`inspectorShown.ts` 24-78, `frame.tsx` 57-59, 74-85, 95-97, 148-160, 191-195, `refined.css`
  166-180, `instrument.css` 63-74, `w7-storage-keys` 74-79 and 154) no longer matched. Each file was read again
  before its edit.

## 3. The coordinator's rulings asked for in this wave

The brief said to stop before deleting anything still live that the plan calls dead. The rail was still mounted by test
cases, and the coordinator ruled on each before any deletion:

- **Deleted with the rail, each guarding only the rail.** In the inspector sections' suite: the rail's width gate (with
  its pins on the rail's `refined.css` track, which F2 deletes), its source scan, its markup against the shared sections,
  and the rail's own Helpers section with no count and no fold. In the Helpers section's suite: the rail placing the
  Helpers section at 1600. The card's order, placement and no-fold default stay guarded by `overview-sections`,
  `overview-card`, and the bare-sections case that remains ("the rail's section at the same rows shows no count and no
  fold").
- **Retargeted, not deleted.** Two cases used the rail only to draw every section, through the suite's local helper:
  "each section renders from the session store and the fleet row, and nothing off a session route" (its off-route half)
  and "History renders alone when nothing else has content". Both now draw the shared sections the rail drew
  (`InspectorSections`) with the same assertions. The coordinator was told.
- **Each "the set's Inspector part is null" line becomes the F2 assertion.** In `instrument-shell` it is the whole frame
  case (section 4). In the two strips cases, which render the session screen without the frame, it is the set-level half:
  the set names no `Inspector` part.
- **Left for later: `inspector-sections-function-test-only`.** After the rail went, only suites call the
  `InspectorSections()` component function (`inspector`, `helpers-section`, `inspector-session-doors`). The file stays as
  the sections' re-export. The function is kept this wave because no task names it, and moving its callers would widen
  the wave. The coordinator carries it as a follow-up.

## 4. Red first, and the mutants

Each red case was run, and seen failing, through the supported runner with the local flag:

- **F1:** in `w7-storage-keys`, "the literal list (the union of the rows above)" without `ccrc-inspector` failed while the
  module still wrote it (`+ "ccrc-inspector"`). It passed once the choice and its case were deleted.
- **F2:** in `instrument-shell`, "no set has an Inspector part, and the frame draws no Inspector aside and no
  data-inspector, in either skin" failed on the old code ("expected [ 'id', 'frameClass', 'Bar', …(12) ] to not include
  'Inspector'"). It replaces "the fourth-track attribute follows the set's Inspector part, whatever its id". It renders the
  frame for both sets at 390, 1280 and 1920 and checks three things: no `data-inspector`, no `aside`, and no
  complementary landmark named Inspector. It also checks that neither skin's sheet names `data-inspector` or
  `shell-inspector`, and that Instrument has no 320 track at any width. The overview card's B3 case ("Refined's frame
  draws no inspector at 1920") now checks the whole app: no aside, no attribute, and the card inside `main#content`.

Five mutants, each a single edit on a scratch clone under the session's temp root, with its own install, at this wave's F2
commit. Each was run against the named cases. Both cases passed unmutated, and each mutant was killed by a failing
assertion (one case failed, not a load error):

| Mutant | Killed by |
|---|---|
| the frame sets `data-inspector="none"` again | the F2 case; the B3 case |
| the frame draws an empty `<aside aria-label="Inspector">` again | the F2 case; the B3 case |
| Refined's set names `Inspector: null` again | the F2 case |
| `instrument.css` keys a 320 track on `[data-inspector='placed']` again | the F2 case |
| `refined.css` hides an empty `.shell-inspector` again | the F2 case |

## 5. Nothing drawn changes: the figures before and after

Measured in real Chromium on the browser tests' own fixture app (`browser/app.ts`, served from the production build).
One session (`lane-a`, `project-a`, `quiet-basin`) was open with a long transcript and one task. Each view was measured
on the session screen and the fleet screen, in both skins, dark palette, at 390, 900, 1280 and 1440, and also at 1600 and
1920, where the deleted rules applied. The measuring file is a scratch file under the session's temp root and is not
committed. "Before" is `main` at `5708d0be40`, read in this workspace before the first edit, and "after" is the F2 commit.
Each figure is the frame's grid tracks, the main landmark's left edge and width, the session pane's width and the card's
placement, the card's box, the page's sideways scroll, and every landmark's role, name and box.

| Skin, width | Screen | Frame tracks | Detail (left, width) | Pane, placement | Card (left, width, height) | Asides | `data-inspector` |
|---|---|---|---|---|---|---|---|
| Refined 390 | session | one (phone) | 0, 390 | 390, sheet | closed | 0 → 0 | none → absent |
| Refined 390 | fleet | one (phone) | hidden | - | - | 0 → 0 | none → absent |
| Refined 900 | session | 320px 580px | 320, 580 | 580, float | closed | 0 → 0 | none → absent |
| Refined 900 | fleet | 320px 580px | 320, 580 | - | - | 0 → 0 | none → absent |
| Refined 1280 | session | 320px 960px | 320, 960 | 960, float | closed | 0 → 0 | none → absent |
| Refined 1280 | fleet | 320px 960px | 320, 960 | - | - | 0 → 0 | none → absent |
| Refined 1440 | session | 345.6px 1094.4px | 346, 1094 | 1094, column | 1120, 320, 791 | 0 → 0 | none → absent |
| Refined 1440 | fleet | 345.6px 1094.4px | 346, 1094 | - | - | 0 → 0 | none → absent |
| Refined 1600 | session | 400px 1200px | 400, 1200 | 1200, column | 1280, 320, 791 | 0 → 0 | none → absent |
| Refined 1600 | fleet | 400px 1200px | 400, 1200 | - | - | 0 → 0 | none → absent |
| Refined 1920 | session | 400px 1520px | 400, 1520 | 1520, column | 1600, 320, 791 | 0 → 0 | none → absent |
| Refined 1920 | fleet | 400px 1520px | 400, 1520 | - | - | 0 → 0 | none → absent |
| Instrument 390 | session | one (phone) | 0, 390 | 390, sheet | closed | 0 → 0 | none → absent |
| Instrument 390 | fleet | one (phone) | hidden | - | - | 0 → 0 | none → absent |
| Instrument 900 | session | 340px 560px | 340, 560 | 560, float | closed | 0 → 0 | none → absent |
| Instrument 900 | fleet | 340px 560px | 340, 560 | - | - | 0 → 0 | none → absent |
| Instrument 1280 | session | 340px 940px | 340, 940 | 940, float | closed | 0 → 0 | none → absent |
| Instrument 1280 | fleet | 340px 940px | 340, 940 | - | - | 0 → 0 | none → absent |
| Instrument 1440 | session | 340px 1100px | 340, 1100 | 1100, column | 1120, 320, 763 | 0 → 0 | none → absent |
| Instrument 1440 | fleet | 340px 1100px | 340, 1100 | - | - | 0 → 0 | none → absent |
| Instrument 1600 | session | 420px 1180px | 420, 1180 | 1180, column | 1280, 320, 763 | 0 → 0 | none → absent |
| Instrument 1600 | fleet | 420px 1180px | 420, 1180 | - | - | 0 → 0 | none → absent |
| Instrument 1920 | session | 420px 1500px | 420, 1500 | 1500, column | 1600, 320, 763 | 0 → 0 | none → absent |
| Instrument 1920 | fleet | 420px 1500px | 420, 1500 | - | - | 0 → 0 | none → absent |

**The one figure that moves is the attribute.** `data-inspector` read `none` everywhere before and is absent after.
It was a hook for the deleted CSS rules and drew nothing. Every other figure in all 24 views is identical before and
after: the tracks, the detail, the pane, the card's placement and box, the side scroll (0 everywhere), and every
landmark's role, name and box. No skin ever drew the aside, so there were no asides before or after.

**Not measured, and why:**

- **The light palette.** The change is layout only and neither skin's palette affects a track. The contrast gate covers
  colour (section 1, F3).
- **The float opened, and the phone sheet opened.** Both open inside the session pane, which this wave does not touch,
  and the pane's width and placement are measured above. `overview-card` and `overview-phone` open them in the browser
  (section 6).
- **A touch pointer at a desk.** No deleted rule read the pointer.
- **Other routes (Settings, Waiting on you, an item, Runs) and the Docs tab.** The frame change is the same on every route.
  It removes an attribute that only the deleted rules read, and an aside no skin drew. The Docs tab's empty parts never
  had an inspector (`docs-own-tab`, green, still checks there is no `.shell-inspector`).

No picture was taken. The figures are the proof, and nothing drawn changed.

## 6. Evidence

At the F2 commit, each run through the supported runner with the local flag, one at a time:

| What | Result |
|---|---|
| The whole pwa suite, its first full run after the code was complete | 753 files green, 24,955 cases, 2 skipped |
| Alone, every pwa suite changed or with a reference deleted (`w7-storage-keys`, `inspector`, `helpers-section`, `instrument-shell`, `overview-card`, `refined-shell`, `connect-sheet`) | 23, 23, 58, 54, 38, 22, 41 green |
| Alone, every pwa suite that reads the frame, a skin's parts or stylesheet, the inspector modules, the storage-key census or the card's placement (found as text across `pwa/test`), 37 files, among them `skin-switch`, `fleet-css`, `fleet-screen`, `docs-own-tab`, `overview-sections`, `overview-placement`, `skin-axis-census`, `skin-boundary`, `skin-identity`, `shell-css`, `command-layer`, `inspector-session-doors`, and `fleet-screen-frame` (1) | every file green, 1,727 cases; those named: 29, 100, 121, 71, 37, 10, 5, 47, 74, 11, 65, 1 |
| Alone, the pwa tree scanners (every pwa test that reads the tree from disk, `reach.mjs`'s list) not already above, 220 files | every file green, 10,892 cases |
| Contrast, review-contrast, and the gate | 383, 7 green; ALL 13104 PASS |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Alone, browser files on this box's Chromium: the brief's (`overview-card`, `overview-phone`, `session-header`, `session-polish`, `console-spacing`, `instrument-desk`, `refined-phone`, `chat-width`, `one-waiting-page`, `role-fact`, `helpers-rail`, `lanes-row`) and every one that names the inspector, an aside or landmark, or a skin's frame or columns, 40 files | every file green, 2,305 cases, 23 skipped; the brief's: 24, 10, 88, 56, 90, 33, 61, 46, 12, 66, 5, 89 |
| Alone, the server's ring guards (`pwa-one-owner` 42 among them), single-definition, `growth-check`, `growth-caps`, `anchors`, `citations`, `dtbd`, `ownership`, `deviation-refs` (against a fresh `origin/main`, `5708d0be40`), `oss-metadata`, `topology-clean`, `private-names` and the ledger guard's suite, 79 files | every file green, 2,231 cases, 3 skipped |
| The docs guards over this note: `ledger-guard` and the pwa `docs-scans` | ledger-guard passed (by the head commit's trailer), layout ok; `docs-scans` 199 green |
| Mutants of the new guard | 5 of 5 killed (section 4) |
| The merge probe against `main` at `5708d0be40` | exit 0: no absorb |

The browser files run for real only in the merge queue, which is their arbiter.

## 7. For the ledger

- Wave F of the plan is done as F1 to F3, with the differences from the plan in section 2: the toggle and the browser
  file were already gone, and the plan's line numbers no longer matched the code.
- The stored `ccrc-inspector` value is left in browsers, never read and never written.
- Left for later: `inspector-sections-function-test-only` (section 3).
- No deviation was found.

# The session overview card, wave H: the card folds like the reference (desktop polish wave 221)

Built on `main` at `5727307774`, which holds waves A to F. The spec's §2.7 and decisions D8 to D10 are the target. The
card's sections, their order, their facts, their rows and their doors stay as they were. What changes is how a section
folds, how a row reads, and the card's frame at a desk. No token, theme seed, font, package or animation change; no
server, agent, `ccd` or `shared/` change; no route, wire field or migration. The phone's header, Refined's app bar and
the brand files are not touched.

## 1. What each task did

- **H1, the fold's words and its memory** (`feat(pwa): the overview card remembers each section's fold`).
  `overviewWords.ts` sets `OVERVIEW_ROWS` to 4, says the list fold as "See all" and "Show fewer", and names each
  section's default in one table, `SECTION_FOLDED_BY_DEFAULT`: Mail, Helpers, Routing and Lane start folded, the rest
  open; the Overview section has no fold. `parseSectionFolds` keeps only a known section's `open` or `folded` word, so
  any other stored text reads as the defaults. The new `sectionFold.ts` is the one owner of the storage key
  `ccrc-overview-folds`: a read, the write a toggle makes, and a store every heading subscribes to, so a fold made on one
  session is the fold on the next. When storage throws (a private window), the fold holds for the visit; when a write is
  refused, the page's choice holds until another tab writes. The storage-key census has its own case for the key. The
  retired `ccrc-inspector` key moved to the census's list of retired keys with no owner, and a case checks that no source
  spells it. The stale comments the brief carried were corrected: `overviewWords.ts`, `InspectorSection.tsx` ("until
  wave F retires it") and `lib/storage.ts` ("the inspector's choice"). The card suite's check for the Inspector rail now
  asks for no complementary landmark named Inspector, where it used to look for a class nothing draws.
- **H2, the heading is the fold** (`feat(pwa): the overview card's sections fold from their headings`).
  `InspectorSection` takes `fold`, a section's id. With it, the heading holds one button the heading's width: the name, the
  count in a small pill, and a chevron. The button says `aria-expanded` and names the body it controls with
  `aria-controls`; a click, Enter or Space folds or opens it. Folded, the section is its heading line only: the body is
  `hidden` and draws nothing. The chevron shows under the pointer or on keyboard focus with a mouse, and always on a touch
  screen (no hover, or a coarse pointer). It is hidden by `visibility`, so a heading never moves when it appears. Nothing
  animates. Every card section but the Overview doors passes its id; the shared sections outside the card do not, and draw
  as before.
- **H3, the rows** (in `feat(pwa): the overview card's doors and lists read as one-line rows, and the card is a panel at a
  desk`). The Overview doors are a vertical list of rows, each an icon for its kind and its label, with no underline and a
  rounded highlight under the pointer and on keyboard focus. Tasks, Mail and Helpers rows are one line cut with an
  ellipsis in the card (a mail row's status line and a running helper's meter stay under their row, section 2), and the
  row's full text is in its `title` (shown on hover) and in the DOM (a screen reader hears it all), through the pwa's own
  visually hidden class (`sr-only`, `base.css`). The mail strip takes an optional
  `rowsOnly` and the helpers panel an optional `oneLine`; the card passes them, and the chat's strips pass nothing and
  draw exactly as before, which a case pins both ways for each. The PR row leads with an icon for its kind, before the
  header's own cap, which is unchanged. Three icons (`history`, `app-window`, `git-pull-request`) were added to the icon
  generator's list and the vendored set regenerated from `lucide-static` 1.59.0, additions only.
- **H4, the panel** (the same commit's CSS, and the browser files' commit). At a desk the card is a panel: rounded
  (`--r-lg`), a subtle edge (`--edge-subtle`), inset by the spacing scale (`--sp-3`), as a column and as a float. The
  column's panel is inset inside its 320 px track (the track's width less the inset on each side, and the inset as
  margins), so the chat's box beside it does not move (section 5). A hairline (`--edge-subtle`) is drawn above every
  section but the first, replacing wave 219's one line after the doors. On a phone the sheet is the panel, unchanged.

## 2. The coordinator's rulings asked for in this wave

- **Mail.** The heading is the only fold in the card: the strip opens through `rowsOnly`, a new optional prop whose
  default leaves the chat's strip unchanged. In the card only, a row's sender, kind and subject are one line, with the
  full text in the row's title and in the DOM. A row with a fault (undeliverable, parked, blocked or held) keeps its
  status line on a line of its own under it, as a row's artifact list does, so a fault is never only in a tooltip (the
  review's finding, recorded on the coordinator's ruling). The strip's four-row cut is not applied in the card, because the
  strip still hands the section every delivery: departure `card-mail-unsliced`. The four-row cut inside the strip is
  carried as a follow-up. The heading shows the strip's marks and each row leads with an icon (section 8).
- **Helpers.** Card only: each row is its glyph and its label on one line with an ellipsis, the facts line in the DOM
  but visually hidden, and the words in the row's title. A running helper's progress meter stays under its row: it is a
  bar, not a line of text (the review's finding, recorded on the coordinator's ruling). Opening a row still shows its
  report or detail. Running rows keep four, then See all. The chat's strip is unchanged, pinned both ways. The visually
  hidden class is the pwa's existing `sr-only`, not a new one.
- **Tasks.** The subject is one line with an ellipsis, the description visually hidden in the card, and both in the row's
  title. The section's head line stays.
- **PR.** The section keeps the header's cap. The row icon is drawn in the PR section's own file; the cap's file is not
  edited.

## 3. Red first, and the mutants

Each red case was run and seen failing through the supported runner with the local flag, on a scratch clone under the
session's temp root with its own install, with the new tests copied onto the commit before the task's own:

- **H1**, on `5727307774`: in `overview-words`, "folds past four rows: OVERVIEW_ROWS is 4", "says the fold in words",
  "SECTION_FOLDED_BY_DEFAULT: Mail, Helpers, Routing and Lane start folded, the rest open, Overview not foldable",
  "parseSectionFolds keeps only a known section's open or folded word; anything else reads the default" and
  "sectionFolded reads the remembered word over the default". `section-fold` and `w7-storage-keys` failed to load, on
  the missing `sectionFold.ts` module.
- **H2**, on the H1 commit: in `overview-sections`, "the defaults: Mail, Helpers, Routing and Lane folded, the rest open;
  the Overview section has no fold", "the heading's one button folds and opens its section, says so to a screen reader,
  and names the body it controls", "by click, Enter and Space" and "the fold is the same on the next session opened, and
  after a remount". In `overview-card`, "the chevron shows on hover and focus with a fine pointer, and always with a
  coarse one; hidden by visibility", and "the strips leave the chat at every desk width and stay on a phone, each mounted
  once" (it opens Mail from its heading now). In `control-census`, "registers every one" named the new heading button
  until its entry was added (the census file is another session's claim; that session agreed to the edit first).
- **H3 and H4's CSS**, on the H2 commit: in `inspector`, "Mail hands the strip every delivery and cuts no row: every row
  drawn, each titled, a parked one past the fourth marked", "Tasks rows are one line in the card: the description
  visually hidden but read, both in the row's title" and "Helpers rows are one line in the card: line 2 visually hidden
  but read, the whole row in its title". In `overview-sections`, "draws the doors as a list of rows, each an icon and its
  label". In `overview-card`, "a list row is one line cut with an ellipsis: a door label, a task subject, a mail subject, a
  helper label", "a door row takes a rounded highlight under the pointer and on keyboard focus, its ink beside its
  ground", "a hairline between every section, and no other line after the doors" and "at a desk the card is a panel:
  rounded, a subtle edge, inset by the spacing scale, as a column and as a float". In `mail-strip`, "rowsOnly draws every
  row open, no head and no fold of its own, each titled with its one line". In `workflow-strip`, "oneLine hides line 2 from
  the eye only, and titles the row with its whole text". In `icon`, "the overview card's row icons are vendored". The two
  "as it was" cases (the chat's mail strip, and the chat's helpers strip and a plain panel) passed there, as they must:
  they pin the default, and the mutants below show they catch a change to it.

Eleven mutants, each a single edit on the scratch clone at the H3 commit, each run against the named suites. Every suite
passed unmutated, and each mutant was killed by a failing case (a case failing, not a load error):

| Mutant | Killed by |
|---|---|
| the store writes another key | `w7-storage-keys` (the key's own case, the literal list); `section-fold` (the key) |
| Mail opens by default | `overview-words` (the defaults; the remembered word); `overview-sections` (the defaults; the next session) |
| the heading says the opposite to a screen reader | `overview-sections`: the defaults, the one button, click and keys, the next session |
| the chevron always shows with a mouse | `overview-card`: the chevron case |
| a section opens with an animation | `overview-card`: no section folds or opens with an animation |
| wave 219's one line after the doors comes back | `overview-card`: a hairline between every section |
| a task subject wraps | `overview-card`: a list row is one line |
| the chat's mail rows are titled too | `mail-strip`: the chat's strip, without rowsOnly, is as it was |
| the chat's helper rows hide line 2 too | `workflow-strip`: the chat's strip and a plain panel are as they were |
| throwing storage forgets the visit's folds | `section-fold`: storage that throws still folds for the visit |
| the column's panel has square corners | `overview-card`: at a desk the card is a panel |

One red came from a guard the wave did not write. The PWA's one-owner ring guard (`rings/pwa-one-owner`, "no pwa/src file
but conflictWords.ts reads a landing") reads any identifier or string `landing` in `pwa/src` as a second reader of the
row's landing fact, and H1's table named the Landing section's fold `landing`. Its fold id is now its section's own id,
`landing-line` (`fix(pwa): the Landing section folds under its own section id, landing-line`), and the guard is green.

## 4. Only the card moves: the figures before and after

Measured in real Chromium on the browser tests' own fixture app (`browser/app.ts`, served from the production build),
by a scratch file under the session's temp root that is not committed, run in a scratch clone at `main` (`5727307774`,
"before") and at this wave's browser commit ("after"). One session (`lane-a`, `project-a`, `quiet-basin`) was open with a
long transcript, six tasks and three mail rows. Each view was measured on arrival and again with the card open (the
float from the Overview button, the sheet from its handle), in both skins and both palettes, at 390, 1100, 1440 and 1920:
the chat column's box, the session header's height, the composer's box, the card's box and the page's sideways scroll.

| Skin, width | Placement | Chat column (left, width) | Header height | Card before (left, top, width, height) | Card after |
|---|---|---|---|---|---|
| Refined 390 | sheet | 0, 390 | 61 | 16, 480, 358, 348 (open) | 16, 411, 358, 417 (open) |
| Refined 1100 | float | 320, 780 | 61 | 780, 170, 320, 656 (open) | 768, 182, 320, 632 (open) |
| Refined 1440 | column | 346, 774 | 61 | 1120, 109, 320, 791 | 1132, 121, 296, 767 |
| Refined 1920 | column | 400, 1200 | 61 | 1600, 109, 320, 791 | 1612, 121, 296, 767 |
| Instrument 390 | sheet | 0, 390 | 88 | 12, 489, 366, 339 (open) | 12, 414, 366, 415 (open) |
| Instrument 1100 | float | 340, 760 | 65 | 780, 178, 320, 624 (open) | 768, 190, 320, 600 (open) |
| Instrument 1440 | column | 340, 780 | 65 | 1120, 113, 320, 763 | 1132, 125, 296, 739 |
| Instrument 1920 | column | 420, 1180 | 65 | 1600, 113, 320, 763 | 1612, 125, 296, 739 |

**Only the card's own figures move.** In all 32 views (two skins, two palettes, four widths, on arrival and open) the chat
column's box, the header's height, the composer's box, the placement and the sideways scroll (0 everywhere) are
identical before and after, and the light palette's figures equal the dark one's. The card moves as the spec asks: the
column's panel is inset 12 px (`--sp-3`) inside its 320 px track on every side, so it is 296 wide and 24 shorter while
the track, and the chat beside it, keep their place; the float keeps its 320 width and stands 12 px in from the pane's
right edge and 12 px under the header, so it is 24 shorter above the composer. On a phone the sheet keeps its frame and
grows with its content (this fixture's sheet is 69 px taller in Refined and 75 in Instrument): the three doors are three
rows where they were one line of links, each heading is a button at the tap floor, and a hairline parts every section;
Routing and Lane, open before, now start folded, which gives some of that height back.

**Not measured, and why:**

- **900 and 1280 px.** Both are float widths, like 1100, and `overview-card` measures the float at both in the browser,
  with the panel's inset, radius and edge (section 6).
- **The phone at a width other than 390, and the tall float.** `overview-phone` and `overview-card`'s tall-float case
  measure them in the browser and are green.
- **Other routes and the Docs tab.** The wave changes `overview.css` and the card's sections only, which no other route
  draws. The chat's strips, which the session screen draws on a phone, are pinned unchanged in `mail-strip` and
  `workflow-strip`.
- **A touch pointer at a desk.** Its one difference is the chevron, which `overview-card` measures in the browser under a
  touch context.
- **Four rows, then See all, in the sheet at 390.** The sheet draws no Tasks, Mail or Helpers list: on a phone the chat
  keeps its tasks, mail and helpers strips. The sheet's foldable sections are Session, Programme, PR, Landing, Routing and
  Lane, none of them a list cut at four rows. So that view cannot be driven in the sheet; `overview-card` drives it in both
  skins at 1440 and 1100 (section 8).
- **A fold kept on the next session, in the sheet at 390.** The sheet's case reloads only; the desk's cases at 1440 and
  1100 also open the next session, through the same store and key (section 8).

## 5. The pictures

Before and after, in both skins and both palettes, at 1440 (the column) and at 390 (the sheet, open), with one section
folded (Mail, by default) and one open (Tasks), and after at 1440 with the pointer on a folded heading (Mail's, its
chevron shown): 20 pictures, kept under the session's temp root and named in the wave-done mail. None is committed or
attached. The fix round added 12 more there (section 8).

## 6. Evidence

At this wave's head, each run through the supported runner with the local flag, one at a time:

| What | Result |
|---|---|
| The whole pwa suite, its first full run after the code was complete | **red**: 4 of 756 files, 6 cases. `design-system-boundary` and `ui-package-boundary` (a ui comment quoted a word the literal scan reads, and `helper-line2` became a literal hook class not yet in `OWNED`), `hover-states` (the card's two new `:hover` rules sat outside `@media (hover: hover)`), `session-panel-sheds` (three cases opened the card's Helpers rows, which now start folded). Fixed in `fix(pwa): the card's hovers sit in a hover block, and helper-line2 is owned vocabulary` |
| The whole pwa suite again, at the head | 756 files green, 25,110 cases, 2 skipped |
| Alone, every pwa suite changed or that reads the card's sections, the inspector modules, `overviewWords`, the strips, the icon set or the storage-key census (found as text across `pwa/test`, 27 files), and the pwa tree scanners (`reach.mjs`'s list, 242 files), 254 files in all | every file green, 12,317 cases |
| Contrast, review-contrast, and the gate | 383, 7 green; ALL 13164 PASS |
| The pwa type check (src, test and browser) and the ui type check (its test script is its type check) | clean, clean |
| Alone, the server's ring guards (`pwa-one-owner` 42 among them), single-definition, `growth-check`, `growth-caps`, `anchors`, `citations`, `dtbd`, `ownership`, `deviation-refs` (against a fresh `origin/main`, `5727307774`), `oss-metadata`, `topology-clean`, `private-names` and the ledger guard's suite, 80 files | every file green, 2,236 cases, 3 skipped (`pwa-one-owner` was red once before the Landing fold id's rename, section 3) |
| Alone, browser files on this box's Chromium: the brief's (`overview-card`, `overview-phone`, `session-header`, `session-polish`, `console-spacing`, `instrument-desk`, `refined-phone`, `chat-width`, `one-waiting-page`, `role-fact`, `helpers-rail`, `lanes-row`) and every one that names the card, its sections or its doors, 21 files | every file green, 1,394 cases, 12 skipped; the brief's: 32, 10, 88, 56, 90, 33, 61, 46, 12, 66, 5, 89. six were changed to follow the card (`overview-card`, `session-polish`, `instrument-desk`, `helpers-rail`, `lanes-row` and `session-panel-words`) |
| The docs guards over this note: the pwa `docs-scans`, and the ledger guard | `docs-scans` 199 green; the head commit carries the `Ledger-Edit` trailer, read back with `git log`, and the pull request's ledger-guard check is the arbiter |
| Mutants of the new guards | 11 of 11 killed (section 3) |
| The merge probe against `main` at `5727307774` | exit 0: no absorb |

The browser files run for real only in the merge queue, which is their arbiter.

## 7. For the ledger

- Wave H of the plan is done as H1 to H4, with the coordinator's rulings on Mail, Helpers, Tasks and PR (section 2).
- Departure `card-mail-unsliced`: the card's Mail section hands the strip every delivery and cuts no row, so the plan's
  four rows then See all does not apply to Mail in the card. Carried as a follow-up: the four-row cut inside the strip.
- The Landing section's fold id is `landing-line`, its section's own id, not the plan's `landing` (section 3).
- The storage key `ccrc-overview-folds` is new. The retired `ccrc-inspector` key is left in browsers, never read and never
  written, and no source spells it.
- The fix round (section 8): the card's Mail heading draws the strip's own marks (parked or blocked, and held N) beside
  its count, folded and open, through one renderer the chat strip's head draws too, `MailMarks`; a mail row's status
  line and a running helper's meter stay under their row; the card's mail rows lead with an icon and its open mail list
  is no nested scroller; the fold store writes the folds in force; the column card is a containing block.
- The second fix round (section 9): in the card a long sender is cut and an artifact path breaks anywhere, so neither
  scrolls the card sideways; the fold store forgets the page's choices only when storage reads back, and on another tab's
  write; the Mail heading's marks and its rows read one clock, and the mail strip given a clock starts no timer.
- Departure `card-marks-reach-in`: the card colours the marks' classes, which the ui package emits, from its own sheet
  (pills on their own ground, the held mark in the secondary ink where the chat strip's head uses the tertiary). The
  sanctioned shape would be a modifier the ui package defines. Carried, not this wave.
- Carried as `mail-marks-title-only`: the marks' explanations ride `title` only, so a keyboard or screen-reader user
  hears the word ("parked", "held 1") and not the sentence, as in the chat strip's head before this wave.
- No other deviation was found.

## 8. Fix round 1

The wave's review found nothing red. It found one regression, a gap in the browser proof and eight smaller items; the
coordinator ruled on each. What changed, in the order the round's commits tell it:

- **The fold store's write** (`fix(pwa): a fold write stores the folds in force and forgets the page's choices once
  storage holds them`). After a refused write, the next write that took stored storage's words plus its one toggle, so
  the refused choice snapped back; and the page's choices were never forgotten, so a later refused write re-applied them
  over a word another tab had stored since. A write now stores the folds in force plus the toggle, and a write that took
  forgets the page's choices.
- **The Mail marks in the folded heading, the row icon, one scroll** (`fix(pwa): the card's Mail heading shows the
  strip's marks, and its rows lead with an icon in one scroll`). Mail starts folded and a folded section draws its heading
  line only, so a parked, blocked or held delivery had no mark anywhere in the card's default state (at a desk the chat
  draws no mail strip). The strip's marks are now one exported renderer, `MailMarks`, over every delivery: the chat strip's
  head draws it, and `InspectorSection` takes an optional `marks` it draws in the fold button beside the count, folded and
  open, so the button's accessible name says them ("Mail 3 parked"). In the card they are small pills, each ink declared
  beside its own ground (the attention ink for parked and blocked, the secondary ink for held, section 9), measured by the
  contrast gate in every theme. In the card each mail row leads with the mail icon, hidden from a screen reader; the chat
  strip's rows draw none. Under `rowsOnly` the strip drops its height cap and its rows their inner scroll, so the card
  scrolls as a whole and no mail row sits in a scroller with no focusable child.
- **The column card is a containing block; the browser matrix** (`fix(pwa): the column card is a containing block, and the
  wave H browser cases run in both skins at 1440 and 1100`). The review's split vote was settled by measure: with every
  fold of a long card open at 1440, the Tasks rows' visually hidden descriptions stood below the card and the pane round it
  scrolled 485 px past its height in Refined and 509 in Instrument. The column card is now `position: relative`. The fold
  by click and keys, the fold kept across a reload and on the next session, the chevron by pointer kind and four rows then
  See all now run in both skins at 1440 (the column) and 1100 (the float).
- **The sheet at 390, and test hygiene** (`test(pwa): wave H in the sheet at 390, and the review's test hygiene`). In both
  skins at 390 the sheet's sections fold and open by a tap, Enter and Space, keep their fold across a reload, and show the
  chevron always on the phone's touch screen and, with a mouse, under the pointer and on keyboard focus (a desk-width
  context narrowed to 390 x 844, since the harness gives every phone width a touch screen). Four rows then See all cannot
  be driven there (section 4's Not measured list). `lanes-row` waits hard for the Helpers fold button, so a missing one
  fails at its cause. `helpers-rail`'s scan for split facts read only the visually hidden line 2 and could not fail, so it
  is gone; its one-line measures are named for what they measure, the label's line.
- **The uncapped strip keeps the card's width** (`fix(ui): the card's uncapped mail strip keeps the card's width`). Found
  in the round's own pictures: with its overflow visible the strip was no scroll container, so its least width as a grid
  item became its rows' uncut text, and long subjects and a parked line ran past the card's edge. `min-width: 0` holds it
  to the card's width; the long-card browser case, its mail given long subjects and a parked row, counts every mail box
  inside the card.

**Red first.** Each was run and seen failing through the supported runner with the local flag before its fix:
`section-fold`, "a write after a refused one stores the folds in force, so the refused choice is kept" and "a write that
took forgets the page's choices, so a later refused write does not re-apply them over another tab's word"; `inspector`,
"with Mail folded by default, a parked delivery shows its mark in the heading, folded and open", the same for a blocked
and a held one, and "Mail hands the strip every delivery and cuts no row" (its heading's name now carries the parked
mark); `mail-strip`, "rowsOnly rows lead with the mail icon; the chat strip rows draw none" and "rowsOnly drops the strip
height cap and the rows inner scroll; the chat strip keeps both"; `overview-card` in the browser, "a long column card,
every fold open, adds no scroll height round it" in both skins (the pane and the detail column scrolled 1276 px for 791
in Refined, 1272 for 763 in Instrument), and, given long subjects and a parked row, "… and its mail stays inside it" (13
boxes past the card). "The head's marks are MailMarks" pins the one renderer and was green once `MailMarks` existed. It
guards against the head's marks drifting from that renderer, no more: a faithful second copy in the head would pass it
(section 9). M4 below, a one-line edit of the head's marks, was killed by the strip's older head-mark cases.

Ten mutants, each a single edit on the scratch clone at the round's code head, each restored after its run:

| Mutant | Killed by |
|---|---|
| M1 a write stores storage's words plus the toggle | `section-fold`: a write after a refused one |
| M2 a write that took keeps the page's choices | `section-fold`: a write that took forgets the page's choices |
| M3 the card's Mail heading drops the marks | `inspector`: the parked, blocked and held heading cases, and the cut-no-row case |
| M4 a one-line edit of the strip head's marks | `mail-strip`: six head-mark cases |
| M5 the chat strip's rows lead with the icon too | `mail-strip`: rowsOnly rows lead with the mail icon |
| M6 the card's strip keeps its height cap | `mail-strip`: rowsOnly drops the strip height cap |
| M7 the card's strip has no `min-width: 0` | `mail-strip` (the same case); `overview-card` in the browser: the long column card, both skins |
| M8 the column card is no containing block | `overview-card` in the browser: the long column card, both skins |
| M9 the chevron always shows with a mouse | `overview-card` in the browser at 1440 and 1100, both skins; `overview-phone` with a mouse at 390, both skins |
| M10 the fold is written under another key | `overview-card` and `overview-phone` in the browser: the reload cases, and the click and key cases |

**The figures.** Re-measured at the round's code head on the same fixture, both skins and both palettes, at 390, 1100,
1440 and 1920, on arrival and open: all 32 views equal the wave's first measure (section 4). Nothing in the round moves a
box on that fixture: the marks show only for a faulty delivery, the row icon only in an open Mail, and the containing
block moves nothing.

**The pictures.** Twelve more, named `fr1-`, beside the first twenty under the session's temp root: both skins and both
palettes, Mail folded with a parked delivery (its mark beside the count) and Mail open (each row's icon, the parked line
under its row) at 1440, and at 390, where the sheet draws no Mail section, the chat strip's head with the same mark.
None is committed or attached.

**Evidence**, at the round's head, each run through the supported runner with the local flag, one at a time:

| What | Result |
|---|---|
| The whole pwa suite | 756 files green, 25,119 cases, 2 skipped |
| Alone, every pwa suite changed or that reads the card's sections, the inspector modules, the strips or the storage-key census (30 files), the design-system, boundary, hover and contrast guards, and the pwa tree scanners, 254 files in all | every file green, 12,326 cases |
| Contrast, review-contrast, and the gate | 383, 7 green; ALL 13224 PASS (the card's marks and the row icon among the measured pairs) |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Alone, the server's guards, section 6's 80 files (`deviation-refs` against a fresh `origin/main`, `5727307774`) | every file green, 2,812 cases, 3 skipped |
| Alone, browser files on this box's Chromium: the round's changed files (`overview-card` 48, `overview-phone` 18, `helpers-rail` 5, `lanes-row` 89), `session-polish` 56, `instrument-desk` 33, and the rest of section 6's list, 21 files | every file green, 1,418 cases, 12 skipped |
| The docs guards over this note | `docs-scans` green; the note's commit carries the `Ledger-Edit` trailer, and the pull request's ledger-guard check is the arbiter |
| Mutants of the round's new guards | 10 of 10 killed |
| The merge probe against `main` at `5727307774` | exit 0: no absorb |

## 9. Fix round 2

The second review found nothing red and one regression of the first fix round; the coordinator ruled on it and on nine
smaller items. What changed:

- **The fold store** (`fix(pwa): the fold store forgets the page's choices only when storage reads back, and on another
  tab's write`). Since the first round a write that took forgot the page's choices, and `folds()` reads them alone when
  storage cannot be read, so with reads throwing and writes taking the toggle did nothing. The choices are now forgotten
  only when the read also works. And another tab's write to the key cleared the refused flag but kept the page's choices,
  so a later refused write re-applied choices older than that tab's word; it now forgets them too. The cross-tab case
  mounts a reader, so the `storage` event is heard (before, no hook was mounted and nothing listened).
- **One clock for the Mail marks and rows** (`fix(pwa): the card's Mail heading marks and its rows read one clock`). The
  heading's marks and the strip's rows each started their own 30 s clock, the heading's when the card drew it folded and
  the rows' only when Mail opened, so near the held threshold the heading could say "held 1" over rows that said no such
  thing. The Mail section keeps one clock and hands it to both, and `MailMarks` starts no timer when it is given one (the
  chat strip's head hands it the strip's); nor, since the mutants below, does the strip, so the card's Mail section runs
  exactly one timer. The chat strip is handed no clock and keeps its own.
- **A long sender or an unbroken path** (`fix(pwa): a long sender or an unbroken artifact path never scrolls the card
  sideways`). The first round's `overflow: visible` let a long sender id or an artifact path with no break in it run past
  the card, and the column or the float scrolled sideways. In the card the sender is now cut with an ellipsis (its full
  id is in the row's `title`) and the artifact list breaks anywhere; the chat strip's sheet names neither rule, pinned. The
  long-card fixture gains a 90-character sender and one path segment of 120 characters.
- **The proof.** The long-card case asserts that nothing is left folded after its loop, that no element of the open mail
  list scrolls itself (and that the list stands taller than the chat strip's 320 px cap), and that the card does not
  scroll sideways. A new browser case reads the folded Mail heading's parked mark as drawn: inside the heading's box, on
  top, shown, with an ink that is not its ground, in both skins at 1440. A jsdom case puts a held and a blocked delivery
  past the fourth row, so marks computed over the first rows would red. `helpers-rail`'s case title names the label.
- **Words.** "The head's marks are MailMarks" guards the head's marks drifting from the one renderer, no more; the test's
  comment and section 8 now say so. The comment that called the card's held mark the chat strip's tone is corrected (the
  card uses the secondary ink, the chat strip's head the tertiary), and section 7 names the card's colouring of the ui
  package's mark classes as the departure `card-marks-reach-in`. The comment on the containing block says the phone sheet
  is not one (it scrolls in its body, which is not positioned), harmless while the sheet draws no Tasks, Mail or Helpers
  list. Section 4's Not measured list names the sheet's other foldable sections, and gains the next-session half of the
  fold at 390.
- **Accepted, recorded:** `MailMarks` writes a space before the held mark, so the chat strip's head with a held delivery
  gains one whitespace node it did not have before the first round; its accessible name reads the same words, spaced.
- **Carried:** the marks' explanations ride `title` only, as `mail-marks-title-only` (section 7).

**Red first.** Each was run and seen failing through the supported runner with the local flag before its fix:
`section-fold`, "another tab's write forgets the page's refused choices too" and "a write that takes while reads throw
keeps the page's choice, so the toggle still folds"; `inspector`, "the heading's marks and the open rows read one clock,
near the held threshold" (the rows said held under a heading that did not) and "the card's Mail section starts one timer,
folded and open" (two once Mail opened); `mail-strip`, "the card cuts its sender and
breaks its artifact paths; the chat strip's sheet does neither"; and `overview-card` in the browser, "a long column card,
every fold open, …" in both skins, on the scratch clone with the card's sheet as it was: the card scrolled 682 px
sideways, two boxes ran past it, and the sender was not cut.

The mutants found one gap, closed in the round. Detaching only the heading's marks from the section's clock (N3) first
survived: the heading and the section mount together, so their two clocks start at once and the threshold case cannot
tell them apart. What tells them apart is a second timer, and the strip too started its own even when handed a clock. So
the strip, like the marks, now starts no timer when given one (`fix(ui): the mail strip given a now starts no timer, so
the card's Mail section runs one clock`), and `inspector`'s "the card's Mail section starts one timer, folded and open"
counts them; red first on the strip as it was (two timers once Mail opened). Then N3 was killed. And the long card's
measure read a missing strip as a crash when its loop opened too little (N10's first run); it now answers, so its closed
count says why (`test(pwa): the long card's measure answers when Mail is folded, so its closed count says why`).

Each mutant a single edit on the scratch clone at the round's code head, each restored after its run:

| Mutant | Killed by |
|---|---|
| N1 a write that took forgets the page's choices though reads throw | `section-fold`: a write that takes while reads throw |
| N2 another tab's write keeps the page's choices | `section-fold`: another tab's write forgets the page's refused choices too |
| N3 the heading's marks keep a clock of their own | `inspector`: the Mail section starts one timer (after the strip's fix; it survived before) |
| N3b the rows keep a clock of their own (the review's case) | `inspector`: one clock near the held threshold, and the Mail section starts one timer |
| N4 `MailMarks` starts a timer though given a now | `mail-strip`: MailMarks given a now starts no timer; `inspector`: one timer |
| N5 held counted over the first four deliveries only | `mail-strip`: the marks read every delivery |
| N5b blocked read over the first four deliveries only | `mail-strip`: the marks read every delivery |
| N6 the card's sender not cut (`flex: none` again) | `mail-strip`: the card cuts its sender; `overview-card` in the browser: the long column card, both skins |
| N7 the card's artifact paths do not break | `mail-strip` (the same case); `overview-card`: the long column card, both skins (682 px sideways) |
| N8 the heading's marks are not drawn (`display: none`) | `overview-card`: the folded heading's mark, both skins |
| N9 the card's mail rows scroll in a 200 px box | `overview-card`: the long column card, both skins (the list stands under the 320 px floor) |
| N9b the same in a 400 px box | `overview-card`: the long column card, both skins ("no inner scroller": the rows list scrolls) |
| N10 the long card's loop opens one fold only | `overview-card`: the long column card, both skins ("nothing is left folded": 3 left) |

**The figures.** Re-measured at the round's code head on the same fixture, both skins and both palettes, at 390, 1100,
1440 and 1920, on arrival and open: all 32 views equal the wave's first measure (section 4). **The pictures:** none new;
the card's look changes only where a sender is longer than its room, which the figures' fixture has not.

**Evidence**, at the round's code head, each run through the supported runner with the local flag, one at a time:

| What | Result |
|---|---|
| The whole pwa suite | 756 files green, 25,126 cases, 2 skipped |
| Alone, section 8's 254 files (every changed suite, the readers of the card, the strips and the fold store, the design-system, boundary, hover and contrast guards, and the pwa tree scanners) | every file green, 12,333 cases. `docs-markdown` ended early once (exit 1, 25 of its 48 cases reported, no failed case printed; its log was overwritten by the next file's) and was green alone on the re-run, 48 cases; it is green in the whole suite above |
| Contrast, review-contrast, and the gate | green in both runs above; ALL 13224 PASS |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Alone, the server's guards, section 6's 80 files (`deviation-refs` against a fresh `origin/main`) | every file green, 2,812 cases, 3 skipped |
| Alone, browser files on this box's Chromium: `overview-card`, `overview-phone`, `helpers-rail`, `lanes-row`, `session-polish`, `instrument-desk` | every file green: 50, 18, 5, 89, 56, 33 |
| The docs guards over this note | `docs-scans` green; the note's commit carries the `Ledger-Edit` trailer, and the pull request's ledger-guard check is the arbiter |
| Mutants of the round's new guards | every one killed (the table above) |
| The merge probe against `main` at `a30607b232` | exit 0: no absorb |

## 10. Wave 223: the last review's carries (desktop polish wave 223)

Wave H merged with nothing blocking. Its last review left two test gaps, three small product items and some coverage, each
named by its finding there; the coordinator sent them back as wave 223. What changed:

- **T1, the forget after a write that took, with nobody mounted.** Fix round 2 gave the older case a mounted reader, so the
  other tab's event cleared the page's choices and the forget-after-write line was no longer what the case leaned on: fix
  round 1's M2 (section 8), that line dropped, survived again. The mounted case stays; a new one has no reader mounted: a write takes, another
  tab's word is set straight in storage (no event is heard), the next write of another section is refused, and the other
  tab's word holds.
- **T2, the chat strip's clock.** The strip given a now starts no timer (fix round 2), but nothing pinned the other half: a
  strip given none keeps its own. `mail-strip`'s new case gives a strip no now, fake timers and a delivery that crosses the
  held threshold between ticks: one timer starts, and at the next 30 s tick the head says "held 1". **The mirror**, the
  card's section handing its clock to the rail's strip too (`now={now}` whatever `fold` is), is pinned by `inspector`'s new
  "the rail's Mail section (no fold) leaves the strip its own clock: one timer": the section's own clock is idle without
  `fold`, so that mutant leaves no timer at all.
- **L3-1, a long sender beside its icon.** The card's sender had no width cap, so a sender wider than the row less the
  icon wrapped onto a line of its own below the icon. Measured red first in the browser, both skins at 1440: at 39
  characters (about the longest id in use) as well as at 90, the icon's middle stood 16 px above the sender's box. The
  card's sheet now caps the sender at the row less the icon's 16 px (written as `--sp-4`: `skin-axis-census` admits no
  pixel width in the sheet but the card's, and was red once on a `16px`) and the row's gap; the chat strip is unchanged and
  stays pinned as before. **One departure from the brief's measure:** "their boxes' tops agree within a pixel" does not
  hold on a row that is right, because the icon is centred on the line, so on one line its top stands 1.8 px from the
  sender's (measured, both skins, on the `coordinator` rows). The case asserts that the icon's middle lies inside the
  sender's box instead, for an 11-, a 39- and a 90-character sender, and the card still does not scroll sideways.
- **C4, another tab while reads throw.** The header's case (1) now holds against another tab too: while storage reads
  throw, a `storage` event (a write of the key or a clear) no longer forgets the page's choices, since storage's word
  cannot be read to follow and the choices are all there is.
- **L3-3, the clock on the render mail arrives in.** Reachable, and measured: the section's clock is idle while there is
  no mail, so after twenty minutes with none, the first commit that drew a delivery held as of now read the old tick and
  showed no held mark; the clock's effect marked it one commit later. A profiler in `inspector`'s new case reads that first
  commit. The section now hands the heading and the rows the later of its tick and this render's time, `ConflictChip`'s
  rule: one value per render, still one timer.
- **Coverage.** T3: the 1280 float case reads its own sideways scroll (0). T4: the folded Mail heading's parked mark
  multiplies the opacity of every box up to the root, and its ink is checked against the ground it is drawn on (the
  nearest box with a background), not its own transparent one. T5: the open strip stands round every row, top to bottom,
  so an inner cap that scrolls nothing is caught too. T7: the reads-throw case asserts its write was made and took. T6
  needs nothing.
- **The note.** The title-only carry is named by its slug, `mail-marks-title-only`, in sections 7 and 9, and section 4's
  cross-reference now points at section 8, where the cases are. **L3-2**, the cut sender's full id reachable by hover only
  (its `title`), stays carried with `mail-marks-title-only`: both are the same "explanation by `title` only" shape.
- **Pictures:** none. The card's look changes only on a row whose sender is longer than its room, where the sender is now
  cut beside the icon.

**Red first.** Each run and seen failing through the supported runner with the local flag before its fix: `section-fold`,
"while reads throw, another tab's event keeps the page's choices, so the visit still folds"; `inspector`, "the first
commit after mail arrives reads the current clock, not the idle clock's last tick"; and `overview-card` in the browser,
"a long column card, every fold open, …" in both skins (the 39- and 90-character rows apart from their icons). The new
cases for T1, T2 and its mirror guard code that was already right, so their proof is a mutant each.

Each mutant a single edit on a scratch clone at the wave's code head, each restored after its run:

| Mutant | Killed by |
|---|---|
| T1: the forget after a write that took dropped | `section-fold`: a write that took forgets the page's choices with no reader mounted |
| C4: another tab's event forgets the page's choices while reads throw | `section-fold`: while reads throw, another tab's event keeps the page's choices |
| T2: the strip's clock idle when given no now | `mail-strip`: MailStrip given no now keeps its own clock |
| T2's mirror: the section hands its clock to the strip whatever `fold` is | `inspector`: the rail's Mail section leaves the strip its own clock |
| L3-3: the section reads its tick alone | `inspector`: the first commit after mail arrives reads the current clock |
| L3-1: the sender's cap dropped | `overview-card` in the browser: the long column card, both skins (the 39- and 90-character rows apart) |
| T3: the card's artifact paths do not break | `overview-card`: the tall float, both skins ("the float does not scroll sideways": 658 px) |
| T4: the heading's marks container at opacity 0 | `overview-card`: the folded heading's mark, both skins ("seen through every container") |
| T5: the card's strip capped at 400 px, overflow hidden | `overview-card`: the long column card, both skins ("stands round every row") |

**Evidence**, at the wave's code head, each file alone through the supported runner with the local flag:

| What | Result |
|---|---|
| The changed suites and every pwa reader of the card's sections, the strip, the clock and the fold store, with the design-system, boundary, hover, shape, skin-axis and contrast guards, 34 files | every file green, 2,088 cases, 2 skipped. `skin-axis-census` was red once, on the cap's first `16px` (above); `plain-words` loads the server's parser and ran once a server install was in place |
| Contrast and review-contrast | 383, 7 green |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| The server's `growth-check`, `growth-caps` and `single-definition/` | 63 (3 skipped), 12, and 57 files 1,794: green |
| Alone, browser files on this box's Chromium: `overview-card`, `overview-phone`, `helpers-rail`, `lanes-row`, `session-polish`, `instrument-desk` | every file green: 50, 18, 5, 89, 56, 33 |
| The docs guards over this note | `docs-scans` 199 green; the note's commit carries the `Ledger-Edit` trailer, and the pull request's ledger-guard check is the arbiter |
| Mutants of the wave's guards | 9 of 9 killed (the table above) |
| The merge probe against `main` at `9578a68786`, before the push | exit 0: no absorb |

## 11. Wave 224: the wave 223 review's carries (desktop polish wave 224)

Wave 223 merged with nothing blocking. Its review left seven minor findings, N1 to N7; the coordinator ruled N6 (the
card's mail row is one line for any sender) and sent them all back as wave 224. What changed:

- **N1, another tab's event heard while reads throw.** Wave 223's guard (C4) returned before clearing anything, so the
  event was lost twice over: the refused-write flag stayed set, and the page's kept choices outlived the other tab's word.
  Once reads recovered, the page's older choice read over that word, and a later refused write laid it back again. The
  fold store now clears the flag whatever the read answers and remembers that an event was heard; the first read that
  works forgets the page's choices, so the other tab's word reads. While reads still throw nothing changes, and C4's case
  stays green. Two new `section-fold` cases recover reads after the event, each red first. In the first, a write was
  refused before reads threw; in the second, a write took while reads threw. Each then checks the other tab's word, and
  checks it again after a later refused write. One edge is said in the code: a choice this page's write refused after
  the event, before reads recover, is forgotten with the older ones, and storage's word wins.
- **N6, one line for any sender (the coordinator's ruling).** At the whole-row cap a long sender filled line 1, and the
  kind and the subject dropped to line 2. The card's sheet now caps the sender at half the row less the icon and the gap,
  `calc((100% - var(--sp-4) - var(--sp-2)) / 2)`, from the spacing scale with no pixel width, so the kind and the start of
  the subject keep the other half; a short sender is narrower than the cap and unchanged, and the chat strip is untouched.
  Red first in the browser, both skins, in the column at 1440 and in the float at 1280: for the 39- and 90-character
  senders the icon's middle stood 22.8 px above the kind's box and 17.8 px above the subject's.
- **N5, the float measured too.** The long-card row read is now one function, `rowLines`, read by the column case at
  1440 and the float case at 1280. For each sender it checks that the icon's middle lies inside the sender's, the kind's
  and the subject's boxes (wave 223's measure, extended).
- **N2, a pin that runs on a pull request.** A new `mail-strip` text pin checks that the card's sender rule carries the
  half cap, and that no rule of the chat strip's sheet naming the sender carries a `max-width`. The browser case is still
  the arbiter of the row as drawn; it runs for real only in the merge queue.
- **N3, T4's ground.** The ground walk now starts at the mark's parent, and the comment says why: the mark's own
  background, its `--bg-surface` chip, is what `inked` already reads. A mutant for `color: transparent` on the mark is in
  the table below.
- **N4, T5's clip.** The long column case also reads every element from the Mail section's body down to the strip: none
  may have a `max-height` with an overflow other than visible. A box's bounds ignore a clip, so `stripHolds` could not see
  a clip above the strip.
- **N7.** The fold store's header paragraph is reflowed to its width and now names the remembered event.
- **Carried.** L3-2, the cut sender's full id reachable by hover only (its `title`), stays carried with
  `mail-marks-title-only`.
- **Pictures**, both skins at 1440, the long card's Mail section open, under the worker's temp root and never committed:
  each row is one line, with the 39- and 90-character senders cut beside their icons, then the kind and the start of the
  subject.

Each mutant a single edit on a scratch clone at the wave's code head, each restored after its run:

| Mutant | Killed by |
|---|---|
| N1: the remembered event's forget dropped (the review's surviving mutant: the flag cleared, the choices kept) | `section-fold`: both recovery cases |
| N1: the event while reads throw not remembered | `section-fold`: both recovery cases |
| N1: wave 223's guard as it was (nothing cleared, nothing remembered) | `section-fold`: both recovery cases |
| N1: the refused flag not cleared on the event | survives, an equivalent mutant: every path that refills the page's choices is a write, which sets the flag afresh, and the forget at the first readable read empties them first, so the stale flag lays nothing over storage. Kept, as the brief asks, so the flag never outlives the event that made it stale |
| N6: the sender cap back at the whole row | `overview-card` in the browser: the long column card and the tall float, both skins (the 39- and 90-character rows' kind and subject off the icon's line); `mail-strip`: the card's cap pin |
| N2: a `max-width` on the chat strip's sender | `mail-strip`: the chat strip's sender has no cap |
| N3: `color: transparent` on the parked mark | `overview-card`: the folded heading's mark, both skins (`onGround`) |
| N4: a `max-height` with `overflow: hidden` on the Mail section's body | `overview-card`: the long column card, both skins ("nothing from the Mail section's body down to the strip clips it"); `stripHolds` stayed green, as the review measured |

**Evidence**, at the wave's code head, each file alone through the supported runner with the local flag:

| What | Result |
|---|---|
| The changed suites and every pwa reader of the card, the strip and the fold store, with the storage-key census, design-system and ui-package boundary, hover-states, shape, skin-axis and contrast guards, 41 files | every file green, 1,854 cases |
| Contrast and review-contrast | 383, 7 green |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| The server's `growth-check`, `growth-caps` and `single-definition/` | 63 (3 skipped), 12, and 58 files 1,803: green |
| Alone, browser files on this box's Chromium: `overview-card`, `overview-phone`, `helpers-rail`, `lanes-row`, `session-polish`, `instrument-desk` | every file green: 50, 18, 5, 89, 56, 33 |
| The docs guards over this note | `docs-scans` 199 green; the note's commit carries the `Ledger-Edit` trailer, and the pull request's ledger-guard check is the arbiter |
| Mutants of the wave's guards | 7 of 8 killed, 1 equivalent (the table above) |
| The merge probe against `main` at `eb1fd7e98a`, before the push | exit 0: no absorb |

## 12. Wave 225: the wave 224 review's carries (desktop polish wave 225)

Wave 224 merged with nothing blocking. Its review (review 4746) left nine minor findings, F1 to F9; the coordinator ruled
F1 and F5 to be fixed and sent them all back as wave 225. What changed:

- **F1, the forget at recovery and the first click.** The first read that works after another tab's event (heard while
  reads threw) forgets the page's older choice inside a read, and nothing told the sections already drawn: a mounted
  section kept drawing the older choice, and its toggle read the fresh value and wrote its opposite, which was what it
  already drew, so the first click did nothing. **Both fixes, not one of them.** The forget now schedules one notify, a
  microtask after the read (never synchronously inside a snapshot read), so every drawn section redraws the other tab's
  word. And the toggle flips the value its section DREW. The notify alone cannot cure the click: when nothing reads
  between the recovery and the click, the click itself is the first read that works, so the forget runs inside it and
  a toggle that reads afresh still writes what is drawn. The flip alone cannot cure the drawing: a section that is not
  clicked keeps the older choice until something else redraws it. Two `section-fold` cases, red first: one reads after
  the recovery and checks the mounted reader draws the other tab's word, then one click folds it; one clicks with no
  read in between and checks the click changes what is drawn.
- **F2, forget only what pre-dates the event.** The store now remembers at the event which sections had a page choice
  then, and the first read that works forgets only those. A toggle made after the event keeps its key, and a section
  chosen before the event and again after it counts as chosen after. The twin: while reads still throw and such an event
  waits, a toggle is **held, not written**. The folds in force are then only this page's, and storage's word cannot be
  read to merge with, so a write would store the page's older choices over the other tab's word for keys this page did
  not choose since. The held choice reads over storage once reads recover, and the next write that can read storage
  stores it. Both shapes are named in the header's case (1). Two cases, red first, one for each shape.
- **F9, the event heard with nothing mounted.** The `storage` listener was added per subscriber, so with no section
  mounted the event was lost, and the next mount laid an older refused choice over the newer word. It is now one listener,
  added with the first subscribe and kept for the page's life (the test reset keeps it too, as a page does). One case,
  red first: a reader mounted and unmounted, a refused toggle, the other tab's event with nothing mounted, then a mount
  draws the other tab's word.
- **A case the mutants asked for.** Dropping the line that clears the waiting mark on an event heard while reads WORK
  survived the first run, and it is not equivalent: it holds a later write for an event the page has already followed.
  A new case kills it: an event heard while reads throw, then one heard while they work, then a toggle while reads throw
  makes its write.
- **F5, the cut sender keeps the end that tells ids apart (the coordinator's ruling).** In the card only, a sender is
  drawn as its head and its end, the id split once: the end is the last hyphen-separated segment with its hyphen when that
  segment is at most 12 characters, else the id's last 12 characters; the head takes the card's ellipsis and the end stays
  whole (`flex: none`). The ruling said about 10; 12 keeps the fleet's longest role word, `coordinator` (11), whole. So
  `lane-a-project-a-…-coordinator` and `…-reviewer` read differently at the half cap: in the pictures the column draws
  `lane… -coordinator` and `lane-a-… -reviewer`. The half cap and the one-line row are kept. A short sender looks as it
  did, and an id with no such end is one part. The text a screen reader reads is the two parts' text, the whole id once,
  with nothing hidden or labelled beside it; the row's `title` still names it whole. The chat strip's sender is one text,
  as it was. Red first in the browser, both skins, the column at 1440 and the float at 1280: the pair answered
  `54: no end kept` and `51: no end kept`. A `mail-strip` case pins the parts, the id once and the chat strip's one text.
- **F4, `rowLines` reads widths too.** Each row's subject must draw at least 3em, and a sender of 11 characters or fewer
  must be uncut (no part of it scrolls wider than it stands). The review's mutant, the cap at a sixth of the row, now reds
  the browser case (`11: a short sender cut`), not only the text pin.
- **F3, the clip read walks to the card.** It goes from the strip up to the card (the card excluded, which scrolls as a
  whole) and measures a clip directly: an overflow other than visible with a scroll height more than a pixel above the
  client height. The review's mutant, a clip on the Mail section element, now reds it.
- **F6, the chat strip's pin.** It drops every comment before splitting selectors on commas, as the card's pin splits
  them, and refuses `max-inline-size`, `width` and `flex-basis` beside `max-width` on any rule naming the chat strip's
  sender.
- **F7, T4's ink and chip.** The folded heading's parked mark is read against its own chip (`inkOnChip`: the chip and the
  ink opaque, at alpha above 0.5, and different) and the chip against the ground round it (`chipOnGround`). The
  failure message names the three colours. In the refined skin they are `rgb(242, 184, 75)` on `rgb(20, 23, 21)` on
  `rgb(11, 13, 12)`.
- **F8, the review's two surviving mutants, in the table below as equivalent**, with the review's reasons. Both name
  wave 224's flag, which this wave replaced with the waiting mark; the same two lines in the new code are in the table too.
- **Carried.** L3-2 (`mail-marks-title-only`): a cut sender's full id is reachable by hover only (its `title`) and by a
  screen reader (its text). Since this wave the cut is in the middle: the head is cut and the end that tells ids apart
  shows, so what is hidden is the shared prefix.
- **Pictures**, under the worker's temp root and never committed: the long card with every fold open in the column at
  1440, refined and instrument, and the tall float at 1280, both skins, each with its Mail section alone. Each row is one
  line; the pair reads by its end, the 39- and 90-character senders keep `-id` and `-today`, and the 11-character rows are
  unchanged.

Each mutant a single edit on a scratch clone at the wave's code head, each run alone and restored, the clone clean after:

| Mutant | Killed by |
|---|---|
| F1: the forget's notify dropped | `section-fold`: "reads recover after the event: a mounted reader is told…" (the reader drew `true`) |
| F1: the toggle reads the store afresh instead of the value drawn | `section-fold`: "…the first read that works is the click itself…" (the click left `true`) |
| F2: the forget takes every page choice, not only those before the event | `section-fold`: both F2 cases |
| F2: the write after the event not held while reads throw | `section-fold`: the twin (storage ended `{ tasks: 'folded', session: 'folded' }`) |
| F2: a section chosen again after the event not taken out of the mark | `section-fold`: the first F2 case ("a choice made again after the event") |
| F9: the listener removed with the last subscriber | `section-fold`: the F9 case (the mount drew the older refused choice) |
| The mark not cleared by an event heard while reads work | `section-fold`: "an event heard while reads work clears the mark…" (no write made) |
| The test reset does not clear the mark | killed since wave 226: `section-fold`: "the test reset clears the waiting mark…" (no write made). Wave 225 recorded it as equivalent, and its reason was wrong (review 4768 F3): it is equivalent for production only, which never calls the reset, and the reset is every case's only isolation from the mark a case leaves set, so under a shuffled order (seed 2) it already failed a case. See section 13 |
| Review 4746's first survivor: the flag not cleared in the event's readable branch (wave 224's code) | equivalent, the review's reason: the event's notify makes React read the snapshot at once, which cleared the flag itself |
| Review 4746's second survivor: the flag's clear dropped from the reset (wave 224's code) | equivalent, the review's reason: test isolation only |
| F5: the card draws its sender as one text | `mail-strip`: "rowsOnly draws a sender as its head and its end…"; `overview-card` in the browser, red first above |
| F5: the end shrinks and clips like the head | `overview-card`: the column and the float, both skins (`54: end cut`, `51: end cut`) |
| F4: the cap at a sixth of the row (the review's) | `overview-card`: the column and the float, both skins (`11: a short sender cut`) |
| F3: `max-height: 120px; overflow: hidden` on the Mail section element (the review's) | `overview-card`: the long column card, both skins ("nothing from the strip up to the card clips it") |
| F6: `max-inline-size` on the chat strip's sender | `mail-strip`: the chat strip's sender has no cap |
| F6: `width` on the chat strip's sender | `mail-strip`: the same |
| F6: `flex-basis` on a comma list naming the chat strip's sender, a comment between its selectors | `mail-strip`: the same (the old pin's cut at the last comment dropped that sender selector) |
| F7: the parked mark's chip see-through | `overview-card`: the folded heading's mark, both skins (`inkOnChip`) |
| F7: the parked mark's ink at alpha 0.3 | `overview-card`: the same |

**Evidence**, at the wave's code head, each file alone through the supported runner with the local flag:

| What | Result |
|---|---|
| The changed suites and every pwa reader of the card, the strip and the fold store, with the storage-key census, design-system and ui-package boundary, ui-package names, hover-states, shape, skin-axis and contrast guards, 34 files | every file green, 1,399 cases (2 skipped) |
| Contrast and review-contrast | 383, 7 green |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Alone, browser files on this box's Chromium: `overview-card`, `overview-phone`, `helpers-rail`, `lanes-row`, `session-polish`, `instrument-desk` | every file green: 50, 18, 5, 89, 56, 33 |
| The server's `growth-check`, `growth-caps`, `single-definition/` and `deviation-refs`, after one fetch of `main` | 63 (3 skipped), 12, 58 files 1,803, and 35: green |
| The docs guards over this note | `docs-scans` 199 and `docs-truth` 113 green; the note's commit carries the `Ledger-Edit` trailer, and the pull request's ledger-guard check is the arbiter |
| Mutants of the wave's guards | 16 of 17 killed at wave 225, and the 17th killed by wave 226's case (it was recorded here as equivalent, wrongly); with the review's 2 survivors recorded as equivalent (the table above) |
| The merge probe against `main` at `a634f462b8`, before the push | exit 0: no absorb |

## 13. Wave 226: the wave 225 review's carries (desktop polish wave 226)

Wave 225 merged with nothing blocking. Its review (review 4768) left six findings, F1 to F6, every one minor or a nit;
the coordinator ruled F1 to be fixed and F5 to be carried with a header sentence, and sent them all back as wave 226.
This is the chain's last wave: the card's later minor findings go to a ticket, not another wave. What changed:

- **F1, a cut sender reads as one whole id (the coordinator's ruling: fix it).** Wave 225 drew the card's sender as two
  flex items, its head and its end. The browser makes a flex item a block, so the sender's rendered text, a copy and a
  selection of it had a line break inside the id (`lane-a-project-a-the-shared-session-prefix` then `-coordinator`), and
  a triple-click selected the end only. Section 12 said the text a screen reader reads is the whole id once: that held
  for the text content and for "no duplicated name", not for the rendered text, a copy or a selection. Now the sender is a
  block that clips, its head an inline block that takes the ellipsis and its end an inline block, so nothing between the
  two parts is a block. Inline, nothing shrinks the head by the width the end takes, so that width has to be known. A
  reserve in `ch` was measured and is too wide: at 13 px semibold Geist, `-coordinator` draws 79 px where 12ch is 108 px,
  which at the 1440 column's half cap (118 px) would leave the head about 10 px and a gap of about 29 px before the end.
  A smaller unit per character is too narrow for wide letters (`-mmmmmmmmmmm` draws 137 px). So `CardSender` measures the
  end's computed width (not its box, which the card's opening transform would scale) when it draws, and again whenever
  the end's size changes (its font loading), and publishes it on the sender as `--mail-strip-from-end`; the card's sheet
  declares it `0px` (before a measure, and for a sender of one part) and caps the head at the sender less it. Red first
  in the browser, both skins, the column at 1440 and the float at 1280: all four cases answered, for every split sender,
  an `innerText` and a selection with a line break inside the id (`54: innerText "…-prefix\n-coordinator"`). The half
  cap, the one-line row, the kept end, the short sender shown once and the pair's ends whole and different still hold
  (the same cases). One new fixture row, `lane-a-reviewer` (15 characters), has an end and fits the half cap: its head is
  drawn uncut beside its end, so a measure that cut more than it must reds (the mutants below). The code comment and the
  `mail-strip` case's name now say what each measures: the text content in jsdom, the rendered text and the selection in
  the browser (`overview-card`'s `senderText`).
- **F5, the held toggle (the coordinator's ruling: carry, with the header sentence).** `sectionFold.ts`'s header now says
  that a toggle held while reads throw and another tab's event waits lives in this page's memory only, until the next
  toggle of any section writes it with the folds in force, and that a reload or a close before that drops it; and that
  the refused flag (`writeRefused`) now means "the page's choices override storage": a refused write, or a held toggle.
  No behaviour change.
- **F2, the chat strip's no-width-cap pin reads innermost rules.** It takes every innermost block of the comment-stripped
  sheet, each selector the text since the brace before it, so a sender cap inside `@media`, `@supports`, `@container` or
  a nested block, or first inside the `@layer` wrapper, is read with its own selector, not the at-rule's. It refuses
  `inline-size` and the `flex` shorthand too.
- **F4, T4's `alpha`.** It takes an alpha only from the fourth value of `rgba(` or the value after a `/`; an opaque
  `rgb()` reads 1, never its blue channel. The comment says so. Checked with the helper alone on `rgb(242, 184, 75)` and
  `rgb(255, 255, 0)` (1, 1), `rgba(0, 0, 0, 0)` (0), `rgba(20, 23, 21, 0.3)` (0.3) and `color(srgb 1 0 0 / 0.5)` (0.5).
- **F3, the test reset's mutant: the case, not the rewording.** A `section-fold` case leaves the waiting mark set (an
  event heard while reads throw), calls the test reset and expects a write while reads throw. A reset that kept the mark
  now reds in file order, not only under a shuffled one; section 12's row and tally say it is killed.
- **F6, the end's bound.** A `mail-strip` case with a 12-character last segment (kept whole with its hyphen) and a
  13-character one (the id's last 12), an id longer than 12 with no hyphen (split by the last-12 rule) and one of 12 with
  none (one part). The component's comment says an id longer than 12 with no hyphen is split by that rule, and the
  stylesheet's comment names it too.
- **Carried.** L3-2 (`mail-marks-title-only`): a cut sender's full id is reachable by hover only (its `title`), by a
  screen reader (its text), and now by a copy or a selection of the sender too. No screen reader was run; the review
  noted that an accessibility snapshot may still put a space between two inline parts.
- **Pictures**, under the worker's temp root and never committed: the long card with its Mail section open in the column
  at 1440, refined and instrument, and the tall float at 1280, both skins, each with its Mail section alone.

Each mutant a single edit on a scratch clone at the wave's code head, each run alone and restored, the clone clean after:

| Mutant | Killed by |
|---|---|
| F1: the sender drawn as flex again (`display: flex`) | `overview-card`: the column and the float, both skins (`senderText`: a line break inside each split id, rendered and selected) |
| F1: the head not capped by the end (`max-width: 100%`) | `overview-card`: the column and the float, both skins (`54: end cut`, `51: end cut`) |
| F1: the end's width never published (`CardSender`'s measure a no-op) | `overview-card`: the same (`54: end cut`, `51: end cut`) |
| F1: the head capped a pixel short of the measure | `overview-card`: the column and the float, both skins (`11: a short sender cut`) |
| F2: a sender cap inside `@media` in the chat strip's sheet | `mail-strip`: the chat strip's sender has no cap |
| F2: a sender cap as the first rule inside the `@layer` wrapper | `mail-strip`: the same |
| F2: `inline-size` on the chat strip's sender | `mail-strip`: the same |
| F2: `flex: 0 0 10em` on the chat strip's sender | `mail-strip`: the same |
| F3: the test reset does not clear the mark | `section-fold`: "the test reset clears the waiting mark…" (no write made), in file order |
| F6: the end's bound `<=` made `<` | `mail-strip`: "rowsOnly keeps a 12-character last segment whole…" |

**Evidence**, at the wave's code head, each file alone through the supported runner with the local flag:

| What | Result |
|---|---|
| The changed suites and every pwa reader of the card, the strip and the fold store, with the storage-key census, design-system and ui-package boundary, ui-package names, hover-states, shape, control, tap-target, custom-property, skin-axis and contrast guards, 25 files | every file green, 1,037 cases |
| Contrast and review-contrast | 383, 7 green |
| `section-fold` under a shuffled order, seed 2 | 22 green |
| The pwa type check (src, test and browser) and the ui type check | clean, clean |
| Alone, browser files on this box's Chromium: `overview-card`, `overview-phone`, `helpers-rail`, `lanes-row`, `session-polish`, `instrument-desk` | every file green: 50, 18, 5, 89, 56, 33 |
| The server's `growth-check`, `growth-caps`, `single-definition/` and `deviation-refs`, after one fetch of `main` | 63 (3 skipped), 12 and 35 green; `single-definition/` 56 of 58 files green, its two tree scanners (`advance-switches`, `docs-ring`) timing out at the 20 s bound under a load of about 20 and green alone with a 90 s bound (53 and 84); the wave changes no server file |
| The docs guards over this note | `docs-scans` 199 and `docs-truth` 113 green; the note's commit carries the `Ledger-Edit` trailer, and the pull request's ledger-guard check is the arbiter |
| Mutants of the wave's guards | 10 of 10 killed (the table above) |
| The merge probe against `main` at `2d3b20f98c`, before the push | exit 0: no absorb |
