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
| Carry G4. The header title's hit area on a touch screen grows, not the drawn header: equal padding and negative margin on the button, past the heading, which clips only sideways on a touch screen (review fix round 2, section 7), 4 px up (the row gap to the doors row) and 12 px down (into the header's bottom padding) | `pwa/src/session/chat.css` (the conversation wave's claim: a peer packet first, answered yes) | Measured: a new browser case at 390, red first, in both skins and palettes |

The fold defaults are those of §2.7 with Routing and Lane gone: Worktrees, Mail and Helpers folded, the rest open. A stored
fold for a removed section is dropped by `parseSectionFolds`, never an error (measured: the overview words suite reads a
stored `routing` and `lane` fold to nothing).

## 2. What Routing drew, and where it is now

Measured on the tree: every word the Routing section drew has a home on the Session chips. The first build said "nothing is
lost", and the review found it was not so (review 4878, F3): the model and effort chips were drawn only while a live pane had
read something, so a dead session's card, and one whose pane had read nothing, lost both doors, their unread words and their
marks; a mark with no model was a bare word, not a door; and a live pane that had read an effort or a branch but no model,
with no mark, drew no model chip at all. Since the fix round the card draws both doors whenever the session has a fleet row,
as Routing drew its line for any row. (The third case's sentence and its case came in the next wave, browser switch and
more, from the second review's F7.)

| Routing drew | Now |
|---|---|
| "Runs <model>" | the model chip's text |
| "a model not read yet" | the model chip's text, "not read yet" (a dead session's and an unread pane's too, since the fix round) |
| "on <lane>" | the lane chip |
| the effort, or "set effort" before one is read | the effort chip's text (a dead session's and an unread pane's too, since the fix round) |
| "asked <class>", "asked effort <x>" | each chip's pending mark (`chipMarks`); both fields are marked, where the header used to mark one |
| "model set by the lane", "set by the lane", "routing could not be read" | the chip's mark, by the same words |
| its doors' names ("Model: …, change", "Effort: …, change") | the Session chips' accessible names, with the mark's words |
| the lane's meter (the Lane section) | `LaneMeter`, under the chips, through `AccountMeterRow` |

## 3. Decisions and departures, named by slug

- `mark-says-the-record`: a chip's pending mark says the routing record's words ("asked Opus class", "set by the lane"), not
  the bare "queued" it said before. The words are the Routing section's; they now sit where the eye goes.
- `tasks-by-number`: the card lists tasks in their number order, the order the window reads "before" and "after" in; the
  brief's "the terminal's order" is read as the list's number. The suites' strip keeps its status order.
- `worktree-words-in-the-name`: a row draws its icon, short name and controls. Every other word the old row drew (what
  made it, its full path, `via` its worker, its disposition, the other project whose code it is, the `inferred` and Bash
  call chips) is its hover title and its accessible name, and plain words a screen reader reads in the row. The first build
  said "none is lost", which was false for a touch screen, which has no hover, and for the chips' own explanations (the full
  Bash call id, how the link was inferred), which it drew nowhere (review 4878, F1 and F4). Since the fix round the row
  draws `inferred` and its kept-until word at rest, its name is a button that opens every word below the row, and the
  explanations are in its hover text and its opened details (§6).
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

## 6. Review fix round 1

The review found four things to fix and five small ones; three advisories and the dead chat-stylesheet rules are carried by
the coordinator, not this round.

| Finding | What changed | Basis |
|---|---|---|
| F1: a worktree row hid its warnings from touch | At rest the row draws, small, after its short name, `inferred` for an inferred link and its kept-until word while it is kept (`worktreeRestMarks`, in the delegation words module; a word, never colour alone). The name is a real button (`aria-expanded`): a tap, a click, Enter or Space opens every other word below the row, and the same control closes it. A row opened on one session is closed on another, and a row that leaves while its name holds the focus hands it on as its controls do. On a touch screen the name takes the tap floor (the row, that tall already with controls, does not grow); a control census entry says so | Measured: red first in jsdom (the worktrees suite) and in a real Chrome at 390 and 1280, both skins and palettes (the delegation browser suite) |
| F2: the controls' empty live regions were `display: none` | They collapse out of flow with no size, the repo's idiom for an always-mounted live region (`.caps-note:empty`), and stay in the accessibility tree; the row is positioned, so their box is the row's | Measured: a stylesheet case that reds on `display: none`, and the browser case reads each region's computed display, position and size |
| F3: the card lost the model and effort doors where the pane had read nothing | The card's Session section draws both doors whenever the session has a fleet row, a dead one's included, with "not read yet" (model) and "set effort" (effort, the word Routing used) when unread, and their marks whenever one exists. The branch chip keeps the old rule. §2 and the routing line's comment are corrected | Measured: red first in jsdom (a dead session, a pane that has read nothing, a mark with no model) and in a real Chrome (a dead session's card at 1440, both skins and palettes) |
| F4: the chips' explanations were drawn nowhere | The full Bash call id and how the link was inferred are in the row's hover text and its opened details; §3 and the component's header comment are corrected | Measured: the worktrees and session worktrees suites |
| A1 | The stale containing-block comment is rewritten: the rows that carry visually hidden text are positioned themselves | Read on the tree |
| A2 | The pickers suite's inert case says what it checks now (no ask; the chip says the lane sets it), and a new case through the screen pins "routing could not be read" on its chip and in its door's name | Measured: the pickers suite |
| A5 | The chat stylesheet's comment and the census reason say Refined's header has an 8 px bottom padding, so its title's hit area reaches 4 px past it there | Read on the tree |
| A7 | `SessionFlows` reads the card's id from `OVERVIEW_ID`; the session screen's worktrees comment names the Worktrees section | Read on the tree |

Departures, named by slug:

- `row-marks-at-the-line-end`: the warnings sit after the short name on its line, at the line's end before the controls,
  because the name takes the line's free room and is cut there. Measured in a real Chrome: a name that takes only its own
  width pushes them under it on a long name.
- `unread-effort-keeps-set-effort`: an unread effort says "set effort", the word the Routing section and the chip already
  used; "not read yet" is the model's.
- `marks-drawn-for-the-eye`: the marks are hidden from a screen reader, which reads the same words once among the row's own;
  the opened details are the row's words for the eye and the ear alike, so the row's hidden words go while it is open.

Mutants, each on a scratch clone of the fix tree, its suite alone: 23 run, 23 killed. They drop each mark, drop the date, make
the name a plain box, drop `aria-expanded`, open only, keep a row open across sessions, empty the details, drop the name's focus
hand-off, read the marks twice, drop the name's tap floor, drop the census entry, drop each explanation (details, hover), put
`display: none` back, put the regions back in flow, unposition the row, put the meta gate back on the doors, drop the dead
session's doors, blank the unread model, make the unread model a plain word, draw the branch without meta, and drop the
unreadable mark.

Red first, against the reviewed head on a scratch clone: the new jsdom cases (8 in the worktrees section, 5 in the header
view, 2 in the session worktrees) and the new browser cases (the row's warnings at 390 and 1280 in both skins and palettes, 8;
a dead session's card, 4) failed, and the fix tree passes them. The round's verification ran each file alone through the
supported runner: both typechecks and the contrast gate pass, 118 jsdom suites pass on their first run (4584 tests), and 15
browser files that open the card or the header pass (816 tests). One case failed on its first run in that batch (the
accounts strip's control at 390 px in Refined's phosphor palette measured 42 px tall): this round touches no strip file, and
the file passes alone (61 of 61).

The round's first push read red on the pull request's fast run: the server's closed scope census for the worktree lane allows
the lane's words only in its listed PWA files (the state words `adopt`, `retain` and `disposition` in its words module
alone), and the row's rest marks had been put in the card's words module, which is not one of them. They moved to the lane's
words module (`pwa/src/fleet/delegationWords.ts`), beside the words they are made of; nothing they say changed. The census
passes on the fix, and the round's jsdom and browser suites that reach the marks pass again.

The pictures (before on the reviewed head, after on this round's tree) are under the worker's temp root and are not
committed: the worktree rows at 390 and 1280 in both skins and palettes, with an inferred and a kept row (closed before and
after, opened after, since a row on the reviewed head does not open), and a dead session's card at 1440.

## 7. Review fix round 2

The merge queue took the pull request out for one red browser file: the role badge's name-length sweep (D-8834), which
holds that a coordinator's header is never taller than a worker's but for the status line's own wrap under the title. In
the eight phone views (360 and 390 px, both skins and palettes) four or five of its 260 names failed: the header was 4 or
15 px taller with the badge, and the sweep read the status as still beside the title.

The cause was carry G4. On a touch screen the heading and the title button both had the hit area's padding (4 px up, 12 px
down) and the matching negative margin. Neither moved anything, but the heading's own box grew 12 px below the drawn line.
At the few name lengths where the badge's width pushes the status under the title (the case the sweep allows), the wrapped
status starts 4 px under the heading's margin box, so inside its padded box, and the sweep, which reads the status as under
the title only when it starts at or below the heading's box, saw a taller header with the status beside the title.

The fix keeps the hit area and moves it off the heading. On a coarse pointer the heading clips only sideways (`overflow: clip
visible`; it still clips the title's row), with no padding or margin of its own, and the button alone carries the padding
and the negative margin, so its hit area reaches past the heading's box while that box stays the drawn line. The sweep and
its tolerance are unchanged. A status wrapped under the title is drawn after the button, so it takes its own taps where the
two meet. The control census's reason for the title button says the same.

Red first: the badge's browser file on the accepted head failed in the eight phone views, as the queue saw it, and passes on
the fix (66 of 66). Then, each alone: the session header file (92, the four views of G4's hit-area case among them), the
session polish, instrument desk, overview card and overview phone files.
