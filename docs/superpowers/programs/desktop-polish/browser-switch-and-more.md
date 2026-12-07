# Desktop polish wave 232: Browser tools becomes a switch, the ⋯ menu goes, and the carries of two reviews

The task note for wave 232, written by its worker for the coordinator to fold into the ledger. The spec is §2.8 of
`2026-11-29-session-overview-card-design.md`, with §2.3 and §2.7, and the operator's approval of 2026-12-03. Each claim
says whether it was **measured** (read on the tree, in a real Chrome or in a test run by this wave) or **inferred**.

## 1. What was built

| Item | Where | Basis |
|---|---|---|
| 1. Browser tools is one row of the Overview section with an On/Off switch: a real switch (`role="switch"`, `aria-checked`, the account card's `LaneSwitch`), named by the row's `<label>`, keyboard operable as a native button, its state's word beside it for the eye, 44 px on a coarse pointer. A tap runs `session-browser`, which writes the session's `browser` routing field to the other word (`browserSwitchWrite`) through the same `api.route` the sheet used, with the same gate (`sessionMenu`: disabled before the first fleet frame), the same toasts and the same 501 words. Under it, small, a line only when it says something (`browserSwitchNote`) | `pwa/src/inspector/OverviewDoorsSection.tsx`, `pwa/src/session/SessionFlows.tsx`, `pwa/src/fleet/browserMcpWords.ts`, `pwa/src/fleet/AccountKnob.tsx` (`LaneSwitch` takes an id, a description and a busy state), `pwa/src/inspector/overview.css`; `BrowserSheet.tsx` deleted | Measured: the browser tools, overview sections and acts census suites, red first |
| 2. The ⋯ menu is removed at every width, in both skins. Its last acts are the Overview section's closing rows: Move to another account, Renew now (a coordinator's) and Archive or Restore, with the gate, the refusal words (`title`) and the confirmation the menu had (the swap and archive sheets; Renew and Restore ask none). Archive is drawn in the danger tone | `OverviewDoorsSection.tsx`, `overviewWords.ts` (`overviewActs`, `OVERVIEW_ACT_IDS`, `SESSION_ACT_HOMES`), `SessionHeader.tsx`, `pwa/src/skins/refined/SessionChrome.tsx`, `SessionFlows.tsx`, `chat.css` (the menu's rules) | Measured: the acts census, header, refined session and lifecycle suites |
| 2a. The Docs row is a link, as the menu's Docs item was: with the menu gone it is the session's one Docs door outside the palette, so a middle click, copy link and the context menu keep working on it, and a plain click opens the session's Docs drawer | `OverviewDoorsSection.tsx` (`DocsRow`) | Measured: the docs tab links suite, red first (the row was a button), and the docs drawer seam suite |
| 2b. Focus that was on a row that opened a sheet goes somewhere named when the sheet closes: back to the act's row if it still stands and is enabled, else (Archive turned into Restore under its sheet) to the act that replaced it, else to the card itself (`tabindex="-1"`); there is no heading step. After Archive and Restore the same order runs once more when the fleet frame turns the row the act ran from into the other one (fix round 1 of wave 240, section 10). A focus the reader placed elsewhere is left alone | `pwa/src/session/openerReturn.ts`, `SessionFlows.tsx`, `pwa/src/screens/SessionScreen.tsx` | Measured: the opener return suite, red first; the screen's own wiring, section 10 |
| 2c. On a phone the header's glyph doors keep their accessible names: Terminal (and Esc (Stop) while a turn runs), named, with no More door | `SessionHeader.tsx` | Measured: the header and acts census suites |
| 3. Carries of review 4902: F1 a same-session control for an opened worktree row; F2 a kept worktree with no date draws the disposition's own word at rest; F3 the name button is described by the row's marks; F4 the opened details follow the name button in reading order, drawn on the row's last line by `order`; F5 the effort chip's words; F6 stale comments; F7 the note sentence and its case; F8 the narrowed button queries keep a no-other-button check; F10 a long mark shrinks and wraps | `pwa/src/session/SessionWorktrees.tsx`, `overview.css`, `routingLine.ts`, `sessionHeaderView.ts`, the worktree, header view, pickers and routing line tests; the wave 231 note | Measured: each suite, red first where a test is new (section 4) |
| 4. Carries of review 4935: a status wrapped under the title takes its own taps on a phone in both skins (section 5); the stale comments in `chat.css` and the header browser file, and the no-op zeroing of the heading's padding there, are gone | `chat.css`, `pwa/browser/session-header.browser.test.ts`, `pwa/test/control-census.test.ts` | See section 5 |
| 5. The overview card's Pull requests section is removed, at every width, in the column, the floating card and the phone sheet, both skins (the operator's addition of 2026-12-04; spec §2.8). The Landing section stays where it was. The PR sheet stays, and the command palette's "Open the pull request" is its one door; the card adds none. Gone with the section: its component, its `.insp-pr` rules (`inspector.css`, `overview.css`), its fold default (`pr` in `SECTION_FOLDED_BY_DEFAULT`; a fold a browser stored for it is dropped by `parseSectionFolds`, never an error), its control census row, and `prRowAction`, which only it read | `PrSection.tsx` deleted; `InspectorSections.tsx`, `OverviewSections.tsx`, `overviewWords.ts`, `pwa/src/session/prCap.ts`, the two stylesheets; comments in `SessionFlows.tsx`, `SessionHeader.tsx`, `sessionMenu.ts`, `sessionHeaderView.ts`, `openerReturn.ts`, `chat.css` | Measured: the overview words, overview sections and acts census suites, red first (section 6a) |

## 2. Where every act of the ⋯ menu lives now

The census (`overview-acts-census`, a new jsdom suite) renders the header and the card's sections together for five
sessions that between them reach every act `sessionMenu` can offer, and finds each act's one control in its home and
nowhere else, with the gate and the refusal words the menu had. It reds if an act loses its home, if the More door comes
back, or if Archive loses its danger tone (section 4).

| Menu entry | Hint the menu drew | Where it lives now | Notes |
|---|---|---|---|
| Change model | `/model` | The Session section's model chip, a door | The chip shows the model; the slash command was never typed by the console (the record is the arbiter) |
| Change effort | `/effort` | The Session section's effort chip, a door | Same; F5's words below |
| Browser tools | none | The Overview section's Browser tools switch | Section 3 |
| History | `journal` | The Overview section's History row | |
| Docs | the branch, or `default` | The Overview section's Docs row, a link | The hint is not carried: the Session section shows the branch on its own chip, and the row's address names it |
| Terminal | none | The header's Terminal door | Already a door at every width; the menu repeated it with its word for a phone |
| Move to another account | none | The Overview section's closing row | Gated under a substrate fault, its refusal words on `title`; opens the swap sheet |
| Renew now (a coordinator's) | none | The Overview section's closing row | Queues the request, no confirmation, as before |
| Archive, or Restore | none | The Overview section's closing row; Archive in the danger tone | Archive opens its confirmation sheet; Restore asks none, gated as before |
| Open the pull request (left the menu in wave 229) | none | The command palette's "Open the pull request", its one door | Wave 229 moved it to the card's Pull requests section, which this wave removes (item 5). The census holds it there: the palette offers it and opens the PR sheet, and no control in the header or the card runs `session-pr`, for a workspace with an open, numbered PR |

The palette runs the same commands (`sessionMenu` stays the one reader of every act's gate), so nothing the palette offers
is shown disabled anywhere.

## 3. What the Browser tools sheet showed, and where each fact is now

| The sheet showed | Now |
|---|---|
| Its title, Browser tools | The row's name, which is the switch's name |
| Two rows, On and Off, the one the session asked for marked | The switch's state and its word beside it. With no word of its own the session follows the box default: the switch shows what its next start applies, and the line under it says it follows the default |
| Each row's sublabel (what On and Off do) and the foot (read at the next start, a running session keeps what it has) | The switch's hover text (`title`); the line under it says when a change waits for the next start |
| The line about the session (`browserLine`: what its run has, what it asked, a change queued for the next start), with `data-browser-queued` | The line under the switch, only when it says something the switch does not (`browserSwitchNote`); `data-browser-queued` is on the row |
| A row busy while its write runs, the other disabled | The switch is busy (`aria-busy`) and disabled while a write runs |
| A toast on save (`saved`), and the 501 words (`unsupported`) or a failure | The same toasts; after a 501 the words stay under the switch until a write lands |
| The box default, read by one `/api/updates` call each time the sheet opened | Read off the shell's one updates poll (`useChromeUpdatesIfMounted`), no request of its own |
| Nothing before the first fleet frame (no row) | The switch is disabled, and the line says it can be set once the session has been read |

## 4. Mutants

Each was run on a scratch copy of the tree, through the test slice, the suite named alone, and the file put back from the
tree after each. Every one went red (measured).

| # | Mutant | Suite | Result |
|---|---|---|---|
| M1 | `session-renew` dropped from `OVERVIEW_ACT_IDS` (an act loses its home) | overview acts census | Red: 3 of 12 (the coordinator's census row, the closing rows' order, Renew now) |
| M2 | A More keycap put back in the header | overview acts census | Red: 1 of 12 ("the header draws no More door") |
| M3 | Archive's `insp-link--danger` class dropped | overview acts census | Red: 1 of 12 ("Archive in the danger tone…") |
| M4 | `:not(:disabled)` dropped from the return target's selector | opener return | Red: 1 of 6 ("a disabled row is passed over…") |
| M5 | The card fallback dropped (`return card` → `return null`) | opener return | Red: 2 of 6 |
| M6 | `focusUnplaced` answering true for any focus | opener return | Red: 1 of 6 ("a focus the reader placed is left where it is") |
| M7 | The switch writes the word it shows, not the other | browser tools | Red: 4 of 16 |
| M8 | The line under the switch never said (`browserSwitchNote` always null) | browser tools | Red: 5 of 16 (re-measured in fix round 1 of wave 240; this row said 3 of 16) |
| M9 | The switch drawn without `role="switch"` | browser tools | Red: 6 of 16 |
| M10 | F1: `<SessionWorktrees key={details.facts.now}` (a remount on every frame) | overview worktrees | Red: 1 of 22 (the new same-session control) |
| M11 | F2: `exp === null ? DISPOSITION_WORD[d] ?? '' : …` → `exp === null ? '' : …` | overview worktrees | Red: 1 of 22 (the new undated kept row) |
| M12 | F3: the name button's `aria-describedby` dropped | overview worktrees | Red: 1 of 22 |
| M13 | F8: a stray button drawn in the row outside the controls | session worktrees | Red: 5 of 34, each on the new "no button outside the controls" check |
| M14 | F4: the details' `order: 1` dropped | overview worktrees | Red: 1 of 22 |
| M15 | The Docs row drawn as a button (the `DocsRow` branch skipped) | docs tab links | Red: 3 of 27 |
| M16 | F5: `effortWord` always null | session pickers | Red: 1 of 48 (the new F5 case) |
| M17 | Drop the wrapped status's two coarse-pointer stacking rules | session header, Chromium | Red: all 8 wrapped-status cases; the title button took taps in the overlap in both skins, at 360 and 390, in both palettes |

Before this wave's fixes, F1's and F2's mutants survived every suite (review 4902); with the new cases each is red. F3's, F4's
and F10's new cases were measured red on the tree before the fix (5 failed of 22), then green after it.

## 5. The wrapped status's taps (review 4935, F1 and F2)

The call was to make the status win, not to reword the claim: the comment, the census reason and the wave 231 note already
said that a status wrapped under the title takes its own taps; the review found taps that reached Instrument's title instead.
On a coarse pointer the status is now painted above the title's button inside the title row's own stacking context
(`isolation: isolate` on `.chat-title-wrap`, `position: relative; z-index: 1` on its status), so a tap there reaches the
status in both skins. The status is not a control, so such a tap does nothing; the title keeps every tap under its drawn
line that no status covers. The browser case lengthens the title in place if needed to wrap the status, then hit-tests the
status's top eight pixel rows where its box overlaps the title button. Probing the status's left edge alone misses the button
in Instrument because its crumb can sit to the left of the button. Measured: all eight cases passed with the rules and all
eight reached the title button without them (M17). The four G4 cases also passed: the title still takes taps just below its
drawn line where the status does not cover it.

## 6a. The PR section's removal (item 5)

Red first (measured): with the tests changed and the section still drawn, the overview words suite failed 2 of 20 (the fold
defaults, and a stored `pr` fold being kept), the overview sections suite 1 of 44 (the section order and no PR door in the
card), and the acts census 1 of 13 ("no PR door in the header or the card"). All three were green after the removal.

What the suites that named the section prove now:

| Suite | Before | Now |
|---|---|---|
| inspector | One row for a PR with no number (its words, Check or Retry, described by the words), a 44 px rule for that row's door, and the cap for a failed read that kept its number | One case: no PR state, numbered or not, read or not, draws a PR section, row, cap or door; and one that the `.insp-pr` rules are gone from both stylesheets |
| PR sheet return (carry G1) | Opened from Check, the PR read under the sheet: focus to the PR cap. Opened from Retry, the section gone: focus to the card. An opener still standing takes the focus back | The card draws no PR door, before the PR has a number or after; the palette opens the sheet in both states; and a known residual, pinned with `it.fails` (below). The Retry case goes with the section: there is no section left to lose, and the general return (the section gone, the card taking the focus) is pinned on the Archive row and by the opener return suite |
| section fold | Used `pr` as its sample section that starts open | Uses `programme`, which also starts open |
| inspector session doors | PR and History, inert until the screen is ready | History alone |
| overview landing, plain words, control census | Named the PR section in an order, a file list and a row | Without it |
| session polish (browser) | The card's PR door opened the sheet | The card draws no PR section and no PR door on the page; the palette's "Open the pull request" opens the sheet, both skins, at 1440 |

**A known residual, measured.** A sheet the palette opens is opened while the palette's own input holds the focus. So the
sheet's give-back goes to that input, which is gone by the close, and the palette's own give-back does not run, because the
open sheet holds the focus then. The close leaves the focus on the body. Measured in jsdom on this branch and on a clean copy
of main, where the palette opened the PR sheet too. The card's section door hid this, since its own opener stayed on the page.
The fix belongs between the palette and the flows it runs, outside this wave's files. The PR sheet return suite pins the
residual with `it.fails`, so the fix reds that case and asks for it to be turned back into a plain one.

**The PR cap component.** After item 5, nothing in the app draws the PR cap. `PrKeycap` (the component in
`pwa/src/session/PrKeycap.tsx`) has no reader in the app. Outside the cap's own suite, two suites still render it, in one
case each:

- the header suite: "the PR cap draws its legend alone, and the sheet keeps no header-only PR rule";
- the tap-target suite: ".keycap--pr is on the rendered PR keycap".

The words in that file stay, because the PR sheet reads them. Removing the component would also remove its `chat.css`
rules, which read two token aliases, `--pr-merged` and `--pr-dim`. Those aliases would then have no reader, and this wave
changes no token. So the cap stays this wave, as the coordinator ruled, with a comment saying nothing in the app draws it.

The follow-up is to remove the cap and its rules, and to decide what happens to the two aliases. The coordinator carries
it on the programme ledger.

## 6b. Browser suites the removed door and section reached

The first browser run of this branch failed 55 cases in 9 files. The following causes were measured:

- **The card's desk opener.** Six suites opened the card by its phone handle at every width. At 1280 the card floats and
  draws nothing while it is closed, so the handle was not there to click. They now take the header's Overview door at a
  desk and the handle on a phone, and only while the card is not open.
- **The header suite.** The glyph case read titles from every header door; it reads the Terminal cap's again. The
  title's hit area below the line is probed at a point no status covers, because the wrapped status now takes its own taps
  (carry 4). The status-tap case finds the name's text node with a tree walk, as the name's label is typed.
- **The session polish suite.** Its hairline and door counts counted the PR section and the ⋯ door. They now hold the
  floors the card has without them.
- **The role badge in Refined at 360.** "The badge adds no height of its own" failed by 4.05 px on this branch and
  passed on a clean copy of main. Measured in the page: the removed ⋯ door gave the title's row 52 px back. With the
  badge, the title and the status need 236 px of the row's 233, so the status wraps under the title. Without the badge
  they need 217 px and fit beside it. That is the status's own wrap, the one case the name-length sweep in the same suite
  already allows and caps at 6 names a view. This fixture's name now sits in that band. The single-fixture case keeps its
  strict rule unless it measures that exact wrap: the status under the title with the badge, and beside it without.

## 6. F5: the effort chip's words

Ruled by a structured ask this wave: when the lane sets the effort and the session has no word of its own, the chip says
"set by the lane" and draws no mark that repeats it (`ChipMarks.effortWord`). Before, the chip said "not read yet" and the
mark said "set by the lane" beside it.

## 7. A slip to report

One edit of `pwa/src/session/sessionHeaderView.ts` (adding the view's `browserRow`) went through a script, not the file
tools. Every later edit went through them. The result is in the diff like any other line.

A second slip: the role-fact browser suite was edited before it was claimed (section 6b). No one else held it, and the claim
was taken right after the edit, before anything else touched it.

## 8. Evidence

- **Typechecks:** PWA and UI passed. The first PWA check caught an unused import; the rerun after removing it passed.
- **Clean main:** 146 browser cases passed across role-fact, overview-card and overview-phone.
- **Branch browser batch:** 794 passed and 10 failed across 14 files. The failures were four header hit-area probes, two
  swap-sheet hide checks, one palette hand-off timing check, and three Docs drawer timeouts. The header probe now samples
  just below the drawn line, and the swap-sheet check records the desk card's own hidden elements after it opens.
- **Header and desk:** header 100/100 in the final foreground run, including the four G4 cases and all eight
  wrapped-status cases. Instrument desk 33/33. Delegation rows 84/84; the harness moved the command to the background
  just after Vitest reported all cases passing. The command then exited zero.
- **Archive and Overview:** isolated runs passed Archive confirmation 32/32, phone Overview 22/22, and Overview card
  54/54. The runner reported test-slice memory kills during the two Overview runs, but Vitest recorded every case
  passing and both commands exited zero. Session polish also passed all 114 cases and exited zero despite a memory
  warning; the harness moved it to the background at the ten-minute foreground limit (17 minutes total).
- **Other isolated browser runs:** History timeline 16 passed and one skipped, model sheet labels 16/16,
  Waiting page 12/12, refusal copy 16/16, row fit 133/133, and role badge 66/66.
- **Sheet stack:** the two desk swap-sheet failures cleared in the rerun. The unchanged palette-still-closing check
  failed in two branch views: by the time the test read the dialogs, only the closing shortcuts sheet remained, not both
  dialogs. Instrument 1280 reproduced the same assertion on the clean base, in a run that also reported memory kills.
  Refined 390 passed in that comparison; two fresh isolated attempts on each tree then gave one pass and one failure
  on each, at the same assertion with the same one-dialog result. The matched runner and filter reproduce a pre-existing
  timing failure; host load varied, so the results do not establish that load caused it. No palette code or assertion changed.
  The later isolated whole-file run passed 10/10; that pass does not erase the reproduced timing failure.
- **Docs drawer:** the Overview Docs row returned focus after Close in the two regular views and in a scratch run
  that extended the same case to all four views (both skins at 390 and 1280). The earlier new-page timeout did not
  recur in the focused run, which had 12 passes and two reader timeouts. Both timed-out cases passed with the same
  two-case filter on the base and on the branch. This does not establish a cause for the timeouts. The first whole-file
  rerun exceeded ten minutes and was stopped. The later isolated whole-file run passed all 120 cases and exited zero.
  It crossed the ten-minute foreground limit and reported its result after 756.73 seconds.
- **Pictures:** the paired 1280 px floating Overview and 390 px Overview sheet were captured under the temporary root,
  both skins and both palettes. The additional open-PR fixture paired the 1280 Overview and 390 PR sheet in both skins
  in the light palette. A dedicated comparison captured 32 pictures per tree: the old Browser tools sheet or the new
  switch with On, Off and a queued change, plus the Archive confirmation, at 390 and 1280 in both skins and palettes.
  The branch fixture also checked the switch state and that all three lifecycle rows were present. No pictures are tracked.
- **Static and source checks:** contrast 385/385, review contrast 7/7, PWA rings 13/13, offered commands 18/18,
  chat-mark ownership 7/7, and growth-cap policy 12/12. Isolated runs passed tap targets 114/114, storage keys 25/25,
  hover states 42/42, skin axes 5/5, Docs command ownership 9/9, switch and history ownership 164/164, the Docs
  boundary 84/84, shared Docs vocabulary 160/160, core vocabulary 62/62, shared vocabularies 171/171, late census
  83/83, and update-stall ownership 124/124. Fresh isolated runs passed the markup census 11/11 and command
  registry 29/29. The refusal audit timed out on one fixture-only case in the full file (38 passed); that case passed
  alone. The isolated PWA one-owner rerun passed 37/42; the other five hit the 20-second deadline. Those five assertions
  all passed with a diagnostic 90-second deadline, not a change to the checked-in test configuration. The earlier growth
  run timed out on one fixture and did not arm the branch-delta check, which measures committed refs.
- **Changed PWA readers:** Browser tools 16/16, archive and restore 31/31, session refusals 33/33, and renewal 6/6.
  Twelve further changed suites passed in separate foreground invocations: the Docs drawer seam (60), Docs tab (27),
  History tab (22), class collisions (13), Overview Worktrees (22), Refined session (10), role census (10), routing line
  (27), session Docs link (34), header view (27), session pickers (48), and session Worktrees (34).
- **Context map:** the isolated guard first passed 10/11: deleting the PR section left its explicit C4 entry in
  the architecture spec stale. With the file holder’s approval, the exact one-entry removal was applied on this
  branch. The isolated rerun passed 11/11; no other context-map text changed.
- **Pending:** the armed growth check and exact-head CI.

## 9. Publication (wave 240)

Wave 232's worker proved this work locally but could not commit it. Wave 240 (desktop polish run 5164) published it: one
unified diff of the whole wave, exported by wave 232's worker against base `74d111841adfe3cb480b6eb8bf91e1a58481a519`,
SHA-256 `89a7bd5edd17a17dbda8d531a9515b593c3026d99546ba42a92ae102c9525ea2` (checked before use), applied with git's own
apply on `main` at `83dc5c50fc50d3082534cd2ea729f6b595a00423`. No behaviour, word, layout, token, test deadline or clean-up
was added, and none of the open points above was fixed.

**Adaptations to `main`.** One, and it changes no line the snapshot changed:

| Path | What happened | Why | Result |
|---|---|---|---|
| `docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md` | The snapshot's one hunk was rejected, and the same removal (`inspector/PrSection.tsx` from the C4 PWA cell) was made by hand | On `main` the next row of the table (C5) gained an entry after the snapshot's base, so the hunk's context no longer matched. The C4 row itself is unchanged on `main` | Measured: the lines this branch removes and adds against `main` are, line for line, the lines the snapshot removes and adds against its base |

Five other paths the snapshot changes also changed on `main` after its base (the Docs drawer and Waiting page browser
cases, the Docs stylesheet, the contrast suite and the control census). Their hunks applied unchanged, at other line
numbers.

**The Docs drawer opener.** The browser case that opened the session's Docs from the old menu now opens the card first
(the header's Overview door at a desk, the handle on a phone, only while the card is closed) and waits for the Docs row.
That opener hunk is wider than the one its file's holder approved for wave 232. The file was unheld at the time of the
ruling, and the coordinator ruled that it needs no approval; it is named here so the review reads it.

**Proof on the publication's committed tip** (measured, each through the fleet test wrapper's local mode, two workers at most):

- PWA and UI typechecks passed. Every changed PWA unit file passed (35 files; one case is the pinned expected failure).
- Each changed browser file alone: archive confirmation 32/32, Docs drawer 180/180 (`main` added cases to it since the
  snapshot's base), History timeline 16 passed and one skipped, model sheet labels 16/16, Waiting page 12/12, phone
  Overview 22/22, refusal copy 16/16, role badge 66/66, row fit 133/133, header 100/100, session polish 114/114, sheet
  stack 10/10. The three unchanged files section 8 lists, each alone: Instrument desk 33/33, delegation rows 84/84,
  Overview card 54/54. The palette timing assertion did not fail in this run; that does not clear it.
- Contrast, review contrast, markup census and command registry 435/435; the context map, PWA rings, growth caps, the
  D-TBD scan and deviation references passed; the PWA one-owner check passed 42/42 at its normal deadline.
- **The armed growth measurement**, unproven before: run armed on the committed tip against its merge-base, every row
  passed and none was over its limit.
- **The whole PWA unit suite** on this tip, unproven before: 803 of 806 files passed. Three failed under the run's load:
  a refusal audit fixture's 31-second case, a linear-time case of the chat repository references, and the colour-emoji
  census at 5.2 seconds against its 5-second deadline. None is a path this publication changes, and each file passed
  whole when run alone (39/39, 90/90, 10/10). No deadline or assertion was changed.
- `main` moved after the base above, but on none of this publication's paths, and the branch merges with it cleanly, so
  no merge was made. The pull request's exact-head checks are read after the push and reported in the wave-done.

## 10. Fix round 1 (wave 240, review 5188, the coordinator's call 3825)

Review 5188 read the publication at `a853ad295f` and found it the snapshot line for line. What it found is behaviour the
snapshot carries, so this round changes the snapshot's code, on nine points and nothing else. No deadline was raised and no
existing assertion was loosened.

**What changed against the snapshot.**

| Point | What changed | Where |
|---|---|---|
| B1, focus after Restore | Restore keeps its opener from the press (it opens no sheet). When the fleet frame shows the session restored and Archive takes Restore's place, the focus goes to Archive, else to the card, by the return order of item 2b. A Restore that fails keeps nothing | `pwa/src/screens/SessionScreen.tsx` |
| B2, focus after Archive | The same mechanism: an archive that answered (the sheet's `onArchived`, never a cancel) keeps its opener while the Archive row still stands, and the frame that turns it into Restore places the focus there. A frame that came before the answer is placed at the close, as before | `pwa/src/screens/SessionScreen.tsx` |
| I1, the screen's wiring | Cases that mount the session screen itself, for Move, Archive (both orders) and Restore | `pwa/test/overview-act-focus.test.tsx` |
| B3, the switch after a landed write | A landed write leaves a hold: the word it wrote, and the record's own field as it landed. While the hold stands, the switch, its note and its queued mark are all drawn from one held view (the record as it will read once it carries the written word), and a tap works from it; it stands until the record carries a word other than that field (the one written or a different one). Then the record decides, and the hold is dropped so a later frame cannot revive it. No poll, route or request was added; the in-flight guard is unchanged. Wave 232's holder asked, in its packet answer, for the note and the mark to follow the held word too, a newly queued word and the reversal of one already waiting alike | `pwa/src/fleet/browserMcpWords.ts` (the decision), `pwa/src/session/SessionFlows.tsx`, `pwa/src/inspector/OverviewDoorsSection.tsx` |
| B4, pinned | Cases that draw the switch for an unreadable record and for a server that does not report the field: Off, enabled, and the note's words. Nothing else changed | `pwa/test/browser-switch-written.test.tsx` |
| A1 | Item 2b and the pull request's text say the order the code has: the row, else the row that replaced it, else the card | this note, the pull request |
| A2 | Comments and documents that named the removed section, menu and sheet | `pwa/src/session/PrKeycap.tsx`, `pwa/design/contrast-check.mjs`, `pwa/src/fleet/fleet.css`, `README.md` |
| A3 | M8's count re-measured (section 4) | this note |

**B2: the order, measured.** The archive door answers after its `ccd` run and sends no frame (`server/src/archiveAct.ts`);
the row turns on a later fleet frame. A new browser file drives both orders through the app's own socket in a real Chrome,
at 390, 1280 and 1920 in both skins, pressing the row by keyboard, and reads where the focus rests:

| Order | Before this round (at `a853ad295f`) | After |
|---|---|---|
| Archive: the answer, then the frame | 6 of 6 views lost it. After the close it was on Archive; after the frame, on the body | 6 of 6 on Restore |
| Archive: the frame, then the answer | 6 of 6 on Restore (the close placed it) | 6 of 6 on Restore |
| Restore: the answer, then the frame | 6 of 6 lost it: on the body at 1280 and 1920, on the card sheet's own panel at 390 | 6 of 6 on Archive |

So the focus is lost in the order the server produces, and the fix is point 1's mechanism. Whole file: 12 failed of 18
before, 18 of 18 after.

**Mutants** (each on a scratch copy, through the fleet test wrapper's local mode, the suite named alone, every file put back
after each):

| # | Mutant | Suite | Result |
|---|---|---|---|
| R1 | Both close placements of the screen made no-ops (review 5188's I1 mutant) | overview act focus | Red: 2 of 5 (Move, and Archive with the frame first) |
| R2 | The placement after the frame made a no-op | overview act focus | Red: 2 of 5 (Archive with the answer first, Restore) |
| R3 | The archive's answer keeps no opener (`onArchived` cut) | overview act focus | Red: 1 of 5 (Archive with the answer first) |
| R4 | Restore keeps no opener at the press | overview act focus | Red: 1 of 5 (Restore) |
| R5 | A landed write leaves no hold | browser switch written | Red: 5 of 8 (every hold case) |
| R6 | A tap works from the record, not the held view | browser switch written | Red: 1 of 8 (the tap in the window) |
| R7 | A hold that never ends | browser switch written | Red: 2 of 8 (a different word ends it; the old word again) |
| R8 | The hold kept after the record showed the write | browser switch written | Red: 1 of 8 (the old word again) |
| R9 | No note for an unreadable or unreported record | browser switch written | Red: 2 of 8 (both B4 pins) |
| R10 | The switch drawn from the held view, its note and queued mark from the record | browser switch written | Red: 2 of 8 (a newly queued write; the reversal of a waiting choice) |

One measured change of plan: a first version also counted the focus on the card sheet's own panel as unplaced, from the
390 reading above. With it cut, the browser file stayed 18 of 18 and the unit cases 11 of 11 (the placement runs in the
commit that removes the row, before the panel takes the focus), so it was taken out and `focusUnplaced` is unchanged.

**Proof on this round's tip** (each through the fleet test wrapper's local mode, two workers at most):

- The PWA and design-system typechecks: clean.
- The changed and new unit files with the archive sheet's: 38 files, 1480 passed and 1 expected failure. One case
  failed on its 5-second bound, the palette's words census, which parses every PWA source file: 9.4 seconds in the run,
  11.6 alone at a load of 19, and on this round's base, `a853ad295f`, alone under the same load, 6.1 seconds, red as well.
  It is the box's load, not this round, so no bound was changed.
- The browser files that reach this round's code, each alone: the new act focus file 18 of 18; Browser tools card 8 of 8;
  archive claims sheet 32 of 32; sheet stack hide 10 of 10; overview phone 22 of 22; session header 100 of 100; session
  polish 114 of 114.
- The server's whole-tree guards (PWA rings, PWA one owner, the W7 PWA census, growth caps, DTBD, anchors, hibernate
  census, ccd contexts): 160 of 160 at a load of 8 to 13. A first run beside the browser files timed out 5 cases at their
  20-second bound, with no wrong answer.
- The PWA guards (contrast, review contrast, markup census, command registry): 434 of 435, the command registry's census
  green in this run. The one red is the markup census's "reads markup at all", which parses every markup file, on its
  5-second bound: 7.6 seconds in the run, then alone 5.4 seconds on this tip and 6.3 seconds on the base, `a853ad295f`,
  one after the other at a load of 15 to 17. Alone again at a load of 9, it passed: 11 of 11. It is the box's load, not
  this round, so no bound was changed.
- The deviation references against `origin/main`: 35 of 35. `main` moved after the base, and the branch still merges with
  it cleanly, so no merge was made.
- The armed growth check on the committed tip: no file over its cap. Its suite was 100 of 100 at a load of 9; a first run
  at a load of 21 timed out its end-to-end case at the 20-second bound, and the base passed it at a load of 16.
- The ledger guard against `origin/main`: passed by the head commit's `Ledger-Edit` trailer, and the layout check passed.

**A miss, and its fix** (the coordinator's licence of one more push). The pull request's fast run on `49c7315312` was red
in one case: the whole-tree guard over the browser files, which requires every file that serves the app to assign the
shared build to `dist` and serve that variable. The new act focus file served `sharedDist()` directly: the same
directory, in a form the guard does not accept. That guard was not in this round's local set, so the miss is mine. The
fix is those two lines in that file, and nothing else changes in that commit. On the committed tree:

- The guard: 21 of 21 (before the fix, 20 of 21 on `49c7315312`).
- The act focus file alone: 18 of 18.
- The PWA's 50 test files that list files from the tree (every test that reads a directory and names browser or test
  files, and the browser leg's guard): 44 files green, 3787 cases passed. No check of a file's form failed. The other
  reds were the box's load, and no bound was changed:
  - Five cases timed out at their 5-second bound, each parsing the whole source tree: the accounts reader, the palette's
    words, the desk top bar's routes, the markdown purity scan and the markup census's "reads markup at all".
  - The reader build file timed out its child build.
  - Alone, the markdown purity scan and the reader build passed (46 of 46, 9 of 9). The other four still timed out
    between 5.2 and 17 seconds, at a load of 6 to 19.
  - The palette's words case and the markup census timed out the same way on `49c7315312`, run in turn with this tip at
    the same load.
  - None of the six reads the browser folder, and all six passed in the fast run on `49c7315312`.
