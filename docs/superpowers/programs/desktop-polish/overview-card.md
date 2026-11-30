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
session opens the card afresh because the card is keyed by the id itself (the App also keys the screen); a placement
change (column to float) takes the new placement's opening rule; the Overview button shows its glyph alone below 1280, as
the Goals door does.

## 2. Red first, and the mutants

Red first, measured: B0's cases against the code before their fix: F1 "Mail hands MailStrip every delivery and folds
nothing…" (`expected '5' to be '8'`), F4 "Helpers' "not known" notes count only the rows drawn while folded…" (`… to
contain 'tokens not known for 5 workflows'`), F3 by the type check (`TS2724: no exported member 'SessionChipKind'`). The
decider's suite against no module (fails to resolve). B2 to B4's tests at the head over the source as it stood before B2
(`9ca5a43752`, B2 to B4's added files removed), in a scratch clone: 11 cases red, among them `command-registry` (2),
`control-census` (2), `helpers-section` "at a desk, in either skin, the column draws no Helpers strip…", `inspector` (5:
the rail cases and "at a desk the task and mail strips are not in the column…"), `target-slot`, and `skin-switch` "a folded
column stays folded across a switch…" (`open to begin with: expected null to be 'true'`); `overview-card` and
`skin-axis-census` red at load. The B2 to B4 cases were written after their code was drafted and before it was run, so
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
  the header still drew every fact, so the worktrees section and its controls were on the page twice (measured:
  `session-panel-words` 8 red, `delegation-rows` 20 red). Until wave D the card passes `details={false}` to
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
| The first whole pwa suite after the implementation | `14666d9395` | **red**: 2 of 24,203 cases (2 skipped), `css-vars` ("leaves nothing unresolved"; "and reds on the exact defect…"): `--session-head-h` read in `overview.css` with no stylesheet defining it. Fixed: the pane defines its default |
| The whole pwa suite (717 files, in two halves) | `548027a46a` | 24,188 green, 2 skipped |
| Every pwa suite this wave adds or changes, and every one that reads the inspector, the rail, `data-inspector`, the strips, the command registry or the session screen (91 files, found as text across `pwa/test`) | `14666d9395` | 3,632 green, no type errors |
| The pwa suites that read `chat.css` or the keycap words (36 files, contrast and the control census among them) | `8dc7a83dc0` | 1,929 green |
| The pwa tree scanners and censuses (32 files: control, literal, role, shape, skin-axis, css-vars, w7 single readers, docs scans…), contrast and review contrast | `14666d9395` (inside the whole run above) | green but `css-vars` (above) |
| The pwa type check | `7b11b97dac` | clean |
| The server's ring guards (`server/test/rings`), growth, anchors, citations, D-TBD, ownership, single-definition, deviation refs | `548027a46a` | 74 files, 2,051 green, 3 skipped |
| The wave's browser files, on this box's Chromium: `overview-card` (new), `helpers-rail`, `chat-width`, `session-panel-words`, `delegation-rows` | `14666d9395` | 175 green |
| More browser files that read the chat, the strips or the header: `goals-door-height`, `instrument-desk`, `lanes-row`, `session-header` | after their edits (`7b11b97dac`) | 29, 33, the ring cases and 76 green |
| Other browser files that read the chat or the strips (`console-spacing`, `archive-claims-sheet`, `chat-foot`, `compaction-fold`, `ask-inline`, `frame-cost`, `one-waiting-page`, `refusal-copy`, `session-timers`, `chat-history`, `role-fact`, `tool-activity`, `instrument-group-seen`, `mail-rows`, `tool-well-colour`, `tool-group-fit`, `sheet-stack-hide`) | `14666d9395` | green |
| The merge of `main` (`5cb276566c`, Flows #3904: the probe exited 1 on `command-registry.test.ts`'s rank rows, resolved by keeping both): the pwa type check, `command-registry`, `command-layer`, `control-census`, `contrast`, `overview-card`, `skin-switch`, `inspector` and the 28 pwa test files `main` changed | the merge commit | clean; 29 files, 949 green |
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
  retire `browser/goals-door-height.browser.test.ts` (Instrument 1200 is out of its `EQUAL_WIDTHS` until then).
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
