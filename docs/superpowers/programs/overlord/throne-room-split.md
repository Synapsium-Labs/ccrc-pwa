# Overlord wave 299: the Throne Room is the session, its controls are in Settings

Run 4702 split the Overlord's place into two screens, on the operator's steer of 2026-12-02 ("Overlord settings screen and the
actual overlord session must be two separate screens surely?") and the coordinator's answer to it. It is one pull request: the
console change and one dated paragraph in the design (`2026-11-09-overlord-design.md`, after C8's list and in Table 4a). Its
one server change is fix round 1's F2, ruled by the coordinator: the stopped push's words and url, one line of the server that
reads them, and the server assertions that pin them. No deviation number was allocated, so each departure below has a slug, and the coordinator mints its
number when it folds this note into the ledger.

This piece adds no dependence on the coding harness: it is console layout and console tests only, and reads nothing Claude Code
writes.

## What the build made

| Where | What |
|---|---|
| The Throne Room (`OverlordPlace.tsx`, `ThroneParts.tsx`) | A slim header: the face (at scale 2), the name, the designation word, the readiness part with its since and Pause, and a gear door that runs the registry's `go-settings-overlord` command. Under it, each latch that holds the rung, in one line with a link to Settings, and, with no Overlord designated or after a failed first start, one sentence that links to where Start lives. Then the restore banner and the act head line. Then the body: the report parts (since you were last here, the portfolio strip, the capacity line) and the chat |
| The rail or the panel (`overlord.css`, `reportsFold.ts`) | A container query on the place: from 52rem the report parts are a 17rem rail beside the chat; below it they are a panel above the chat with a toggle, folded or open per device under one key through the storage port. The fold is folded by default since fix round 1 (the panel was open by default in round 1), the open panel scrolls inside a 40dvh cap, and a stored fold never hides the rail |
| Settings › The Overlord (`OverlordSection.tsx`, `overlordCards.tsx`) | Two cards after the Overlord's own: its session (`BodyPart`: Start, Open, Rebind, Restart, "Rebind anyway") and the autonomy ladder (`LadderPart`: the rungs, a latch's Clear). Each runs its stepped acts through the section's one step-up as its own card's (`useCardStepUp`), so the step is drawn in the card that asked. The designation card loses its links to the place's Start and Rebind, and its purpose line no longer sends them there |
| `useLadderDoors` | Takes `null` where its host draws no raise (the Throne Room, whose only ladder door is Pause): a stepped act then runs as it is |

### The card order

The Overlord, its session, the autonomy ladder, then the model class, the account set, the renewal backstop, the response
retention, the account facts, the decision model's cards and the private-name list, as before. The cards that act on the
Overlord's life come first (who it is, starting and binding it, how far it may act alone), because those are what the Throne
Room's notes link to; the cards that configure it follow.

### The width

The rail appears at a place width of 52rem. The chat's reading measure is about 34rem, the rail is 17rem, and the gap is one
step; 52rem is their sum, rounded up. A 1280 px desk leaves the place about 54rem beside the fleet column, so a desk draws the
rail, and a phone, a tablet in portrait and a narrow desk window draw the panel. A container query measures the place itself,
not the window, so the fleet column's width never decides it.

## Departures

| Slug | What and why |
|---|---|
| `parts-stay-in-overlord-folder` | `BodyPart` and `LadderPart` stay in `pwa/src/overlord/`; Settings' new cards draw them. No file moved, so their own suites (`overlord-body-part`, `overlord-ladder-part`) stay as they are and pin the moved controls' behaviour unchanged; the new tests pin where they are drawn |
| `latch-link-opens-the-section` | The latch line's link opens Settings › The Overlord, not the ladder card itself: a `#` fragment is outside the router's `navigate` contract. The ladder card is the third card, near the top of the section |
| `w7-storage-keys-not-touched` | `pwa/test/w7-storage-keys.test.ts` was claimed by another run when this one started, so the fold's key is not added to it. That test scans nothing for owners: it imports a hand-kept owner list and pins a literal key list, so it stays green without the fold's key. The scanning census is `server/test/census-w7/pwa.ts#storageOwnersIn`, which counts a file that names `localStorage` directly; `reportsFold.ts` goes through the storage port, so it is not counted there either. The fold key's form is pinned in `overlord-place.test.tsx` instead (fix round 1, review 4713 m6) |

## Tests

| Suite | What it pins |
|---|---|
| `overlord-place.test.tsx` (new) | The census: in seven designation states by three ladder states, no Start, Open, Rebind, Restart, rung or Clear on the place, and Pause and the gear in the header; the source imports neither moved part nor any step-up. The header's order; the gear runs the registry's command; the start note and its link; the latch line; the reports' order and the chat outside them; the slots' order; the toggle's state, its region and the device's memory |
| `settings-overlord.test.tsx` | The card order; the designation card's purpose line; the session and ladder cards in every state; Rebind's step-up in the session card, Rebind anyway's arguments, Start's refusal, Restart with no step-up; the ladder's rungs and Clear, a raise's and a Clear's step-up in the ladder card, Off in one tap |
| `settings-frame.test.tsx` | The section's card titles gain the two cards |
| `overlord-place.browser.test.ts` | At 320, 360, 390, 768, 899 and 1280 px in both skins and palettes: no sideways scroll, the tap floor, the readiness label's contrast, no moved control, and a panel above the chat at 320 to 768 px and a rail beside it at 1280 px; the fold survives a reload. 130 cases, green, run alone |
| `settings-overlord.browser.test.ts` | The ladder read, the two cards, the exact control counts (bound 31, none 25, W2 72), Start's form, and "Rebind anyway", moved here from the place's file. 100 cases, green, run alone |

### Mutation rows

Each mutation was applied by hand, its suite run, and the change reverted; both suites were green again after.

| Mutation | Red |
|---|---|
| The place draws the ladder part | The census, 21 of 21 state rows ("no ladder part"), and the source census |
| The gear leaves the header | The header order and the gear cases |
| The fold's write stores nothing | The fold case and the write answer case |
| `startNoteOf` answers nothing | Both start note cases |
| `latchHoldsOf` answers no latch | The latch line case |
| `useCardStepUp` never names its card | Rebind's, a raise's and a Clear's step-up cases |
| The session and ladder cards swap | The card order case |

## Fix round 1 (review 4713, ruled by the coordinator)

| Item | What changed |
|---|---|
| F1 | The C8 "While it starts" sub-bullet is out of this pull request: it cites sections the wave-300 amendment defines, which are not on `main`. That amendment places it when it lands |
| F2 | The stopped push that offers Restart says "Restart it in Settings › The Overlord." and opens `/settings/overlord`; the push without Restart keeps its body and the home url. `READINESS_PUSH_TEXT.url` is now one url per variant, read by `readinessPushOf`, so the server's one line that reads it changed with it, and the payload's pins in three server suites moved in the same commit |
| F3 | The place's own source scan reads the whole text of `OverlordPlace.tsx` and `ThroneParts.tsx`, comments stripped, so a wrapped import, a lazy one or a re-export is caught; the scan has its own case that it sees those forms. The DOM census also asserts no step-up is drawn on the place |
| C | The header's state word agrees with a bound Overlord's readiness (`placeWordOf`, `BOUND_READINESS_WORDS`): stopped, cannot run, restarting, renewing, off, or no session, else running. A bound Overlord whose readiness reads dead draws one line under the header, before the latch lines (`StoppedNote`): "It has stopped: Restart it in Settings › The Overlord." when Restart would act, or "It has stopped, restarting repeatedly: Rebind it in Settings › The Overlord." when it would not. Stranded draws no line: its fix is accounts, not a restart, and the readiness part says its cause |
| D | The report panel starts folded, so a phone opens on the chat; the open panel scrolls inside a 40dvh cap. On the place the chat's composer is sticky to the foot of the screen, above the phone bar (the ledgers' sticky foot rule, scoped to the place; the chat's own stylesheet is untouched), so a long thread never pushes it off the first screen |
| m1 | The design's paragraph and the sentence above Table 4a say the latch and stopped lines sit under the header |
| m6 | The `w7-storage-keys-not-touched` row says what that test is, and the fold key's form is pinned |
| m11 | A case presses Pause on the place, the one host with no step-up: one call, no step-up drawn |
| m14 | The Settings suite resets the ladder's sequence pair in `beforeEach` |

Two further edits the round needed:

- `pwa/browser/overlord-chat.browser.test.ts`: its receipt case assumed the chat sits below the fold of the place at 1280 px, which held while the report cards were stacked above the chat. Since this wave the chat is on the first screen of a desk, so the case now opens on a 240 px tall screen, and asserts that no reply is on screen before it waits. Measured red on this round's tree before that change; not measured at the round-1 tip, whose pull request run did not run the real-Chrome tests.
- `placeWords.ts`' stopped check reads the readiness word through a table (`STOPPED_WORDS`), because the body part's refusal ratchet refuses a word compared to a literal in that file.

### Mutation rows, fix round 1

| Mutation | Red |
|---|---|
| `ThroneParts.tsx` re-exports `BodyPart` in a wrapped form | Its source scan case |
| `OverlordPlace.tsx` adds a lazy import of `LadderPart` | Its source scan case |
| A `data-step-up` mark on the place (on the gear) | The census, 21 of 21 rows on "no step-up" |
| `placeWordOf` always answers the designation's word | The six readiness word cases |
| `stoppedNoteOf` answers nothing | Both stopped line cases and the order case |
| Restart and Rebind swapped in `stoppedNoteOf` | Both stopped line cases |
| `readReportsOpen` back to open by default | The fold case and the fold reader's case |
| The fold key renamed | The key pin |
| The no-step-up host never runs its act | The Pause case |
| The push with Restart opens `/` again | Two cases in the readiness notices suite, one in the readiness lane suite, one in the notice suite |
| The composer is not sticky | The composer case, at 390 and 1280 px in both skins (4) |
| The open panel has no cap | The fold case in both skins (2) |

## Fix round 2 (review 4725, ruled by the coordinator)

| Item | What changed |
|---|---|
| F1 | The stopped line is decided by the readiness row's `why` through a table (`DEAD_WHY_LINE`, a full record over `ReadinessDeadWhy`, a new type in `shared/overlord-readiness.ts`: the decider's three own words and the dead causes), never by `restartable` alone. First match: a start or rebind pending inside its deadline says "It has stopped, and a rebind is under way: Follow it in Settings › The Overlord." (both doors refuse then); a third restart in the hour says "restarting repeatedly: Rebind it"; a body down past its restart bound says "It has been down past its restart bound, and is still being restarted: Follow it"; any other cause, or a why this build does not know, says "Restart it" when Restart would act and "See what can be done" when it would not. The pending line reads the clock with the body part's tick (30 s) while an attempt is pending |
| F2 | The chat is sized, not overlaid. `OverlordPlace` measures where the chat starts inside the box that scrolls the place (the shell's detail pane on a desk, the window on a phone) and that box's visible height, and publishes both as custom properties; the stylesheet sets the chat's height from them, less `--safe-bottom`, with a 12rem floor, and lifts the thread's own 70dvh cap. The thread scrolls inside the chat and the composer sits at its foot, under the newest messages. The sticky composer is gone |
| F2, the pin | `OverlordChat.tsx` keeps a thread read at its foot at its foot when the thread's box changes size (a `ResizeObserver` beside its existing pin, same `pinned` flag). Without it a line that appears above the chat after load shortened the thread under the reader and clipped the newest message; measured red in all four real-Chrome runs before the change |
| F2, the receipt observer | Not rerooted: the observer is viewport-rooted, and an intersection is clipped by every scrolling ancestor, so a reply the thread clips is not seen. Pinned by a real-Chrome case: a reply inside the window's bounds but wholly outside the thread's box posts no receipt in 2.5 s, and posts one once scrolled into view |
| F3 | Measured: with a 34 px bottom inset set on the shell from the first paint, the composer ends at the inset's foot (the bar's top less the inset, or the desk pane's foot less it), and the gap under its input is the same as without the inset. No band shows, so the stylesheet needed nothing for it |
| F4 | Stale rows for the word and the line |
| F5 | The design's sentence on the push's url says it opens Settings › The Overlord when it carries Restart, the place otherwise |
| F6 | `BOUND_READINESS_WORDS` is a full record over the readiness words (`null` keeps the designation's word), so a new word fails to compile |

Departures this round:

| Slug | What and why |
|---|---|
| `chat-pin-on-resize` | `pwa/src/overlord/OverlordChat.tsx` is outside the round's named scope (the place's files). It owns the thread's pin, so the pin's resize arm goes there rather than into the place (one owner of where the thread is scrolled). Claimed for this run |
| `desk-pane-foot` | On a desk the place scrolls inside the shell's detail pane, whose foot one skin draws above the window's foot (a strip under it), so the fill measures the box that scrolls the place, not the window |
| `chat-floor-12rem` | When the lines above the chat leave it less than 12rem on the first screen, the chat keeps 12rem and the page scrolls to the composer |

Carried, no change here:

- F7: the stopped line says "Restart it in Settings" while the anchor slot is lowered, where the Restart door refuses; `restartable` ignores the anchor by design, the door owns that refusal and Settings shows it.
- F8: the stopped push without Restart opens `/`, which reaches the Throne Room only while the designation read succeeds, and its stopped line then sends the operator on to Settings: two hops.
- The decider's own dead whys (`third-restart`, `restart-bound`, `asleep` in `server/src/coord/overlordReadiness.ts`) are literals, not typed against `ReadinessDeadWhy`, so a new why there reads as a cause on the console until it gets a row.
- Review 4741 S1: the stopped push without Restart says "It is restarting repeatedly" for any cause it carries, picked by `restartable` alone, so a `restart-bound` row, and the other whys while an attempt is pending, get those words; a neutral body would move the payload pins in the readiness lane and notice suites.

### Mutation rows, fix round 2

| Mutation | Red |
|---|---|
| `third-restart` reads as a cause | Its line case and the stale line case |
| `restart-bound` reads as a cause | Its line case |
| No pending branch | The three pending cases |
| The pending deadline ignored | The overdue case |
| `placeWordOf` drops its stale branch | The stale word case |
| `stoppedNoteOf` drops its stale branch | The stale line case |
| A readiness word without a row in `BOUND_READINESS_WORDS` | The type check, its running case and the full-record case |
| A dead why without a row in `DEAD_WHY_LINE` | The type check |
| The fill publishes nothing | Every chat-first case, 12 of 12 |
| The chat's height ignores `--safe-bottom` | The composer and late-line cases at 390 px, and the inset case at both widths (8 of 12) |
| The chat's resize pin does nothing | The late-line case at both widths, in both skins |
| A seen check by the reply's box against the window alone (a poll that ignores clipping) | The clipped-reply case at both widths |

The first six were applied with `sed` and put back from a copy (byte-identical, checked), not with the file tools; the rest with the file tools.

## Fix round 3 (review 4741, ruled by the coordinator)

| Item | What changed |
|---|---|
| F1 | The chat's fill observes the box that scrolls the place as well as the place. On a desk that box is the shell's detail pane, a grid row under the accounts strip, and the strip grows and shrinks on its own (Show more, telemetry arriving, a banner) while the window and the place keep their size, so the chat kept a stale height and its composer ended below the pane's foot (measured 59.5 px below it). The observer follows the box as the width changes which box scrolls; a measure that changes nothing writes the same values, so it settles. A real-Chrome case at 1280 px in both skins grows the strip 60 px after load |
| F2 | A pending record past its deadline still stands until the deadline sweep clears it, and Rebind refuses on any pending record, overdue or not. So while one stands the stopped line never says "restarting repeatedly: Rebind it": a third restart reads as a cause then, "Restart it" when Restart would act (it treats an overdue attempt as over) and "See what can be done" when it would not. A body down past its restart bound keeps its line |
| F3 | A reply is seen when half of it is visible, or when it fills half of the box it is read in: the viewport, or the thread that scrolls it when that is shorter. Since round 2 sized the thread to the first screen, a reply taller than twice a short thread could fill neither, and was never reported opened. The intersection is still clipped by the thread, so a reply the thread clips still reads nothing. Without a laid-out thread (jsdom) the viewport alone is the box, as before. Claimed for this run: `pwa/src/overlord/ChatReply.tsx` |
| F4 | The long-thread and inset cases wait two animation frames before reading the boxes, as the late-line case does, so they read the chat after the place's observer has re-measured it; each run alone five times, green, at a load average near 19 |
| S1 | Carried, one line beside F8 |

### Mutation rows, fix round 3 (each applied and put back with the file tools)

| Mutation | Red |
|---|---|
| The scrolling box is not observed | The strip-grows case, at 1280 px in both skins (the composer 59.5 px below the pane's foot) |
| A third restart says Rebind while an overdue pending record stands | The two overdue third-restart cases (restartable and not) |
| The tall reply's box is the viewport alone | The tall-reply case at 390 and 1280 px |

The two-frame settle has no mutation row: it removes a race that only a loaded box shows, so its evidence is the five clean runs of each case alone.
