# Overlord wave 299: the Throne Room is the session, its controls are in Settings

Run 4702 split the Overlord's place into two screens, on the operator's steer of 2026-12-02 ("Overlord settings screen and the
actual overlord session must be two separate screens surely?") and the coordinator's answer to it. It is one pull request: the
console change and one dated paragraph in the design (`2026-11-09-overlord-design.md`, after C8's list and in Table 4a). It
changes no server code. No deviation number was allocated, so each departure below has a slug, and the coordinator mints its
number when it folds this note into the ledger.

This piece adds no dependence on the coding harness: it is console layout and console tests only, and reads nothing Claude Code
writes.

## What the build made

| Where | What |
|---|---|
| The Throne Room (`OverlordPlace.tsx`, `ThroneParts.tsx`) | A slim header: the face (at scale 2), the name, the designation word, the readiness part with its since and Pause, and a gear door that runs the registry's `go-settings-overlord` command. Under it, each latch that holds the rung, in one line with a link to Settings, and, with no Overlord designated or after a failed first start, one sentence that links to where Start lives. Then the restore banner and the act head line. Then the body: the report parts (since you were last here, the portfolio strip, the capacity line) and the chat |
| The rail or the panel (`overlord.css`, `reportsFold.ts`) | A container query on the place: from 52rem the report parts are a 17rem rail beside the chat; below it they are a panel above the chat with a toggle, folded or open per device under one key through the storage port. The fold is open by default, and a stored fold never hides the rail |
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
| `w7-storage-keys-not-touched` | `pwa/test/w7-storage-keys.test.ts` was claimed by another run when this one started, so the fold's key is not added to it. That census scans files that name `localStorage` directly; `reportsFold.ts` goes through the storage port, so the census does not count it as an owner and stays green |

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
