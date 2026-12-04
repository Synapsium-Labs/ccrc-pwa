# Desktop polish wave 231: the overview card loses Routing and Lane, gains Worktrees, and Tasks follow the work

The task note for wave 231, written by its worker for the coordinator to fold into the ledger. The spec is §2.8 of
`2026-11-29-session-overview-card-design.md`, with §2.3 and §2.7. Each claim says whether it was **measured** (read on the
tree, in a real Chrome or in a test run by this wave) or **inferred**.

## 1. What was built

| Item | Where | Basis |
|---|---|---|
| 1. Routing leaves the card as a section. Its words ride the Session chips: `routingLine(…).chipMarks` (one reader) gives each chip's pending mark, and `SessionScreen` hands them to the header view (`sessionHeaderView({ marks })`) | `pwa/src/session/routingLine.ts`, `sessionHeaderView.ts`, `SessionHeader.tsx`, `pwa/src/screens/SessionScreen.tsx`; `RoutingSection.tsx` deleted | Measured: the inspector, session pickers and routing line suites |
| 2. Lane leaves the card as a section. Its meter goes under the lane chip in Session through the same meter row component (`AccountMeterRow`), in a new `LaneMeter` | `pwa/src/inspector/LaneMeter.tsx`, `SessionSection.tsx`; `LaneSection.tsx` deleted | Measured: the overview sections and lane order suites |
| 3. Worktrees is its own section, right after Session, folded by default, its pill the count. One row each: an icon, the short name cut with an ellipsis, the full path on hover and in the accessible name, and the same Keep worktree and delegation-state controls at the row's end, drawn small (the coarse pointer keeps the 44 px floor). Four rows, then See all | `pwa/src/inspector/WorktreesSection.tsx`, `pwa/src/session/SessionWorktrees.tsx`, `overviewWords.ts` (`worktreeShortName`), `overview.css` | Measured: the worktrees suites (jsdom) and the delegation and session panel browser suites |
| 4. Tasks follow the work: the card's list in number order, folded to a window of the three tasks before the running one, the running one and the two after it, a "…" row for each run of tasks left out (read with how many), and the pill "25 / 50" | `pwa/src/inspector/TasksSection.tsx`, `overviewWords.ts` (`taskWindow`, `tasksByNumber`, `taskGapWords`), `InspectorSection.tsx` (the pill takes a string) | Measured: the overview words and overview card suites, the card browser suite |
| Carry G1. The PR sheet opened from the card's Check or Retry door gives the focus back to a door that survives: `SessionFlows` keeps the section the sheet was opened from, and on a close that left the focus on the body (or on the closing panel) it puts it on that section's PR door as it stands now, else (the section went with its door) on the card | `pwa/src/session/SessionFlows.tsx` | Measured: a new jsdom suite, red first (focus on the body) |
| Carry G4. The header title's hit area on a touch screen grows, not the drawn header: equal padding and negative margin on the heading and on the button, 4 px up (the row gap to the doors row) and 12 px down (into the header's bottom padding) | `pwa/src/session/chat.css` (the conversation wave's claim: a peer packet first, answered yes) | Measured: a new browser case at 390, red first, in both skins and palettes |

The fold defaults are those of §2.7 with Routing and Lane gone: Worktrees, Mail and Helpers folded, the rest open. A stored
fold for a removed section is dropped by `parseSectionFolds`, never an error (measured: the overview words suite reads a
stored `routing` and `lane` fold to nothing).

## 2. Nothing Routing drew is lost

Measured on the tree: every word the Routing section drew has a home on the Session chips.

| Routing drew | Now |
|---|---|
| "Runs <model>" | the model chip's text |
| "on <lane>" | the lane chip |
| the effort | the effort chip's text |
| "asked <class>", "asked effort <x>" | each chip's pending mark (`chipMarks`); both fields are marked, where the header used to mark one |
| "model set by the lane", "set by the lane", "routing could not be read" | the chip's mark, by the same words |
| its doors' names ("Model: …, change", "Effort: …, change") | the Session chips' accessible names, with the mark's words |
| the lane's meter (the Lane section) | `LaneMeter`, under the chips, through `AccountMeterRow` |

## 3. Decisions and departures, named by slug

- `mark-says-the-record`: a chip's pending mark says the routing record's words ("asked Opus class", "set by the lane"), not
  the bare "queued" it said before. The words are the Routing section's; they now sit where the eye goes.
- `tasks-by-number`: the card lists tasks in their number order, the order the window reads "before" and "after" in; the
  brief's "the terminal's order" is read as the list's number. The suites' strip keeps its status order.
- `worktree-words-in-the-name`: a row draws its icon, short name and controls only. Every other word the old row drew (what
  made it, its full path, `via` its worker, its disposition, the other project whose code it is, the `inferred` and Bash
  call chips) is its hover title and its accessible name, and plain words a screen reader reads in the row; none is lost,
  and none is drawn.
- `name-keeps-eight-characters`: in a real Chrome the three controls of a raw worktree squeezed the short name to 2 px in
  the 320 px column. The name keeps `min(8ch, 100%)` and the controls drop under it, still at the row's end
  (`margin-inline-start: auto`). Measured red first in the delegation browser suite.
- `inks-beside-their-grounds`: the contrast suite's uncovered census was red on the four new worktree rules (an ink on no
  ground they named). As the card's section labels do, the row and the presence line declare their ink beside the page's
  ground and, in the phone sheet, the sheet's; the icon and the name are measured on their row. The gate reads ALL PASS.
- `worktree-clock-is-the-facts`: the rows read `facts.now` as their clock, the header view's own.
- `worktree-leaves-to-the-card`: when the last worktree leaves while one of its controls holds the focus, the section goes
  with it and the card takes the focus (it was the details region, which no longer holds worktrees).
- `dead-chat-worktree-rules-kept`: `chat.css`'s `.chat-facts .sess-worktrees` rules no longer match anything (the rows left
  the details region). They and the stylesheet suite's pin on them (held by the sidebar wave) are left for a follow-up, so
  this wave touches no third claimed file. Inferred harmless: nothing draws under `.chat-facts .sess-worktrees`.
- `census-entries`: the control census drops the Routing section's chips and corrects the title button's reason (it stays
  UNDER: drawn about 19 px, its hit area about 35 px on a coarse pointer). The history wave holds that file: a peer packet
  first, answered yes.

## 4. Mutants

Measured on a scratch clone of the branch, one mutant at a time, its suite run alone through the supported runner; a kill is
a failed test, never a suite that ran nothing. Every mutant is killed. Four survived a first pass, and each was answered:
T3 had been run against the wrong suite (the inspector suite's 50-task case kills it); W2 and R4 were real gaps, closed by
a programme in the worktrees case and a read of the model chip's accessible name; and two G1 mutants (the section-heading
fallback, the opener-still-connected guard) survived because no page can reach those branches, so they were removed (a PR
section is drawn only with its PR door, and the sheet itself gives the focus back to an opener still on the page).

| Id | Mutant | Killed by |
|---|---|---|
| T1 | the window shows two tasks before the running one, not three | `overview-words.test.ts` (7 failed) |
| T2 | with none running, the window anchors at the first task, not the first unfinished one | `overview-words.test.ts` (2 failed) |
| T3 | the card lists tasks in the strip's status order, not by number | `inspector.test.tsx` (3 failed) |
| R1 | the model chip's mark is dropped | `inspector.test.tsx` (2 failed) |
| R2 | the effort chip's mark is dropped | `session-pickers.test.tsx` (1 failed) |
| R3 | the session screen hands the header no marks | `inspector.test.tsx` (2 failed) |
| R4 | a chip's accessible name leaves out the mark's words | `inspector.test.tsx` (1 failed) |
| L1 | the lane meter is not drawn in Session | `overview-sections.test.tsx` (2 failed) |
| W1 | the Worktrees section is not drawn | `overview-worktrees.test.tsx` (6 failed) |
| W2 | Worktrees drawn after Programme | `overview-worktrees.test.tsx` (1 failed) |
| W3 | Worktrees open by default | `overview-worktrees.test.tsx` (6 failed) |
| W4 | every row drawn, no See all | `overview-worktrees.test.tsx` (1 failed) |
| W5 | a row without its accessible name | `overview-worktrees.test.tsx` (1 failed) |
| W6 | the short name is the whole path | `overview-worktrees.test.tsx` (3 failed) |
| W7 | a leaving row's focus skips the heading for the card | `overview-worktrees.test.tsx` (1 failed) |
| W8 | the short name has no eight-character floor | `overview-worktrees.test.tsx` (1 failed) |
| W9 | a phone's worktree controls lose the tap floor | `overview-worktrees.test.tsx` (1 failed) |
| W10 | a worktree counts as a detail fact again | `header-details-facts.test.tsx` (2 failed) |
| G1a | the close puts the focus nowhere | `pr-sheet-return.test.tsx` (2 failed) |
| G1b | the section's PR door is not sought | `pr-sheet-return.test.tsx` (1 failed) |
| G1c | the closing panel counts as a placed focus | `pr-sheet-return.test.tsx` (2 failed) |

Three changes were measured red first in a real Chrome or by the gate rather than by a scratch mutant: G4's rule (the new
browser case red at 18.75 px in all four views before the rule), the short name's floor (the delegation browser suite red
at 2 px before it) and the worktree inks (the contrast suite's uncovered census red on the four rules before them).

## 5. Evidence

Each suite alone through the supported runner with the local flag, `--maxWorkers=2`, in the foreground.

- **The first full pass after the build was red**, and each red was a suite this wave had not yet brought along: the
  contrast suite's uncovered census (the worktree inks, §3), the card and phone browser suites (Tasks' four rows, Routing
  as the fold subject), and the header polish browser suite's one-line bound on the title (12 views at 320, 390 and 768,
  where G4's padding is). All four are green on the final tree.
- **jsdom, 90 suites green:** every suite this wave changed, every suite that imports a module it changed, and the
  censuses: control (13), markup (11), tap targets (112), storage keys (25), hover states (42), skin axis (5), contrast
  (383) and review contrast (7), plus the inspector, session header, session flows, PR sheet, overview, worktrees, tasks and
  plain words suites. The lane order suite's binding-window case timed out at 5 s once under load and passes alone.
- **Type checks:** pwa and ui, both clean. The pwa check was killed once by the test slice's memory cap (exit 137) and
  passed when re-run alone.
- **Server guards:** growth check (63 passed, 3 skipped) and growth caps (12). The single-definition directory had ten 20 s
  timeouts under load (each a whole-tree scan); six of its files pass alone, and the other three (the advance switches, the
  caller identity and the docs ring scans, 24 to 54 s a case on the loaded box) pass alone with a longer per-test timeout.
- **Browser, each alone on the final tree:** overview card (50), overview phone (18), session polish (90), session header
  (92, the four G4 views among them), instrument desk (33), delegation rows (76), session panel words (26), and every other
  file that opens the card or the PR sheet: chat width (46), helpers rail (5), landing line (112), lanes row (89), one
  waiting page (12), Refined phone (61), refusal copy (16) and session timers (17).
- **The contrast gate:** ALL PASS; every new worktree rule measured in every palette, on the page's ground and the sheet's.
- **Not changed:** no colour token, theme seed, font, package, brand primitive or animation; `tokens.css` untouched. The
  phone controls keep the 44 px floor by their hit area, and no measured width scrolls sideways.

The pictures (before on `main`, after on the branch) were taken under the worker's temp root and are not committed.
