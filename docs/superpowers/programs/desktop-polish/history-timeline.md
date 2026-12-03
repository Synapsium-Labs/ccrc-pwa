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
| `pwa/src/session/HistoryTab.tsx` | Draws the journal as a timeline: an ordered list of days, each an `h3` heading over its own list of rows. A row is one `button` (the dot, one sentence, the short time), `aria-expanded` and `aria-controls`; a tap, Enter or Space opens the event in place and the same control folds it. Opened, an event shows Observed and Declared side by side, the corroboration word (`disagrees` in its own colour), the verb, and the refusal sentence when there is one. A gap is a row of its own: its line says it is a gap and its span, and opened it says why and the journal's own detail line. The fetch-on-open, the `live` flag, the shape guard, the interleave sort (an undated row sinks to the end, now under "No time recorded") and the sheet's focus, Escape and return are unchanged. The timeline scrolls on its own, inside the sheet's body and under its title; once the rows are drawn that scroller is taken to its end, which moves no focus and leaves the title in view (fix round 1, section 5). |
| `pwa/src/session/journalWords.ts` | Every word of the sheet: `eventSentence` (one plain sentence per act and outcome, `ACT_VERB` beside `ACT_WORD`, both total over the act union), `outcomeTone` (the dot's tone, `unknown` for a token this build does not know), `agoWord` (on the shared `elapsedShort` ladder), `exactWhen`, `dayWord` (Today, Yesterday, else weekday and date, the year only when it is not this one), `gapLine` and `GAP_REASON_WORD`, `observedWords` and `declaredWords` (moved out of the component), and `HISTORY_WORDS`. `OUTCOME_GLYPH` and `outcomeGlyph` are gone: the outcome is now said in the sentence's words beside the dot's tone, so no outcome is read out of colour alone. `ACT_WORD.gc` reads `garbage collected` (it read `gc pass`, which made the sentence "Gc pass"). |
| `pwa/src/session/history-timeline.css` | New, beside the component. The line is each row's own `::before` stretch, solid for an event and dashed for a gap. The dots are a border the dot's width wide in `currentColor`, in the existing text tones: done `--status-busy-text`, refused `--status-attention-text`, failed `--status-dead-text`, an intent a ring in `--ink-secondary`, an unmodelled outcome `--ink-tertiary`, a gap a dashed ring. No new colour token, no `tokens.css` edit. A row's control is 44 px tall at any width with a touch screen, and 32 px only at 900 px and wider with a fine pointer (`(min-width: 900px) and (pointer: fine)`); it lifts to `--bg-hover` under a mouse (inside `(hover: hover)`) and sinks to `--bg-pressed`. The opened panel paints `--bg-raised`. |
| `pwa/src/session/chat.css` | The old History block (its comment and twelve `.history-*` rules) is deleted, and nothing else: the stylesheet's holder in the conversation wave agreed to this exact hunk riding this pull request. |
| `pwa/test/contrast.test.ts`, `pwa/test/role-census.test.ts` | The nine old `.history-*` entries leave the grandfathered uncovered census and the six leave the role census; the new stylesheet joins the contrast suite's app sheet list and the role census (`.htl .htl-head` the row label's role, the day heading, the short time and the opened panel the meta role). |

How the contrast gate measures the new rules (measured): `.htl` repeats the sheet's own ground (`--bg-sheet`) beside its
ink and the opened panel paints `--bg-raised` beside its ink, so every new ink, each dot's included, is grounded by the
auditor's named-ancestor route and measured in every palette at the 4.5 text floor. The gate reads ALL PASS; its
uncovered census fell from 193 to 184 rules because the nine old History rules, which it could not ground, are gone. The
lowest new pair is `--ink-tertiary` on `--bg-raised` at 4.52 (two dark palettes), the design system's own tertiary pair.

The span of a gap: the journal measures a gap as a byte range (`lostFrom`, `lostTo`), not a time range, so the gap's line
says the bytes lost ("3 kB lost", in the fleet's one size spelling) or "size unknown" when the range could not be bounded. The dashed stretch is drawn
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
| this branch after fix round 1 | 401 (the gap line now says whose record it is) |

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

## 5. Review fix round 1

The review found nothing that blocks. The coordinator ruled that this round takes two of its rulings and the cheap
fixes; F9 (the line drawn per row) and F10 (test strength) are carried, filed by the coordinator.

| Finding | What changed (measured) |
|---|---|
| F1, whose record a gap is | The journal's gaps are box-wide: the read filters events by session but answers every gap, and a gap carries no session. The gap line now says so: "Gap in the box's record · 3 kB lost". The opened gap keeps the journal's own detail line. |
| F2, a disagreement at rest | A disagreeing row carries `data-corr="disagrees"`, and its control draws a small notch in the attention tone on the dot's top right corner (a border in `currentColor`, measured by the contrast gate, lowest 5.92). The word "disagrees" is said to a screen reader beside the sentence. No visible text is added at rest. |
| F3, the exact time in plain view | An opened event or gap draws its exact time first, for a reader with no hover. `exactWhen`'s comment now says so. |
| F4, a colour check that can red | The browser check pins the disagreement word's colour to the attention tone, read from a probe, and not to the tertiary ink. Before, it only checked that the colour differed from the sentence's ink. The review's own mutant (tertiary ink, tint kept) is now killed (M24). |
| F5, one size spelling | The gap's span uses the fleet's `humanBytes`, so the second byte formatter is gone; its two pinned strings moved with it ("3 kB", "300 B"). |
| F6, F7, F11 | Two stale comments, one in `fleet/runWords.ts` and one in `screens/updates.tsx`. Section 1's sentence about the 32 px row now names its fine-pointer condition. Two of the three blank lines left in `chat.css` are gone, with that file's holder's yes. |
| F8, the title stays in view | The timeline is its own scroller under the sheet's title, capped to leave the panel's own furniture room within the panel's cap, and it reaches a ring's width past its content as the sheet's body does. Opening takes only that scroller to its end, so the sheet's body stays at its top and the title stays in view; when everything fits, nothing scrolls. The sheet primitive is unchanged. |

Red first (measured): five jsdom cases and all twelve browser cases failed on the round's starting head, each on the
fix it pins, and pass now.

| Mutant | What it breaks | Killed by |
|---|---|---|
| M17 | the gap line no longer says whose record | `journal-words`: a gap in the box's record |
| M18 | a disagreeing row loses `data-corr` | `history-tab`: marks a disagreement at rest |
| M19 | the disagreement is no longer said at rest | `history-tab`: marks a disagreement at rest |
| M20 | an opened row draws no exact time | `history-tab`: the exact time in plain view |
| M21 | a second byte formatter again | `journal-words`: a gap in the box's record |
| M22 | the at-rest mark is not drawn | browser: one mark, on the one disagreement |
| M23 | the mark in the tertiary ink | browser: the mark is in the attention tone |
| M24 | the review's mutant: `disagrees` in the tertiary ink, the tint kept | browser: the disagreement wears the attention tone |
| M25 | the timeline has no cap of its own | browser: the newest event is in view |
| M26 | the timeline is not taken to its end | browser: the newest event is in view |
| M27 | the round's starting behaviour: no cap, the newest row scrolled in through the sheet's body | browser: the sheet's title is in view |

Evidence, each file alone through the fleet test runner with the local flag (measured):

| Suite | Result |
|---|---|
| `history-tab`, `journal-words` | 22, 13 passed |
| browser `history-timeline` | 12 passed, 13 with the picture case on |
| the contrast gate | ALL 13644 PASS; uncovered 184, unchanged |
| `contrast`, `review-contrast`, `role-census`, `tap-targets`, `hover-states`, `focus-ring`, `css-vars`, `utility-pairs`, `base-defaults`, `hook-class-collision`, `shape-census`, `motion-reduced`, `skin-axis-census`, `skin-boundary`, `skin-identity`, `design-system-boundary`, `ui-package-boundary`, `w7-storage-keys`, `screens-back-edges`, `sheet-ring-room`, `sheet-desktop-arm`, `dialog-sheet`, `drawer-view`, `docs-drawer-seam`, `chat-memo`, `render-fanout`, `session-screen-refusals` | all passed |
| `control-census`, `markup-census`, `session-flows` | 13, 11, 13 passed with a longer case timeout; at the default 5 s they lost cases to timeouts while the box's load stood above 20 |
| `ink-tiers` | 8 of 9 passed; one case timed out at its own 30 s twice at a load of 35. It reads the palette seeds, which this branch does not touch: unmeasured here, left to CI |
| pwa `tsc --noEmit` | clean |
| server `single-definition-pin` and the `single-definition` directory, in one run with a longer case timeout | 59 files, 1805 passed |

Characters drawn at rest on the fixture: 401 in every view. The pictures before and after this round (390 and 1280 px,
both skins, both palettes, closed and opened) are kept under the worker's temp root, not committed.

## 6. Review fix round 2

The second review found nothing that blocks. The coordinator ruled that this round takes three small things it
measured; the rest (F14, F16 to F20) is carried and filed by the coordinator.

| Finding | What changed (measured) |
|---|---|
| F12, the sheet's body scrolled 4 px | The timeline's negative margin reached 4 px below it, so the sheet's body overflowed by that much, even when everything fit. The margin is now on the top and the sides only, and the room at the foot is padding inside the timeline's own box. The body's overflow is 0 with the timeline capped (twenty events) and with everything fitting (four events), at 390 and 1280 px in both skins. |
| F13, the mark against its dot | On a refused row the mark and the dot share the attention tone, and the two merged into one shape. The mark is now a 7 px disc with a 1.5 px ring of the sheet's own ground (a box-shadow, no new token), so it reads as a disc of its own by its edge on every dot. With its ring it starts 6.5 px in, past the line, which ends 6 px in; it ends 16.5 px in, before the sentence. The fixture's refused row now disagrees too, so the pictures show both a done and a refused dot with the mark. The contrast gate still reads ALL PASS, the mark lowest 5.92. |
| F15, scroll padding | The timeline's `scroll-padding` keeps a row that Tab brings in a ring's width from its edge. |

Red first (measured): twelve browser cases failed on the round's starting head: the body's overflow of 4 in both
scroll cases, and no ring on the mark. All pass now.

| Mutant | What it breaks | Killed by |
|---|---|---|
| M28 | the negative bottom margin back | browser: the sheet's body has nothing to scroll (capped and fitting) |
| M29 | the mark's ring removed | browser: the mark's ring is drawn in the sheet's ground |
| M30 | the ring in the attention tone, not the ground | browser: the mark's ring is drawn in the sheet's ground |
| M31 | the mark 1 px further in, its ring on the line | browser: the mark and its ring stay off the line |
| M32 | no scroll padding | browser: the timeline keeps a focus ring of room |

Evidence, each file alone through the fleet test runner with the local flag (measured): browser `history-timeline` 16
passed (17 with the picture case on); `history-tab` 22; `contrast` 384, `hover-states` 42, `shape-census` 7,
`sheet-ring-room` 2, `focus-ring` 11, `utility-pairs` 26, `role-census` 10, `tap-targets` 112, `css-vars` 3, all
passed; the contrast gate ALL 13644 PASS, uncovered 184. Characters drawn at rest: 401, unchanged. The pictures before
this round (this round's fixture on the previous round's stylesheet) and after are kept under the worker's temp root.
