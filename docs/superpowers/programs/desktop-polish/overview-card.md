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
