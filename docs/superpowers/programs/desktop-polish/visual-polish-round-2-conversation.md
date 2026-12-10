# The console visual polish, round 2 part B: the conversation (desktop polish wave 228)

The task note for wave 228, written by its worker for the coordinator to fold into the ledger. It builds row R2-B of
section 3.1 of the spec `2026-12-01-overlord-console-visual-polish-design.md` (read from the read-only copy the brief
named; it lands on `main` through its own docs pull request): the session screen's transcript, in both skins. Base:
`main` at `2eb0bca69b`. Each figure below was **measured** on this branch, or on the untouched base where it says so.
The sidebar (wave 227) and the header (wave 229) are the round's other two waves, each with its own note.

## 1. What changed

| Part | What it does |
|---|---|
| The reading edge | `chat.css` declares the transcript's own measure, `.chat-item { --chat-reading-edge: 54ch }`, and the assistant's prose children (the list `prose.css`'s measure rule names: paragraphs, lists, quotes, headings, rules, callouts) read it through the registered length `--chat-prose-cap`, resolved once on `.msg-assist`, as before. It holds at every width, where the skin measure it replaces held from 900 only, so a tablet's pane reads at it too; in a pane narrower than the edge (a phone's) it is inert. The prose starts at the column's left edge, which is the header title's edge (the pilot's pin, still green). Code blocks, diffs, tables, the inline ask and tool output never read it and keep the whole column; the 300-column code line scrolls inside its block. An image keeps the column too: the renderer draws it inside a paragraph, so a later rule uncaps a paragraph that holds one (fix round 1). The user's bubble keeps its side; at a desk its cap is `min(70%, the edge)`, so it is never wider than the prose beside it. |
| One row per call | An opened stretch of tool activity is one row per call, in both skins, with no run group between: `foldToolActivity`'s `inner` is the stretch's members in transcript order, and the fold no longer reads the set's grouping (`ActivityFold.runs` is gone). Refined drew its run groups there until now (a second disclosure inside the first); Instrument already drew one card per call. |
| One call, one row | A stretch of one call and no fetched card (`oneCall`) is that call's own row: the row reads the call in plain words ("Ran npm"), with no "Tool activity", no count and no second summary, and keeps its running state and its flags. Opened, it draws the call IN PLACE (`RowScope.inPlace`, `ToolCard`'s new `inPlace`): the call's card with no row of its own and its body open, so no second disclosure; an ask that came back without an answer draws its outcome open the same way (fix round 1). The card is drawn on the same path and key as in a stretch of several calls and starts open, so when a second member joins, the output the reader was reading stays open on the same nodes, its focus with it (fix round 1). What the closed row draws under it is one decider, `underCard`, read by the row and by the list's estimate (`shapeOf`) alike: the first entry that wants the reader, as before, except that a one-call row says a failure as its flag ("1 failed") rather than drawing the same call again as a card under itself; the question asked now is still drawn under it, with its Answer. |
| Kept as settled by the chat tool disclosure work | One disclosure per tool stretch; the fold (the stretch ends at anything that is not a tool entry, a fetched mail card joins it); the stable keys (`activity-<first entry's key>`, unchanged when a stretch grows from one call to two, so an open row stays open); the row barrier; the live Answer control on the singled-out question only; scroll anchoring. The virtual list, the anchoring, the draft, the keys and the composer are not touched. No colour token, theme seed, font, package, brand primitive or animation changed; `tokens.css` is untouched. |

The one design question, put to the coordinator as an ask and answered: an opened stretch of several calls is one row per
call in both skins (not only "no middle level for a group of one").

## 2. Measured, before and after

Characters per full line of the fixture's first assistant paragraph (each character's own box, grouped by line, the
space a line breaks at not counted, the last line left out), from `session-polish`'s new block:

| Pane | Skin | Column (px) | Before: characters (prose px) | After: characters (prose px) |
|---|---|---|---|---|
| 768 | Refined | 608 | 86 (608, the column) | 77 (537) |
| 768 | Instrument | 608 | 86 (608, the column) | 77 (537) |
| 1280 | Refined | 928 | 127 (895, the 90ch skin cap) | 77 (537) |
| 1280 | Instrument | 908 | 130 (908, the column) | 77 (537) |
| 1440 | Refined | 742 | 106 (742, the column) | 77 (537) |
| 1440 | Instrument | 748 | 107 (748, the column) | 77 (537) |
| 390 | both | 358 | 51 (the column) | 51 (the column) |
| 320 | both | 288 | 42 (the column) | 42 (the column) |

Phosphor & Ink and light measure the same, in every row. After, at 768, 1280 and 1440 in both skins and both themes:
the prose's left edge is the column's, the code block and the tool stretch are the column's width, the 300-column code
line scrolls inside its block, the tool well is wider than the prose, and the page never scrolls sideways (nor before,
at any width measured). The fixture's column is narrower at 1440 than at 1280 (measured, on the base and here alike); this wave does not change the column.

The one-call stretch of the fixture (`npm run check`, an 80-line output), every disclosure opened, as the pilot's
pictures open it: on the base, Refined drew three disclosures before the output (the activity row, the run group, the
card's own row) and Instrument two; on this branch both draw one, the row reading "Ran npm", 44 px tall or more.

## 3. Pictures (kept under the worker's temp root, never committed)

The session-polish fixture's sixteen views (320, 390, 768 and 1280 px; Refined and Instrument; Phosphor & Ink and light),
before (the untouched base) and after (this branch), named `polish-<skin>-<theme>-<width>.png`, with each run's
`polish-figures.json` and the after run's `reading-figures.json`. The paths are in the wave-done mail.

## 4. Mutants

Each on a scratch copy of this branch's tree, one mutant at a time, the named files run through the fleet runner. The
first build's thirteen rules, killed in unit files, plus two browser mutants (the one-call body, the prose cap) in
`session-polish`; fix round 1's are in section 8.

| Rule removed or changed | Killed by |
|---|---|
| `oneCall` never true (every stretch titled "Tool activity" and opened as cards) | `tool-activity`, 8 cases |
| `oneCall` ignores fetched mail cards | `mail-rows`, 2 cases |
| `underCard` draws a one-call row's failure again as a card under it | `tool-activity`, 3 cases |
| `underCard` drops the question asked now under a one-call row | `tool-activity`, 2 cases |
| The fold puts run groups back inside a stretch | `tool-activity`, 2 cases |
| A one-call row's title keeps " — failed" (the flag already says it) | `tool-activity`, 1 case |
| A one-call row still counts its call | `tool-activity`, 3 cases |
| An opened one-call row draws the call's card (a second disclosure); the first build's body, replaced in fix round 1 by the row-less card (rows of section 8) | `tool-activity`, 6 cases; in the browser, `session-polish`'s one-row case |
| An opened stretch holding only an ask draws its raw input and result, not its card; the first build's body, as above | `tool-activity`, the case added for it (it survived the first pass) |
| The list's estimate reads the first attention, not `underCard` | `tool-activity`, the estimate case |
| The prose cap back on the skin measure | `chat-width`, `refined-session`; in the browser, `session-polish`'s reading case at 1280 |
| The reading edge widened to 60ch | `chat-width` |
| The bubble's cap back on the skin measure | `chat-width`, 2 cases |

## 5. Evidence at the pushed head

Each file run alone through the fleet runner (`--maxWorkers=2`), in the foreground, on this branch's tree before the push.

| Run | Result |
|---|---|
| pwa unit: `tool-activity` | 59 passed (with the ask-card case the mutants asked for) |
| pwa unit: `chat-width` | 9 passed (its four reading-edge cases red on the base) |
| pwa unit: `refined-session` | 10 passed (its every-width case red on the base) |
| pwa unit: `transcript-rows`, `mail-rows`, `chat-history`, `same-row`, `stretch-join`, `tool-summary`, `pasted-turn` | 8, 89, 11, 12, 10, 7, 30 passed |
| pwa guards: `w7-storage-keys`, `design-system-boundary`, `ui-package-boundary`, `ui-package-names`, `hover-states`, `skin-axis-census`, `role-census`, `control-census` | 25, 17, 26, 5, 42, 5, 10, 13 passed |
| pwa contrast: `contrast`, `review-contrast` | 383, 7 passed: ALL PASS |
| Type checks: pwa `tsc --noEmit -p .` (with the tests and the browser suite), ui `npm test` | clean |
| Server guards: `growth-check`, `growth-caps`, `single-definition-pin` | 63 (3 skipped), 12, 2 passed |
| Server guards: the `single-definition` folder | 1804 of 1805 passed: `advance-switches`' pin scan of the server's test tree (which this wave does not touch) timed out at 20 s twice at a load of 12 to 17; that file alone, 53 passed |
| Browser: `session-polish` (the whole file, the new block's 24 cases among its 80) | 80 passed |
| Browser: `chat-width`, `tool-activity`, `tool-group-fit`, `tool-well-colour` | 46, 48, 16, 16 passed |
| Browser readers: `instrument-desk`, `lanes-row`, `overview-card`, `overview-phone`, `mail-rows`, `chat-history` | 33, 89, 50, 18, 26, 46 passed |
| Browser readers: `ask-inline`, `chat-foot` | 500 passed (12 skipped), 22 passed |

Red first: on the untouched base, `session-polish`'s new block failed its reading cases at 768, 1280 and 1440 in both
skins (86 to 130 characters a line) and its one-row cases (three disclosures in Refined, two in Instrument), and
`chat-width` and `refined-session` failed the cases named above.

## 6. Not measured, and why

- The characters per line are the fixture's one paragraph in the fixture's fonts; a reader's own font or zoom moves
  the count with them (the edge is in `ch` of the prose's font, so it moves less than a pixel cap would).
- The pictures were looked at, not measured, for anything the figures above do not name.
- No phone or tablet was used: every width is a desktop browser at that viewport, as in round 1.
- The fast pull request run does not run the browser suite; the merge queue does.

## 7. Follow-ups for the ledger

- The skin role `--measure-chat-prose` (90ch Refined in `tokens.css`, 100ch Instrument in `skins.css`, listed in
  `SKIN_TOKENS.density`) no longer measures the chat: its one reader now is the ledgers' item column
  (`ledgers.css`, whose comment says it reads "the value chat reads, so an item reads at the line length a session
  does"). The brief kept `tokens.css` untouched, so the role, its comments and that reader stand as they were. To decide
  later: whether the item column takes the transcript's reading edge (one value for both, which would mean moving the
  edge into the skin roles) or keeps its own measure under a name that says so.
- `groupToolRun` and Refined's `ToolGroupRow` now draw only for a set whose transcript does not fold stretches; no shipped
  set does. They stay, with their tests, for such a set; retiring them is a separate decision. Three comments still
  describe them as drawn (`skins/types.ts`, Refined's `TranscriptRow.tsx`, `session/transcriptRow.tsx`), and the
  `.ref-tool-group*` styles with their fit fix are measured by no browser file any more.
- A one-call row's title is the call's summary, which falls back to the tool's own name outside the verb table: an ask
  alone in its stretch reads "AskUserQuestion", an MCP call its id. An ask verb is carried (review A4).
- An opened running call shows "running…" but not its elapsed time in its body, and an expanded running card keeps two
  one-second clocks (review A3).
- Two browser cases fail on `origin/HEAD` as on this branch (fix round 1's evidence): `chat-foot`'s close-at-the-foot
  case, about 96 px short of the foot once in four views under load, and `project-linking-card`'s keyboard case at 1280,
  which times out every time it was run.

## 8. Fix round 1

The review of the first build found four things to fix and one ruling to apply; each was red first.

| Finding | What changed | Pinned by |
|---|---|---|
| F1, blocking: the wheel-scroll helper waited for a card row a one-call stretch no longer draws, so both wheel files were red in the browser (the fast run does not run them) | `wheel.ts`'s `openCard` opens a one-call stretch by its activity row and finds its well with no card row; it is told which path a call is drawn by and fails when the fixture stops covering it. The fixture's tall-well call stays alone in its stretch (the in-place path, the most common stretch); the short-well call now shares a stretch with a call before it (the card path) | both wheel files and every file that imports the helper, each run alone (section 5's fix-round table) |
| F2: the settled line for a stretch of two or more calls was reached by no test | a case with two calls in an earlier turn, one resultless, opened: no breathing dot, no clock, the no-result word | `tool-activity` |
| F3: an opened one-call stretch that gained a second member drew its output again from scratch, closed, and lost the focus in it | the one call is drawn through the same keyed row path as a stretch of several calls, as its card with no row and its body open (`inPlace`); the card starts open, so once the row returns the body is the same nodes, open, with its focus | `tool-activity`: the output well, focused, is the same node, still focused, and its card's row reads open, after a second call joins |
| F4: the one-call body's well renderer was pinned by no test | a one-call case with coloured output: colour spans, no escape bytes | `tool-activity` |
| F5: a declined, timed-out or interrupted ask alone in its stretch opened into its outcome's own disclosure | in place, the outcome is drawn open with a label, not a button; the header comment and this note say so | `tool-activity`: no `aria-expanded` inside the opened body, the outcome's well drawn |
| A1: images were capped at the reading edge | `.chat-item .msg-assist > p:has(> .msg-img-link, > .msg-img) { max-width: none; }`, after the prose rule and outranking it | `chat-width` (the rule), `session-polish` (a paragraph-wrapped image measured at the column at 768, 1280 and 1440) |

Also from the review: the in-place form is the ui package's own (`toolcard--in-place`, styled in `tool-card.css`), not a
class the app wrote onto a ui hook (A5), so the app's override rule is gone and the two class names are registered in the
design-system census's `OWNED` list; `ToolCallBody` is no longer exported.

Fix-round mutants, on a scratch copy whose pwa resolves the scratch ui package (a copy linked to the worktree's
`node_modules`, vite's cache included, tests the worktree's ui, so a ui mutant there survives without being tried):

| Rule removed or changed | Killed by |
|---|---|
| The in-place card starts closed | `tool-activity`, the growth case, both skins |
| No call is drawn in place | `tool-activity`, 12 cases |
| The row scope names no in-place call | `tool-activity`, 12 cases |
| A declined ask in place keeps its own disclosure | `tool-activity`, the declined case, both skins |
| A stretch's calls are never settled (the review's surviving edit) | `tool-activity`, 4 cases |
| The tool card draws its wells raw | `tool-activity`, the coloured case, both skins |
| Images capped at the reading edge again | `chat-width`; in the browser, `session-polish`'s reading case |
| The in-place card draws its own row | `tool-activity`, 2 cases; in the browser, `session-polish`'s one-row case |
| The tall well's call drawn as a card in the wheel fixture | `wheel-chain-well`: the helper's path check |

Fix-round evidence, on this branch's tree before the push: each file run alone through the fleet runner
(`--maxWorkers=2`). A case that failed while the box's load stood at 20 to 42 was run again alone; where it failed
again, the same case was run on a clean export of `origin/HEAD`.

| Run | Result |
|---|---|
| pwa unit: `tool-activity`, `chat-width` | 67, 10 passed (the F2 to F5 and A1 cases red first) |
| pwa unit readers: `ask-live`, `chat`, `chat-item-boundary`, `tool-well`, `tool-well-plan`, `tool-summary`, `transcript-rows` | 16, 74, 6, 18, 23, 7, 8 passed |
| pwa unit readers: `mail-rows`, `chat-history`, `same-row`, `stretch-join`, `pasted-turn`, `refined-session` | 89, 11, 12, 10, 30, 10 passed |
| pwa guards: `ui-package-boundary`, `ui-package-names`, `design-system-boundary`, `hover-states`, `skin-axis-census`, `shape-census`, `role-census`, `control-census`, `w7-storage-keys` | 26, 5, 17, 42, 5, 7, 10, 13, 25 passed |
| pwa contrast: `contrast`, `review-contrast` | 383, 7 passed: ALL PASS |
| Type checks: pwa `tsc --noEmit -p .`, ui `npm test` | clean |
| Browser, the wheel helper's files: `wheel-chain-well`, `wheel-chain-chip` | 8, 16 passed |
| Browser, the wheel helper's files: `wheel-chain` | 39 of 40; the one left, the prose control (Instrument, Phosphor, 1280), timed out waiting for the transcript at a load of 42, and passed alone |
| Browser, the helper's rig (`projectLinkingCardRig.ts` imports its `Rig` type): `project-linking-card-wide`, `add-project-sheet` | 10, 7 passed |
| Browser, the helper's rig: `project-linking-card` | 11 of 12; the keyboard case at 1280 (a Settings page, which this wave does not reach) timed out three times alone, and times out at 120 s on `origin/HEAD` too |
| Browser: `session-polish`, `tool-group-fit`, `chat-width`, `chat-links` | 80, 16, 46, 14 passed |
| Browser: `tool-activity` | 44 of 48 at a load of 42; the four frame-by-frame cases fell short by whole 12 px steps (the animation frames did not run in time, nothing was set back) and passed alone at a load of 4 |
| Browser: `tool-well-colour` | 16 passed alone (its first run died at start-up) |
| Browser readers: `item-reading`, `mail-rows`, `instrument-desk`, `ask-inline`, `lanes-row`, `overview-card`, `overview-phone` | 42, 26, 33, 500 (12 skipped), 89, 50, 18 passed |
| Browser readers: `chat-history` | 45 of 46; the paging walk missed the last row once under load, and its block passed alone |
| Browser readers: `chat-foot` | 21 of 22; the close-at-the-foot case (Refined, 390) left the reader 96 px above a row that came 150 ms after the close. Its block passed alone twice, 4 of 4, and on `origin/HEAD` the same case fails the same way (Instrument, 1280, 97 px). The stretch it closes has three calls, drawn by the card path this round leaves as it was |

Browser mutants, on the scratch copy described above, each against the case named in the table: the image rule removed
went red at `session-polish`'s reading case (Instrument, light, 1280: the image 371 px narrower than the column); the
in-place card drawing its own row went red at its one-row case (Refined, Phosphor, 1280: a second disclosure); the tall
well's call named as a card went red at `wheel-chain-well`'s path check (Refined, Phosphor, 1280).

Start-up failures: several browser runs died before running a test, while the fleet's shared test slice stood at its
memory cap (other sessions' suites, about 9.6 of 10 GiB). The first comparisons with `origin/HEAD` died that way; the
ones in the table waited for 4 GiB free in the slice.
