# The console visual polish, round 2 part B: the conversation (desktop polish wave 228)

The task note for wave 228, written by its worker for the coordinator to fold into the ledger. It builds row R2-B of
section 3.1 of the spec `2026-12-01-overlord-console-visual-polish-design.md` (read from the read-only copy the brief
named; it lands on `main` through its own docs pull request): the session screen's transcript, in both skins. Base:
`main` at `2eb0bca69b`. Each figure below was **measured** on this branch, or on the untouched base where it says so.
The sidebar (wave 227) and the header (wave 229) are the round's other two waves, each with its own note.

## 1. What changed

| Part | What it does |
|---|---|
| The reading edge | `chat.css` declares the transcript's own measure, `.chat-item { --chat-reading-edge: 54ch }`, and the assistant's prose children (the list `prose.css`'s measure rule names: paragraphs, lists, quotes, headings, rules, callouts) read it through the registered length `--chat-prose-cap`, resolved once on `.msg-assist`, as before. It holds at every width, where the skin measure it replaces held from 900 only, so a tablet's pane reads at it too; in a pane narrower than the edge (a phone's) it is inert. The prose starts at the column's left edge, which is the header title's edge (the pilot's pin, still green). Code blocks, diffs, tables, the inline ask and tool output never read it and keep the whole column; the 300-column code line scrolls inside its block. The user's bubble keeps its side; at a desk its cap is `min(70%, the edge)`, so it is never wider than the prose beside it. |
| One row per call | An opened stretch of tool activity is one row per call, in both skins, with no run group between: `foldToolActivity`'s `inner` is the stretch's members in transcript order, and the fold no longer reads the set's grouping (`ActivityFold.runs` is gone). Refined drew its run groups there until now (a second disclosure inside the first); Instrument already drew one card per call. |
| One call, one row | A stretch of one call and no fetched card (`oneCall`) is that call's own row: the row reads the call in plain words ("Ran npm"), with no "Tool activity", no count and no second summary, and keeps its running state and its flags. Opened, it draws the call's input and result in place on the card's ground (`ToolCallBody`, the tool card's body, now its own export from `@overlord/ui`), never the call's card, whose own row would be a second disclosure. An ask's card has no disclosure of its own, so an ask alone in its stretch is drawn as its card. What the closed row draws under it is one decider, `underCard`, read by the row and by the list's estimate (`shapeOf`) alike: the first entry that wants the reader, as before, except that a one-call row says a failure as its flag ("1 failed") rather than drawing the same call again as a card under itself; the question asked now is still drawn under it, with its Answer. |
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

Each on a scratch copy of this branch's tree, one mutant at a time, the named files run through the fleet runner.

| Rule removed or changed | Killed by |
|---|---|
| `oneCall` never true (every stretch titled "Tool activity" and opened as cards) | `tool-activity`, 8 cases |
| `oneCall` ignores fetched mail cards | `mail-rows`, 2 cases |
| `underCard` draws a one-call row's failure again as a card under it | `tool-activity`, 3 cases |
| `underCard` drops the question asked now under a one-call row | `tool-activity`, 2 cases |
| The fold puts run groups back inside a stretch | `tool-activity`, 2 cases |
| A one-call row's title keeps " — failed" (the flag already says it) | `tool-activity`, 1 case |
| A one-call row still counts its call | `tool-activity`, 3 cases |
| An opened one-call row draws the call's card (a second disclosure) | `tool-activity`, 6 cases; in the browser, `session-polish`'s one-row case |
| An opened stretch holding only an ask draws its raw input and result, not its card | `tool-activity`, the case added for it (it survived the first pass) |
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
  set does. They stay, with their tests, for such a set; retiring them is a separate decision.
