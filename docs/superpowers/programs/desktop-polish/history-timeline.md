# The History sheet as a vertical timeline (desktop polish wave 230)

The task note for wave 230, written by its worker for the coordinator to fold into the ledger. It builds the
"History becomes a timeline" bullet of section 2.8 of `docs/superpowers/specs/2026-11-29-session-overview-card-design.md`,
read from the read-only copy the brief named (the spec lands with the programme's ledger pull request). The operator, on
2026-12-03, about the sheet History opens: "can we make the popup that comes up look a LOT nicer, maybe like a vertical
timeline or something, more visual, less busy text"; they approved the design the same day. Each claim says whether it
was **measured** on this branch or **inferred**.

## 1. What changed

| File | What it does now |
|---|---|
| `pwa/src/session/HistoryTab.tsx` | Draws the journal as a timeline: an ordered list of days, each an `h3` heading over its own list of rows. A row is one `button` (the dot, one sentence, the short time), `aria-expanded` and `aria-controls`; a tap, Enter or Space opens the event in place and the same control folds it. Opened, an event shows Observed and Declared side by side, the corroboration word (`disagrees` in its own colour), the verb, and the refusal sentence when there is one. A gap is a row of its own: its line says it is a gap and its span, and opened it says why and the journal's own detail line. The fetch-on-open, the `live` flag, the shape guard, the interleave sort (an undated row sinks to the end, now under "No time recorded") and the sheet's focus, Escape and return are unchanged. Once the rows are drawn the newest row is scrolled into view (`scrollIntoView`, which moves no focus). |
| `pwa/src/session/journalWords.ts` | Every word of the sheet: `eventSentence` (one plain sentence per act and outcome, `ACT_VERB` beside `ACT_WORD`, both total over the act union), `outcomeTone` (the dot's tone, `unknown` for a token this build does not know), `agoWord` (on the shared `elapsedShort` ladder), `exactWhen`, `dayWord` (Today, Yesterday, else weekday and date, the year only when it is not this one), `gapLine` and `GAP_REASON_WORD`, `observedWords` and `declaredWords` (moved out of the component), and `HISTORY_WORDS`. `OUTCOME_GLYPH` and `outcomeGlyph` are gone: the outcome is now said in the sentence's words beside the dot's tone, so no outcome is read out of colour alone. `ACT_WORD.gc` reads `garbage collected` (it read `gc pass`, which made the sentence "Gc pass"). |
| `pwa/src/session/history-timeline.css` | New, beside the component. The line is each row's own `::before` stretch, solid for an event and dashed for a gap. The dots are a border the dot's width wide in `currentColor`, in the existing text tones: done `--status-busy-text`, refused `--status-attention-text`, failed `--status-dead-text`, an intent a ring in `--ink-secondary`, an unmodelled outcome `--ink-tertiary`, a gap a dashed ring. No new colour token, no `tokens.css` edit. A row's control is 44 px tall on a phone and 32 px at 900 px and wider; it lifts to `--bg-hover` under a mouse (inside `(hover: hover)`) and sinks to `--bg-pressed`. The opened panel paints `--bg-raised`. |
| `pwa/src/session/chat.css` | The old History block (its comment and twelve `.history-*` rules) is deleted, and nothing else: the stylesheet's holder in the conversation wave agreed to this exact hunk riding this pull request. |
| `pwa/test/contrast.test.ts`, `pwa/test/role-census.test.ts` | The nine old `.history-*` entries leave the grandfathered uncovered census and the six leave the role census; the new stylesheet joins the contrast suite's app sheet list and the role census (`.htl .htl-head` the row label's role, the day heading, the short time and the opened panel the meta role). |

How the contrast gate measures the new rules (measured): `.htl` repeats the sheet's own ground (`--bg-sheet`) beside its
ink and the opened panel paints `--bg-raised` beside its ink, so every new ink, each dot's included, is grounded by the
auditor's named-ancestor route and measured in every palette at the 4.5 text floor. The gate reads ALL PASS; its
uncovered census fell from 193 to 184 rules because the nine old History rules, which it could not ground, are gone. The
lowest new pair is `--ink-tertiary` on `--bg-raised` at 4.52 (two dark palettes), the design system's own tertiary pair.

The span of a gap: the journal measures a gap as a byte range (`lostFrom`, `lostTo`), not a time range, so the gap's line
says the bytes lost ("2.5 KB lost") or "size unknown" when the range could not be bounded. The dashed stretch is drawn
where the gap was recorded among the events (inferred: a time span between the neighbouring events would be a derived
window, not a measured loss, so it is not shown).

## 2. Less text at rest (measured)

The characters drawn by the open sheet, at rest, on the browser file's fixture journal (twenty events over three days,
one gap, one disagreement), counted as the sheet's rendered text less what only a screen reader hears, whitespace
excluded, the same at 390 and 1280 px, both skins and both palettes:

| | Characters drawn at rest |
|---|---|
| `main` (before) | 2116 |
| this branch (after) | 399 |

## 3. Red first, and the mutants

Red first (measured): the rewritten `history-tab` and `journal-words` cases and the new browser file were run against
`main`'s component before it changed. Twenty-five jsdom cases failed (every new word and every timeline shape), and all
twelve browser cases failed (no `.htl-event` rows were drawn). All of them pass on this branch.

Each new guard was then broken on a scratch clone under the session's temp root (never the work tree), one exact text
replacement at a time, and its suite run against the mutant. Every kill below failed on a named assertion, not a file
that did not load; the unmutated clone passed each suite first.

| Mutant | What it breaks | Killed by |
|---|---|---|
| M1 | the sentence is the bare act word for every outcome | `history-tab`: one sentence at rest |
| M2 | no day grouping | `history-tab`: day headings, oldest first |
| M3 | an event's detail drawn at rest | `history-tab`: one sentence at rest |
| M4 | Declared dropped, observed alone (a "who") | `history-tab`: side by side (R3) |
| M5 | an undated row no longer sinks | `history-tab`: em dash, last, under "No time recorded" |
| M6 | the exact time no longer said to a screen reader | `history-tab`: one sentence at rest |
| M7 | a gap's span dropped | `history-tab`: a gap is a stretch with its span |
| M8 | nothing said under a minute | `journal-words`: short relative time |
| M9 | "Yesterday" never said | `journal-words`: day headings |
| M10 | the gap's stretch solid, not dashed | browser: line, dots, dashed gap |
| M11 | refused and done dots in one tone | browser: four outcomes, four tones |
| M12 | the sheet no longer opens on the newest event | browser: opens scrolled to the newest |
| M13 | Observed and Declared stacked, not side by side | browser: opened event |
| M14 | a disagreement loses its own colour | browser: opened event |
| M15 | a phone's row control below 44 px | browser: opened event, the tap floor at 390 |
| M15b | the row control loses `--tap-min` in both rules that name it | `control-census`: TOKEN claims verified |
| M16 | a dot drawn in `--ink-disabled` | the contrast gate (`design/contrast-check.mjs`): FAIL at 2.85 |

A first M15b replaced the token in the row rule only and survived, because the gap row's rule also names `--tap-min` for
`.htl-head`, which satisfies the census on its own. The census is right to accept it (that rule does carry the floor for
a gap row); the mutant was widened to both rules and killed.

The control census found one real gap during the evidence runs: the row's `<button>` was unregistered and its floor was a
literal `44px`. It now reads `var(--tap-min)`, a desk reads the rows denser only under a fine pointer (a touch screen at
any width keeps the floor), and the census entry says TOKEN.

## 4. Evidence

Each file alone, through the fleet test runner with the local flag, at this branch's code (measured).

| Suite | Result |
|---|---|
| `history-tab`, `journal-words` (changed) | 20, 13 passed |
| readers of the component: `session-screen-refusals`, `chat-memo`, `render-fanout`, `docs-drawer-seam` | 33, 10, 7, 60 passed |
| `contrast`, `review-contrast`, `role-census`, `control-census` | 384, 7, 10, 13 passed |
| `w7-storage-keys`, `design-system-boundary`, `ui-package-boundary`, `hover-states`, `skin-axis-census` | 25, 17, 26, 42, 5 passed |
| the 37 other suites that read `chat.css` or walk every stylesheet (`tap-targets`, `markup-census`, `shape-census`, `motion-reduced`, `skin-identity`, `skin-boundary`, `header`, `dialog-sheet`, `drawer-view` among them) | all passed; `markup-census` and `drawer-view` first timed out at 5 s under a full test slice and passed alone |
| the contrast gate, `node design/contrast-check.mjs` | ALL 13620 PASS (`main`: ALL 13260 PASS); uncovered 184 (`main`: 193) |
| pwa `tsc --noEmit` (browser files included), ui `tsc --noEmit` | clean |
| server `single-definition-pin`, the `single-definition` directory | 2 passed; 1800 of 1805 passed in one run, the other five timed out at 20 s while the test slice was at its memory cap (OOM kills reported). Alone: `ask-digest` 186 passed; `advance-switches` 53, `caller-identity` 4 and `docs-ring` 84 passed with a longer case timeout (103 s, 19 s and 49 s under the same load). |
| server `growth-check`, `growth-caps` | 63 passed (3 skipped), 12 passed, each alone after a first run timed out under the same load |
| browser `history-timeline` (new) | 12 passed (the picture case skips without `CCRC_SHOTS`) |
| browser `instrument-desk`, `lanes-row`, `overview-card`, `overview-phone` | 33, 89, 50, 18 passed |
| browser `session-polish` | 56 passed alone; a first run lost one case to a page that never drew its header while the slice killed a process for memory |

The pictures for the operator (closed, and with "Account swapped" opened, at 390 and 1280 px, Instrument and Refined,
Phosphor and light) were taken by the browser file's picture case on `main` and on this branch, and are kept under the
worker's temp root, not committed.
