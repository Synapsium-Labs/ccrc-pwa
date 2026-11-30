# Wave 206: projects with no sessions in one collapsed section

Task note for desktop-polish wave 206. The operator asked, on 2026-11-29: "can we add a section that is by default
collapsed for all the projects that have no sessions in them?" Until this wave every project was a card in the one fleet
list, so a dozen cards with nothing in them (a name, Set pool and `+`) sat between the projects that have work. This wave
only groups those projects: what a card or a session row shows, the account strip, the session header, the Inspector and
the landing line are unchanged.

## 1. In short

- **One rule, written once.** `splitNoSessions` in `pwa/src/fleet/rollup.ts`, beside the rollup, splits the fleet tree
  into the cards the list draws and the cards of the section. Both skins read it through `FleetCards`: Refined's fleet
  column and Instrument's table in its project mode. Instrument's Status view draws no project list, so it is untouched
  (read: `FleetTable` draws `StatusTable` there, never `FleetCards`; a component case pins that no section is drawn).
- **One disclosure after every other card.** Its title names what it holds and how many ("3 projects with no sessions",
  "1 project with no sessions"), on a button with `aria-expanded`, closed by default. Open, it draws those projects' cards
  exactly as the list does, so their doors (Set pool, `+`, the rest) work unchanged and a session can still be started in
  one.
- **The choice is kept per device in the fleet's fold set** (`foldState.ts`, `ccrc.fleet-folded.v1`) under one composite
  key, `NO_SESSIONS_FOLD_KEY` (`::no-sessions`), where presence means open, as the Released and Archived folds' keys do.
  No new storage key. A storage that refuses still toggles for the page (the fold set's state is the page's).

## 2. The rule

A project goes into the section when its card has nothing live to draw. Every source a card draws was read
(`ProjectCard`, `ProjectCardHead`, `fleetTree`, `groupFleet`, `programmeBoxes`), and any one of these keeps the project in
the list above the section:

| Source | Where the card reads it | Brief or added |
|---|---|---|
| A session row | the tree's rows (`group.sessions`, nested by `nestFleet`) | brief |
| A spawn being dispatched | the tree's rows, a `pending` row | brief |
| An open landing entry | the card's landing block (`LandingCardState` of kind `line`) | brief |
| A programme box | `cardBoxes`, which builds a box only around a session row on the card, so a card with a box has rows | brief |
| A row in the Released fold | `group.released` (a released row is live) | added |
| An abroad line | `group.abroad` (a run homed here, working on another card) | added |
| An elsewhere line | `group.elsewhere` (this project's workspaces drawn under another project) | added |
| The card's `+` in flight | the chrome's `adding` set, then its `awaitingRow` set from the answer until the card first draws a live row (the operator's own spawn) | added |

**Archived rows alone do not keep a project out.** They are folded out of the live list, and a project whose only rows are
archived draws the same rolled-up head as one that never had a session. Its card in the section keeps its Archived fold.
The coordinator confirmed this reading and the four added sources (the reply to the source survey, 2026-11-29).

A project leaves the section the moment one source appears, and comes back when the last one goes. In the rule's first
test, `g.sessions.length > 0 || g.rows.length > 0 || …`, the sessions arm is implied by the rows arm (the rows are
`nestFleet(g.sessions, …)`), so a mutant dropping that arm alone is equivalent (review 4380 A7). It stays for the
reader.

**The `+` in flight counts until the new row lands or the add fails** (review 4380 F3, A1, A5). `adding` clears when the
HTTP answer lands, and the new row arrives on a later fleet frame, so a card counted as live only while `adding` held
moved up, back down, and up again for one tap. The project-rows plane now keeps an answered add in `awaitingRow`, set
in the same update that clears `adding`, so no draw sees neither; a refusal never sets it. `FleetCards` ends it
(`rowLanded`) when the card first draws a live row (`landedAdds`). One tap moves a card once.

**The holds.** Moving a card between the list and the section remounts it (a new React parent), so three facts keep a
card where the last committed draw put it, in this order, and it moves on the first draw after the last of them lets go.
A card can be held by two at once: one whose row the operator opened from inside it holds the hand and the selection, so
it moves once focus and the selection have both left it (review 4384 A1).

1. **The operator's hand is on it** (review 4380 F2, F3): focus or a finished press is inside it, or a sheet opened from
   it is open. `FleetCards` reads this from the page (`useCardHand`): a `focusin` inside a card of the list, or a tap
   (a `pointerdown`, then its `click`) inside one, names that card (by its head's `.proj-card-name`, so the card's
   markup, which `older-server-render` compares byte for byte, is unchanged); focus moving into an open sheet
   (`[role="dialog"][data-state="open"]`) keeps the card it was opened from; focus or a tap anywhere else, with no sheet
   open, ends it. So the withdraw sheet of a listed project's last landing entry keeps its answer and its focus when the
   re-read empties the line, and the add sheet opened from the `+` of a card in the open section returns focus to that
   `+`. A tap alone names the card where a press moves no focus (WebKit on a button), pinned (review 4384 E2).

   **Nothing moves under the pointer** (review 4384 P1). While a press is down the hand does not change: what the press
   and any focus it moved say is applied once its `click` has landed (on the next task, after the click's own
   handlers). So a card the hand held moves on the first draw after the tap, when nothing is under the pointer, and a
   tap on a row of the card below it opens that row. Before this round the hand moved at the `pointerdown`, so the held
   card went into the section between the press and the release, the row below moved up by its height, the release
   landed on another element and the click opened nothing (measured in a real Chrome on the round's base). **A touch
   scroll** that starts on another card changes nothing: the browser cancels the press (`pointercancel`), which is no
   act on a card, so the held card stays where it is through the scroll, and the first tap after it lands where it is
   aimed; the card moves after that tap. A press that never ends in a click leaves the hand as if there had been no
   press, and the card a press is down on is held until its tap lands (wave 208, section 5).
2. **It holds the open session, and held that same session on the last draw** (D-6090: the row read never moves). The
   rule records, after each committed draw, the open session then and the card holding it (`LastDraw`). A card that holds
   the open session but did not on the last draw (a first draw, a deep link, a selection that arrived before its row, as
   the New session sheet's named path can) is drawn in the list, so the open row is in view (review 4380 F1). Before this
   round the rule read only where the card was last drawn, whatever was open then, so a card in the section before its
   session's row existed stayed in the closed section once the row arrived.
3. Otherwise the sources decide.

Opening an archived row of a card in the open section goes through the first hold: the tap puts the operator's hand
on that card. A hold can keep a card with a live row in the section, so the section's title never counts it as a
project with no sessions (`quiet`, review 4380 A3) and names it apart (review 4384 T1): "3 projects with no sessions"
when every card in it is quiet, "1 project with no sessions, 1 in use" at a mixed count, and "1 project in use" when
none is, never "0 projects with no sessions" over a drawn card. A card held there with its live open session after the
operator closes the toggle stays as designed (the coordinator's ruling on review 4384: the operator's own act).

**The view hold** (review 4380 A2). The hold key (`useHoldView`) carries the section's members and its fold as a segment
of its own, so the hook re-anchors when a card moves into or out of the section, and a fleet with no such project keeps
today's key byte for byte. The hook anchors on the first visible direct child of `.fleet-list`; when that child is the
card moving into the section, it is unmounted, the hook finds its anchor gone and holds nothing, and on an engine with no
scroll anchoring of its own (WebKit) the cards below move up by that card's height. Chromium's scroll anchoring holds
them. A card moving out of the section lands above the section, so a reader anchored on a card above it does not move.

## 3. Tests

Red first, by row name, measured on `main`'s sources and green after:

- `pwa/test/rollup.test.ts`, "the projects with no sessions (wave 206)": no rows; one row; a pending spawn; an open landing
  entry; a programme box; a released row; an elsewhere line; an abroad line; the add in flight; archived rows only; the
  selected row; leaves and comes back; the title. Thirteen rows, red on `main` (the rule does not exist there).
- `pwa/test/fleet-empty-projects.test.tsx`: in each skin, the app mounted at a desk (Instrument's table placed by the frame,
  in its project mode), the section's position, its default, the count in its title, open with its cards and a working `+`,
  its stored choice across a remount, a storage that refuses, and leaving and coming back. Then Instrument's Status view
  (no section), and through `FleetCards` alone the selected-row exception in both directions and the hold key. Seventeen
  rows red on `main`; the Status view row passes there, as it pins an absence.
- `pwa/browser/fleet-empty-projects.browser.test.ts`: both skins at 1440 and 390 in a real Chrome: the section is the list's
  last row, closed by default, its toggle at the tap floor and inside the column, open with its three cards and their `+`,
  and nothing running sideways closed or open.

Fix round 1 (review 4380), red first on the round's base (`6c26239175`) and green after:

- `fleet-empty-projects.test.tsx`, red there: the selection arriving before its row; a deep link to a session newer than
  the snapshot; withdrawing the last landing entry of a listed project with no sessions (the sheet's answer and its
  focus survive); the `+` on a project in the open section (the add sheet's focus return finds its opener); the `+` in
  flight with the answer before the frame (one move); the title not counting a card a hold keeps. Passing there and kept
  as pins: an open landing entry keeps a project listed, a failed add puts the card back, and a card in the open section
  that focus is in stays when its row is opened and a session starts in it.
- Mutants of the rule's extras as `FleetCards` feeds them (F4), each hardcoded to `false`, each run through
  `fleet-empty-projects.test.tsx` and restored: the landing extra reds "withdrawing the last landing entry…" and "an open
  landing entry keeps…"; the add extra reds "the `+` in flight keeps the card listed…" and "a failed add…".
- `rollup.test.ts`: the selected row in the ruled order (same session last draw, a first draw, a selection that arrived
  before its row, another session open last draw), the hand first of the holds, the quiet count, and the bridge's end.

Fix round 2 (review 4384), on the round's base (`3fbf6cbb3d`):

- `fleet-empty-projects.test.tsx`, red there and green after: archiving the last row of a listed card from inside it,
  then tapping a row in the card below (the held card stays through the press, the tap opens that row, the card moves
  after it); a touch scroll that starts on another card (nothing moves, and the first tap after it lands); the title at
  a mixed count; the title at zero. The A1 case now draws once after focus leaves with the selection still open, and
  the card stays, then moves once the selection leaves too.
- `fleet-empty-projects.browser.test.ts`, red there and green after, in a real Chrome in both skins at 1440: the same
  press and release with a real mouse. On the base the element under the pointer at the release was no longer the row
  pressed, and no row opened.
- Pins of guards that were there, each then mutated: `rollup.test.ts`'s selected-row row gains the selection moving to
  another session of the same card that sat in the open section (E1); the mutant keeping the holder and dropping the
  selection check (`return last.holder === g.project && wasIn`) reds it. `fleet-empty-projects.test.tsx` gains a
  pointer tap on a card's control with no focus moved (E2); the mutant with the `pointerdown` listener removed reds it
  and the two P1 cases, and so does the mutant with the `click` listener removed. `rollup.test.ts` gains the title's
  rows at zero and at a mixed count.

Moved with the change, each keeping its subject:

- `pwa/test/fleet-screen.test.tsx`, "renders a card for a known project with no session on it, once /api/projects lands
  (R5)": the card for a known project with no session is now drawn in the section, so the case finds the section's title,
  reads the list with only the project that has a session, opens the section, and reads both cards in order.
- `pwa/test/fleet-screen.test.tsx`'s `expandProject` helper opens the section first when the card is not in the list. Four
  cases go through it with a project whose only rows are archived: three of the guarded reap flow (Task 17), and "a STOPPED
  main checkout sits behind the Archived fold". Each still opens its card's Archived fold and reads what it read.

No other test that counts or orders project cards changed: every pwa suite that renders the fleet screen, its card list or
the fold state was run alone and passed. `landing-line-hold.test.tsx` reads the hold key by card segments and passes
unchanged, because the section's part is a segment of its own.

## 4. Readers of the list's shape

Searched across the tree: pwa tests and browser files that read `.proj-card`, `.fleet-list`, the fold state or a card's
`+`, and server tests that read the changed pwa sources as text (`fleet-health.test.ts` and
`delegation-wave3.integration.test.ts` list `FleetCards.tsx` and `rollup.ts` among the files they scan; the growth caps
list `fleet.css`). One text reader was missed before the first push: `pwa/test/archive-partial.test.ts` scans `pwa/src`
for any read of `.archived` without a member access (the wire answer's flag has one reader, `lib/wireReaders.ts`), and
the rule's first spelling, `[g.sessions, g.released, g.archived].some(…)`, read the Archived fold's list that way. The
pull request's fast run caught it; the rule now reads `g.archived.some(…)`, the form that scan allows for the fold's
list. The contrast audit registers the section's toggle on the page ground (`pwa/design/audit.mjs`,
`INHERITED_GROUNDS`): `--ink-secondary` over `--bg-page`, the list's own ground in both skins.

## 5. Wave 208: the press carries (review 4387)

Wave 208 carries review 4387's five findings on the hand (`useCardHand` in `FleetCards.tsx`). The section's rule, its
title, its fold and what a card shows are unchanged. The hand stays one input to the one rule: `noSessionsCard` now takes
it as a set of cards (`ReadonlySet<string>`, `NO_HAND` when empty) instead of one name, so it can name two cards at
once, and nothing else decides.

**Which presses count (F1).** Only the primary button's press (`button === 0`: a mouse's left button, a touch contact, a
pen tip) can end in a click, so only it counts. A right, middle or other button's press is no press for the hand, and a
focus it moves acts at once.

**A press that ends with no click (F1).** It leaves the hand as if there had been no press. The press's own card says
nothing. What focus said during the press applies, and focus moves after it act at once. A press ends with no click
when:

| End | Heard as |
|---|---|
| The browser cancels it (a touch scroll, a drag) | `pointercancel` |
| A context menu opens (a ctrl press of the primary button, a long press) | `contextmenu` |
| The window loses focus | the window's own `blur` |
| It is released and no click follows (a disabled control, a release outside the window) | `pointerup`, then no `click`: a mouse's click follows its release in the same task, so its wait is a zero timeout; a touch's or a pen's click comes from the tap gesture after the release, so its wait is `TAP_CLICK_WAIT_MS` (500 ms, above the 300 ms of the old double-tap wait) |

Before this wave a cancelled press dropped what focus had said during it. It now applies, like every other click-less
end. A touch scroll moves no focus, so the scroll case reads the same.

**The pressed card is held during its own press (F2).** The card a press is down on joins the hand from the press until
its tap lands or the press ends, beside the card the hand was already on. So a fleet frame that gives the pressed card a
source, or takes its last one, during the press moves nothing under the pointer, and the old hand's card stays too. Once
the tap lands the hand is on the pressed card alone, and the card it was on before goes by its sources, as round 3 has it.

**The zero timeout is defensive (F3).** Measured: with view transitions off (reduced motion, or a browser with none, as
jsdom), `navigate` draws the selection inside the click's own handler (`flushSync`), before the hand's timeout. On
`main` that draw saw a card of the open section holding the open session with no hand on it, so a pointer tap on its
archived row moved the card into the list. Enter, with focus on the row, kept it there. The F2 hold closes this: the
pressed card is held until the timeout applies the hand. With F2 in place, a hand applied inside the click listener with
no timeout is green in every jsdom case and in a real Chrome. In a real browser a microtask checkpoint runs between two
listeners of one event, so a hand applied in the capture listener could draw before the click reaches its target's own
handler, and a draw that remounted the target's card would drop the click. That needs the tapped card to move when the
hand applies: the hand off it (a focus that settled outside every card during the press) while a fleet frame during
the press changed its sources. No case reaches it. The timeout stays so that the hand's draw comes after every handler
of the click. The code comment says so.

**Words (F5).** The E2 case and section 2 say "a tap" (a press, then its click), not "the press alone".

### Tests

Red first by row name on `main` (`e4ce2f1a73`, its sources with this wave's tests), green after:

- `fleet-empty-projects.test.tsx`: six F1 rows, each a click-less press on one card, then a focus moved into a card of
  the open section, which a session then starts in. The six presses are a right button press, a middle button press, a
  ctrl press of the primary button, a mouse press released with no click, a touch press released with no click after the
  tap wait, and a press while the window loses focus. In each, the focused card stays in the section and keeps its
  focused control. F2: a fleet frame between the press and its click, where the pressed card and the card the hand is on
  both stay and the tap lands. F2 and F3, in each skin over the app: a pointer tap on an archived row of a card in the open
  section opens it, and the card stays in the section, before and after the timeout.
- `rollup.test.ts`: the hand on two cards. The rows "the hand" and "the count" change only their call to the set and are
  red on `main` for that reason alone.
- `fleet-empty-projects.browser.test.ts`, in a real Chrome in both skins at 1440: after a right click on a card, a focus
  moved into a card of the open section holds it (F1); a fleet frame while a press is down on a card of the open section
  moves nothing under the pointer (F2). Red on `main` in both skins (the focused card left the section).

Pins of what was there, green on `main`, each reddened by its mutant:

- F4: a press that moves focus onto the pressed row before its click (Chrome's order), so nothing moves until the tap
  lands. The lens's mutant, where `read` applies the hand whatever the press holds, reds it in jsdom. In a real Chrome it
  reds round 3's P1 case in both skins.
- A mouse press on another card released with no click names no card, so the card the hand is on stays held.

Mutants of every changed handler, each alone on a scratch clone, run through `rollup.test.ts` and
`fleet-empty-projects.test.tsx`, and restored:

| Mutant | Result |
|---|---|
| any button's press counts | red: the middle button row |
| no end at the release with no click | red: the mouse and touch release rows |
| no end at a context menu | red: the ctrl press row |
| no end when the window loses focus | red: the window row |
| a cancel applies the press's card (cancel as release) | red: the touch scroll row |
| a click-less end applies the press's card | red: the touch scroll row, and the row where the press names no card |
| the pressed card not held | red: the F2 row and both skins' archived row tap; in Chrome, the F2 case in both skins |
| `read` applies the hand during a press | red: the F4 row; in Chrome, round 3's P1 case in both skins |
| a mouse release waits like a touch's | red: the mouse release row |
| no timeout, the hand applied in the click listener | green in jsdom and in Chrome: the timeout is defensive (F3) |
