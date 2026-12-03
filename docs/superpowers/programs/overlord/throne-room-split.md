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
