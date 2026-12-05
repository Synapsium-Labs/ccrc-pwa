# The Overlord starts by itself, PR 4 of 4: the console (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the main session and in every subagent's brief, first sentence.

**Goal:** The operator can see and steer the start lane from the console. The Its session card gains the consent row, "Start
the Overlord by itself". A one-time confirm, behind the step-up, shows the class and set that will start, each lane's full
effect and the wait for the replay quiz's baseline. It appears beside the first passkey and at the first signed-in visit to the
Throne Room. The Throne Room draws the start lane's one line, with Try again when the lane has stopped. The home, the places
list and the desk's Fleet door treat "consent on, nothing bound" as an Overlord home.

**Architecture:** The server gains two additive reads and no writer. The designation read answers the consent: its word, its
values, the set the product proposes and the class and set a start will use. The readiness wire's `start` gains the 24-hour
count of restarts and rebinds. Start now records the consent through the consent store's one writer. In the PWA, every decision
is an L1 function: `homePlace` and the places list take the consent, `startLineOf` turns the lane's cause into the line, and
`consentWords.ts` holds the confirm's words. The components only read, ask and draw. The confirm is one component, drawn in
three places.

**Tech stack:** TypeScript (shared, server, pwa, ui), React, vitest, the browser suite.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.2.1 (C83 to C87), build item 4, word for word: "The consent
row on the Its session card and the one-time confirm, at sign-in setup beside the first passkey and at the first signed-in visit
to the Throne Room, with each lane's effect and the baseline wait. The Throne Room's start line and its Try again (§4).
`homePlace`, the places list and the desk's Fleet door for the consent-on, nothing-bound home (C8)." Also §4 C8 ("While it
starts") and C85's lane effects and baseline wait. Carries: PR 3's "Not in this wave" (the console's words for `consent-off` and
the readiness `start` field), D-9292 (Start now records the consent), and tickets `auto-start-pr3-r2-carries` (review 5013),
`auto-start-b1-r2-carries` (review 4869) and `auto-start-pr2-r3-advisories` (review 4903). Measured against `main` `2ecbd81407`
(PR 3 merged as #4255, migration 161).

**Adds no dependence on the coding harness.** Every new piece reads facts the server already holds and calls doors that already
exist. The one new server act is Start now's consent record, made through the consent store's one writer, `setConsent`. No ccd
verb, no exec entry and no migration.

## In short

- **One read of the consent, on the designation read.** `GET /api/overlord/designation` answers a `consent` field beside
  `designation`, on both arms, nothing bound included. It carries the consent's word (`on`, `off`, `unconfirmed` with `never` or
  `held`, `unmeasured`), the recorded class, set and lanes, whether a Try again is waiting, the product's proposal (`opus`, the
  proposed set) and `startsWith` (the class and set a start will use, review 4869 R1). PR 1's plan put it there ("the consent on
  the designation read's answer (PR 4, with its reader)").
- **The confirm reads what already exists.** The lanes not yet live and the quiz's baseline and last tick come from the
  Shadow lanes card's own read (`GET /api/coord/lane-arm`, `LaneArmView`). The quiz's next slot comes from one L0 constant,
  held equal to the timer's `OnCalendar` line by a test.
- **The line is one L1 decider.** `startLineOf` maps the lane's cause (`ReadinessWire.start`), the designation and the consent
  to one of §4's lines. A gate goes through a full `Record<AutoStartGate, …>` that names one sentence and the one place that
  fixes it. Try again is drawn only on a stop, and it posts `{ tryAgain: true }` with no step-up.
- **The home takes the consent.** `homePlace` gains a fourth input. With the consent on or unconfirmed, nothing bound and the
  rung not `off`, it answers the Throne Room. The places list draws the Overlord's door in the same state, so the desk's rule
  gives the desk a Fleet door.
- **Start now records the consent** (D-9292), with the lanes its form shows ticked, through `setConsent`, in its own
  transaction after the pending write.
- **The carries.** Review 5013's five (R2, S2, S5, C4, R4), review 4869's open ones (A2's remaining text, A3's prompt case, A5's
  thin case, A6, A7, A8's title, R1) and review 4903's A4 (the floors key). Each is a task below or is left out with a reason.

## What the code says, measured at `2ecbd81407`

| Name in the spec or the carry | Where it is | Agrees? |
|---|---|---|
| The consent door | `server/src/coord/overlordRoutes.ts`, `POST /api/overlord/auto-start`; body `shared/overlord-consent.ts#ConsentDoorBody` | Yes. It has no PWA caller. Its no-row answer is already `unconfirmed`, `recorded: false` (review 4869 A1, done in PR 2). |
| The consent's read | `server/src/coord/overlordConsent.ts#consentReadOf`, `CoordStore.consentRead` | Yes, server side. **No wire carries it.** The designation read answers `{ designation, accounts, warnings }` only. |
| The lane's cause on the wire | `shared/overlord-readiness.ts#ReadinessStart`, built by `server/src/coord/overlordReadiness.ts#readinessStartOf` | Yes, but **no PWA reader**, and it carries no count of restarts and rebinds, which §4's "Bringing the Overlord back" line names. |
| The last outcome for "Could not start" | `DesignationView.lastAttempt.outcome`, worded by `pwa/src/overlord/placeWords.ts#ATTEMPT_OUTCOME_TEXT` (it has `consent-off`) | Yes. No new wire field. |
| The Its session card | `pwa/src/screens/settings/overlordCards.tsx#SessionCard`, `pwa/src/overlord/BodyPart.tsx` (Start, Open, Rebind, Restart), words `pwa/src/fleet/settingsText.ts` `SETTINGS_CARDS.session`, section step-up `OverlordSection.tsx` (`useStepUp`, `ConfirmItsYou`, `useCardDoor`) | Yes. Start's body (`DesignateBody`) carries no lanes. |
| The Throne Room | `pwa/src/overlord/OverlordPlace.tsx`, notes slot `data-throne-slot="notes"` (`StoppedNote`, `LatchHolds`, `StartNote`, `NameCard` in `ThroneParts.tsx`) | Yes. `StartNote` words a failed first start from the designation. |
| The home | `pwa/src/overlord/homePlace.ts#homePlace(caps, d, rung)`, `HOME_TABLE`, `OVERLORD_DOOR`; `pwa/src/lib/places.ts#allPlacesFor`, `#deskPlacesFor`; `stores/overlord.ts#useHome` | Yes. `none` and `failed-start` always answer the Fleet; nothing reads the consent. |
| Sign-in setup | **No setup screen in the PWA.** The first passkey is enrolled on Settings › Security, `pwa/src/screens/settings/YourSignInCard.tsx` (`enrollPasskey`, `status.passkeysEnrolled`) | The spec's "at sign-in setup, beside the first passkey" can only be that card (open choice 3). |
| The quiz's slots | `ccd/ccd-quiz-weekly.timer` `OnCalendar=*-*-* 00/6:17:00 UTC` | Nothing in `shared/` names it. |
| A toggle primitive | `ui/src/index.ts` has none; checkboxes are raw inputs (`pwa/src/overlord/AccountSetFieldset.tsx`) | The consent row is a two-state `RadioFieldset` or a raw checkbox, as the set's is. No new primitive. |

## Open choices (the coordinator's yes is asked for each; the recommendation is marked)

| # | Choice | Options | Recommended, and why |
|---|---|---|---|
| 1 | Where does the console read the consent? | (a) A `consent` field on `GET /api/overlord/designation`, on both arms. (b) A new `GET /api/overlord/auto-start`. | **(a).** PR 1's plan named it, the store already reads that route each poll, and the home needs the designation and the consent from one answer. (b) is a second read of the same moment and a new census row. |
| 2 | Does `unconfirmed` count as "on" for the home and the door? | (a) Yes. The consent is on by default and only waits for its confirm, and the Throne Room is where the confirm is. (b) Only a confirmed `on`. | **(a).** With (b) a fresh install's home is the Fleet, and the operator never meets the "Confirm once" line, which is the chore the steer names. `unmeasured` goes to the Fleet, as an unreadable designation does. |
| 3 | What is "sign-in setup, beside the first passkey" in this console? | (a) Settings › Security's Your sign-in card: while at least one passkey is enrolled and the consent reads `unconfirmed`, the confirm is drawn under the passkey list. (b) A new setup screen. | **(a).** The PWA has no setup screen. The card is where the first passkey is made, so the confirm lands right after it. (b) is a new screen for a once-only act. |
| 4 | How does the Throne Room's one-time prompt behave? | (a) An inline panel in the notes slot while the consent reads `unconfirmed`, with Confirm (on, step-up) and "Not by itself" (off, no step-up). Either answer is recorded on the server, so the prompt is gone everywhere. (b) A modal sheet once per device. | **(a).** The server's record is the "once", so a second device does not ask again. An inline panel never blocks the chat or Pause, and stays until answered. (b) keeps a device flag beside a server fact. |
| 5 | Who computes the proposed set? | (a) A server L1 function over the account facts the designation read already builds: every pool that holds a counted account, and untagged only where no pool is tagged. (b) The PWA, from the roster in its store. | **(a).** "Counted" is the server's word (`overlordAccounts`), so the proposal and the start count accounts the same way. |
| 6 | Review 4869 R1: on a row whose first designate never went live (`designatedTerm` 0), which values does the lane start with? | (a) The consent's, as C83 says today; the confirm shows them as what starts. (b) The row's whenever a row exists. (c) The consent's only when they equal the row's. | **(a).** It is what C83, C45 and C46 say, and PR 1's tests pin it. The confirm shows `startsWith` from the server, so the operator sees the values that start whichever arm applies. The C84 sentence gains that clause (a spec packet). |
| 7 | How does Start now record the consent (D-9292)? | (a) After the pending write, in its own transaction through `setConsent`, with the form's class, set and lanes. A refused consent write leaves the start standing, and the answer says so. A body with no `lanes` field (an older bundle) records nothing. (b) One transaction for both. | **(a).** `designatePending` and `setConsent` each own their authority receipts. One transaction would need a third writer of both. The start is what the tap is for, and the consent is its by-product. An older bundle never widens the consent unseen. |
| 8 | Where do the confirm's lanes and baseline wait come from? | (a) The Shadow lanes card's read (`LaneArmView`: rows, `quizBaseline`, `unattended`), plus an L0 slot constant pinned to the timer file. (b) New fields on the consent read. | **(a).** One owner per fact. The card's read already answers the lanes, the baseline and the week's stop word. |
| 9 | Where does "its count of the last 24 hours' restarts and rebinds" come from? | (a) `ReadinessStart` gains `recoveries`, counted by `readinessStartOf(row, now)` from the lane's list in the window. (b) The PWA counts a list sent on the wire. | **(a).** The window is the lane's (`AUTOSTART_WINDOW_MS`), so the count is decided once, on the server. It is additive, and a reader treats an absent count as "not served". |

## Global constraints

- No new writer of any fact. Start now's consent goes through `setConsent`. No route writes the lane's row.
- Every server field is additive. A newer PWA reads an absent `consent` as "not served" and keeps today's behaviour (no row, no
  line, the home as today). An absent `start.recoveries` drops the count from the line.
- Every L1 module stays pure: `homePlace.ts`, `places.ts`, `consentWords.ts`, `startLine.ts` and `placeWords.ts` import types
  and L0 only. `server/test/sim/homeSets.ts` keeps loading `homePlace.ts` by path.
- No Start, Rebind or ladder control is drawn on the Throne Room (the census in `pwa/test/overlord-place.test.tsx`). The confirm's
  button reads "Confirm", never "Start".
- Fixture HOMEs and in-memory or temp `coord.db` only. No live probe. No ccd verb runs against a real home.
- Every guard ships with a mutation row measured red, then restored. Every new L1 decider adds a `MUTANT_SETS` entry and a
  floor (D-8217), in a set file of its own where the floors file is held.
- Every test and typecheck runs through `ccrc test --`, each file alone, at most two workers. The touched browser cases run
  locally.
- Public repository: no private name, host, path, account or tracker id anywhere.

## Files, rings and contexts

| File | Ring | Context | Change |
|---|---|---|---|
| `shared/overlord-consent.ts` | L0 | C5 | `ConsentWire` (the read's wire shape) and `ConsentProposal` |
| `shared/overlord-readiness.ts` | L0 | C5 | `ReadinessStart` gains optional `recoveries` (additive) |
| `shared/overlord-designation.ts` | L0 | C5 | `DesignateBody` gains optional `lanes`; its parser admits a canonical lane list |
| `shared/lane-arm.ts` | L0 | C5 | `QUIZ_SLOT_HOURS_UTC`, `QUIZ_SLOT_MINUTE` (the timer's four slots) |
| `server/src/coord/overlordConsent.ts` | L1 | C5 | `consentWireOf`, `consentProposalOf`, `consentStartsWithOf` |
| `server/src/coord/overlordReadiness.ts` | L1 | C5 | `readinessStartOf(row, now)` counts `recoveries` in the window |
| `server/src/coord/overlordReadinessLane.ts` | L4 | C5 | Passes the lane's clock to `readinessStartOf` |
| `server/src/coord/overlordRoutes.ts` | L4 | C5 | The designation read answers `consent`; Start now records the consent |
| `server/src/coord/overlordDesignationStore.ts` | L3 | C5 | Review 4869 A6: a designate under the consent actor writes the admitted source's set |
| `server/src/coord/overlordConsentStore.ts` | L3 | C5 | Review 4869 A2: the header names the no-row arm (comment only) |
| `pwa/src/lib/api.ts` | L3 | C5 | `overlordAutoStart(body)`; the designation answer's type gains `consent`; Start's body carries `lanes` |
| `pwa/src/overlord/consentWords.ts` (new) | L1 | C5 | The confirm's words, each lane's effect (C85), the baseline wait, the next slot |
| `pwa/src/overlord/startLine.ts` (new) | L1 | C5 | `startLineOf` and `START_GATE_PLACE` (`Record<AutoStartGate, …>`) |
| `pwa/src/overlord/homePlace.ts` | L1 | C5 | The consent input, `HOME_TABLE`'s new rows, `OVERLORD_DOOR` |
| `pwa/src/lib/places.ts` | L1 | C5 | `allPlacesFor`, `placesFor` and `deskPlacesFor` take the consent |
| `pwa/src/overlord/placeWords.ts` | L1 | C5 | `startNoteOf` yields to the start line under the consent; Start's label "Start now" and its lanes box words |
| `pwa/src/stores/overlord.ts` | L4 | C5 | The consent from the designation read; `useHome` passes it |
| `pwa/src/overlord/ConsentConfirm.tsx` (new) | L4 | C5 | The one confirm, drawn in three places |
| `pwa/src/overlord/StartLine.tsx` (new), `ThroneParts.tsx`, `OverlordPlace.tsx` | L4 | C5 | The line, Try again, the prompt panel |
| `pwa/src/overlord/ConsentRow.tsx` (new), `screens/settings/overlordCards.tsx`, `overlord/BodyPart.tsx`, `fleet/settingsText.ts` | L4, L1 | C5 | The consent row; Start now's lanes box |
| `pwa/src/screens/settings/YourSignInCard.tsx` | L4 | C8 | The confirm beside the first passkey |
| `pwa/src/command/registry.ts`, `command/commands.ts` | L4 | C5 | The `HomeAnswer` type's new why, if the registry names it |
| `docs/superpowers/programs/overlord/w339-auto-start-pr4.md` (new) | note | — | What the ledger learns, review 5013 C4's correction |
| Tests (new): `pwa/test/overlord-consent-words.test.ts`, `overlord-start-line.test.ts`, `overlord-consent-confirm.test.tsx`, `overlord-start-line-part.test.tsx`, `settings-overlord-consent.test.tsx`, `security-consent-confirm.test.tsx`; `server/test/overlord-consent-wire.test.ts`, `overlord-start-now-consent.test.ts`, `overlord-autostart-watcher-reach.test.ts`, `overlord-autostart-restart-outcome.test.ts`, `quiz-slots-pin.test.ts`; `server/test/sim/consentWireSets.ts`, `startLineSets.ts`, `autoStartLineSets.ts` | — | — | — |
| Tests (extended): `pwa/test/overlord-home-place.test.ts`, `places.test.ts`, `home-route.test.tsx`, `overlord-store.test.ts`, `overlord-api.test.ts`, `overlord-place.test.tsx`, `settings-overlord.test.tsx`; `server/test/overlord-consent-actor.test.ts` (A5, A6), `overlord-restore.test.ts` (A7), `overlord-readiness-start-cause.test.ts` (`recoveries`), `overlord-autostart-recovery.test.ts` (R4's title); browser `home-root`, `overlord-place`, `settings-overlord` | — | — | — |

## The wire, after this PR

```ts
// shared/overlord-consent.ts
export interface ConsentProposal { readonly model: 'opus'; readonly accountPools: PoolSet }
export type ConsentWire =
  | { readonly word: 'on'; readonly values: ConsentValuesWire; readonly tryAgainPending: boolean }
  | { readonly word: 'off'; readonly values: ConsentValuesWire }
  | { readonly word: 'unconfirmed'; readonly why: 'never' }
  | { readonly word: 'unconfirmed'; readonly why: 'held'; readonly values: ConsentValuesWire }
  | { readonly word: 'unmeasured'; readonly detail: string };
// beside it on the designation answer:
//   consent: { read: ConsentWire; proposal: ConsentProposal | null; startsWith: { model; accountPools; from: 'row' | 'consent' | 'proposal' } | null }
```

`ConsentValuesWire` is `ConsentValues` without `opKey`, which stays on the server. `proposal` is null when the account facts
cannot be read. `startsWith` follows C83: the row's class and set when a row has gone live (`designatedTerm` > 0), else the
consent's when it reads `on` or `held`, else the proposal (open choice 6).

## Tasks

### Task 1: The wire's words (L0)

- [ ] Red first, `server/test/overlord-consent-wire.test.ts` (shape half): `ConsentWire` round-trips through the designation
  read's answer; `DesignateBody`'s parser admits a canonical `lanes` list and refuses a non-canonical one; an absent `lanes`
  parses as absent, never `[]`.
- [ ] Red first, `server/test/quiz-slots-pin.test.ts`: reads `ccd/ccd-quiz-weekly.timer`'s `OnCalendar` line and holds it equal to
  `QUIZ_SLOT_HOURS_UTC` and `QUIZ_SLOT_MINUTE`.
- [ ] Write the types and constants. `ReadinessStart.recoveries?: number` with its doc comment.
- Mutation rows: the parser admitting an unsorted list; the slot minute changed (the pin kills it).

### Task 2: The consent's wire (L1, server)

- [ ] Red first, `overlord-consent-wire.test.ts` (decider half), and a set `server/test/sim/consentWireSets.ts` with one floor
  each:
  - `consentWireOf(read)`: every arm of `ConsentRead` to its wire arm, `opKey` dropped, `tryAgainPending` from `tryAgainAt`.
  - `consentProposalOf(facts)`: pools holding a counted account, in roster order; `untagged` true only when no pool is tagged;
    null when the facts are unread.
  - `consentStartsWithOf(row, read, proposal)`: a row gone live answers the row's (`from: 'row'`); a never-live row or no row
    answers the consent's when it reads `on` or `held` (`from: 'consent'`); otherwise the proposal; null when nothing is known.
- [ ] Write them in `overlordConsent.ts`.
- Mutation rows: each decider's arms (about 15 mutants over the three), every one killed.

### Task 3: The designation read answers the consent (L4)

- [ ] Red first, route cases in `overlord-consent-wire.test.ts`: the answer carries `consent` with no row (the fresh box:
  `unconfirmed`, `never`, a proposal), with a live row, with the consent `off` and `held`, and with the consent row unreadable
  (`unmeasured`, the designation still answered); an unreadable designation still refuses `unavailable`, as today.
- [ ] Wire it in `overlordRoutes.ts`'s GET. The account facts are read once for both the counts and the proposal.
- Mutation rows: the `consent` field dropped on the no-row arm; the proposal built from every account (untagged included).

### Task 4: Start now records the consent (D-9292)

- [ ] Red first, `server/test/overlord-start-now-consent.test.ts`: a designate whose body carries `lanes` appends one
  `authority-consent` `on` record with the form's class, set and lanes after the pending write, and the consent reads `on`; a
  body with no `lanes` records nothing; a refused consent write (the journal unreadable) leaves the pending designation standing
  and answers `consent: { recorded: false, word }`; a refused designate records no consent.
- [ ] Write it in the designate door, on the same serialiser task.
- Mutation rows: the consent written before the designate; the consent written with no `lanes`; the refusal folded into the
  designate's answer.

### Task 5: The restart and rebind count on the wire (L1)

- [ ] Peer packet to the holder of `overlordReadiness.ts`, if any, before the edit.
- [ ] Red first, `overlord-readiness-start-cause.test.ts`: `recovering` carries `recoveries` counted in the 24-hour window at
  `now` (an entry 24 hours and 1 ms old is not counted); every other cause carries none.
- [ ] `readinessStartOf(row, now)`; its one caller, `overlordReadinessLane.ts`, passes the lane's clock.
- Mutation rows: the window's edge off by one; the count on every cause.

### Task 6: The console's words (L1, pwa)

- [ ] Red first, `pwa/test/overlord-consent-words.test.ts` and a set `server/test/sim/startLineSets.ts`:
  - each consent lane's effect, word for word from C85 (the launch profile and its `compact` ownership with `continuity` live,
    continuity's renewals, the anchor slot);
  - the baseline wait: "Waiting for the replay quiz's first baseline: next slot at `<time>`" from the slots and `now`; the week's
    stop word when the last tick is `waiting`, `refused` or `failed`; the all-shadow line naming the live lane when the baseline is
    not yet and a lane reads live; nothing when the baseline is recorded;
  - `nextQuizSlot(now)`: the next of the four UTC slots, rolling over midnight.
- [ ] Red first, `pwa/test/overlord-start-line.test.ts`: `startLineOf({ consent, designation, start, now })` answers one line per
  §4 case: "Confirm once to start the Overlord" (`unconfirmed`, `never`), "Confirm again …" (`held`), "Starting the Overlord"
  (pending), "Waiting on `<gate>`" with the gate's sentence and link (all ten gates), "Could not start: `<outcome>`. Next try at
  `<time>`" (`backing-off`), "Bringing the Overlord back" with the count (`recovering`), "Could not start: `<outcome>`" naming the
  stop with Try again (`failed`, each of `third`, `ceiling`, `recoveries`), the unread line for `unmeasured`, and none for `live`,
  `consent-off` and an absent `start`. A line never offers a tap the lane makes itself.
- [ ] `START_GATE_PLACE` is a full `Record<AutoStartGate, …>`: sign-in to Settings › Security, the journal to the Confirm the
  restore banner on this page (no link), the build words and agreement to the Updates card, the lanes and the baseline to Settings
  › Debug, the accounts to the Accounts screen, `bad-request` to the Its session card.
- [ ] Write `consentWords.ts` and `startLine.ts`. `startNoteOf` answers null while the consent reads `on` or `unconfirmed`, so
  the failed-start note and the start line never both draw (§4: "with the consent on, a failed start shows on the Throne Room
  line").
- Mutation rows: each line's arm, each gate's place, the slot roll-over; every one killed (about 30 mutants).

### Task 7: The home and the doors (L1, pwa)

- [ ] Red first, `overlord-home-place.test.ts` and `places.test.ts`: with the consent `on` or `unconfirmed`, `none` and
  `failed-start` answer the Throne Room (why `start-consent`) unless the rung is `off`; with the consent `off`, `unmeasured` or
  not served, today's answers stand; an unreadable designation still goes to the Fleet. `allPlacesFor` draws the Overlord's door in
  the same state, and `deskPlacesFor` then gives the desk a Fleet door. Every table stays total.
- [ ] Add the consent input (`consentHomeOf(wire | undefined)`: `on`, `off`, `unmeasured`, `not-served`) to `homePlace` and the
  places functions; extend `HomeAnswer` and the `homeSets.ts` set.
- Mutation rows: `unconfirmed` read as off; the rung `off` row lost; the door not drawn under the consent; the desk's Fleet door
  rule unchanged.

### Task 8: The store and the API (L3, L4)

- [ ] Red first, `overlord-api.test.ts` and `overlord-store.test.ts`: `overlordAutoStart` posts each of the three bodies and
  passes a refusal through; the store keeps the consent from each designation read, keeps it absent for an older server, and
  `useHome` passes it.
- [ ] Write them.

### Task 9: The confirm (L4)

- [ ] Red first, `pwa/test/overlord-consent-confirm.test.tsx`: it shows the class and set that will start (`startsWith`, R1),
  the class picker (`opus` by default, `fable` allowed) and the set fieldset (opening on the proposal) only where they decide
  the start; each lane not yet live with its full effect and one "Set these live too" box, ticked by default; the baseline wait
  where there is none. Confirm posts `on` with the class, set and lanes behind the step-up; "Not by itself" posts `off` with no
  step-up; a `step-up-required` refusal draws Confirm it's you and retries once on the operator's tap; `auth-off` says sign-in
  is off and links Settings › Security.
- [ ] Write `ConsentConfirm.tsx` on `ui` primitives (`Section`, `RadioFieldset`, `Button`, `TextLink`) and the existing
  `AccountSetFieldset`.
- Mutation rows: the box unticked by default; a lane already live listed; the step-up skipped on `on`.

### Task 10: The Throne Room's line, Try again and the prompt (L4)

- [ ] Red first, `pwa/test/overlord-start-line-part.test.tsx` and `overlord-place.test.tsx`: the notes slot draws the start
  line; Try again draws only on `failed`, posts `{ tryAgain: true }`, and shows the door's refusal words; with the consent
  `unconfirmed` the confirm draws in the notes slot (review 4869 A3: a box whose Retire landed row-only reads `never`, so it asks
  again); the Throne Room census still finds no Start, Rebind or ladder control.
- [ ] Write `StartLine.tsx`; draw it and the prompt panel in `OverlordPlace.tsx`'s notes slot, with the place's own step-up, as
  `RestoreBanner` does.
- Mutation rows: Try again on a `backing-off` line; the prompt drawn with the consent `on`.

### Task 11: The Its session card's consent row and Start now

- [ ] Red first, `pwa/test/settings-overlord-consent.test.tsx` and `settings-overlord.test.tsx`: the row "Start the Overlord by
  itself" shows the word, the class, the set and the lanes recorded; turning it on opens the confirm in the card under the
  card's step-up; turning it off posts `off` with no step-up; `unmeasured` shows the reader's detail and offers no switch. Start
  reads "Start now", its form gains the "Set these live too" box with each lane's effect, and its body carries `lanes`.
- [ ] Write `ConsentRow.tsx`, wire it into `SessionCard`, and extend `BodyPart`'s Start form. `SETTINGS_CARDS.session`'s purpose
  names the consent.
- Mutation rows: the off switch asking a step-up; Start's body without `lanes`.

### Task 12: The confirm beside the first passkey

- [ ] Red first, `pwa/test/security-consent-confirm.test.tsx`: with sign-in armed, at least one passkey and the consent
  `unconfirmed`, the confirm draws under the passkey list; with no passkey, a confirmed consent or no `overlord-v1`, it does not.
- [ ] Write it in `YourSignInCard.tsx`, with that card's own step-up.

### Task 13: Browser cases

- [ ] `home-root.browser.test.ts`: `/` lands on `/overlord` with the consent unconfirmed and nothing bound, and on `/fleet`
  with it off. `overlord-place.browser.test.ts`: the start line and Try again on a stopped lane; the prompt panel and its
  confirm. `settings-overlord.browser.test.ts`: the consent row and Start now's lanes box.
- [ ] Run the touched cases locally (the browser suite runs in the merge queue).

### Task 14: Review 5013's carries (R2, S2, S5, C4, R4)

- [ ] R2, red first, `server/test/overlord-autostart-watcher-reach.test.ts`: the watcher's sweep hands its item reach to the
  start lane's pass (a stub lane records what `startPass` got), modelled on `overlord-readiness-wiring.test.ts`'s R4 case.
  Measured red with `this.itemReach` dropped from `watch.ts`'s call.
- [ ] S2, red first, `server/test/overlord-autostart-restart-outcome.test.ts`: `recordRestartOutcomeInTx` refuses
  `consent-changed` and writes nothing when the key moved, and refuses an unreadable row. Measured red with each refusal
  dropped.
- [ ] S5: the header of `overlordStartPass.ts` and the comment above `laneWrite` in `overlordAutoStartStore.ts` say what is
  true (a restart's re-check is the intent write and the serialiser; the one SQL write is `writeLaneInTx`, with three doors).
  Peer packet to the holder of both files first.
- [ ] C4: the note says that the failed item is `blocking` like the invariant findings (the readiness item is `soon` or
  `later`), and that while it is open it also holds the coord-ball rung and the idle nudge of a coordinator of a programme slugged
  `overlord`, lifting when it closes. PR 3's note is not edited (task notes are new files).
- [ ] R4: the recovery test's case title drops "CONTROL" and names the 2-hour edge it pins.

### Task 15: Review 4869's and 4903's carries

- [ ] A5, red first, `overlord-consent-actor.test.ts`: on the `designatedTerm` 0 row, opus with the row's set, fable with the
  consent's set and a third set are each refused, with the row unchanged.
- [ ] A6, red first, the same file: a designate under the consent actor with the set reordered or with a duplicate writes the
  admitted source's set in its own order. The fix is in `overlordDesignationStore.ts`'s designate: write the source's values,
  not the caller's.
- [ ] A7, red first, `overlord-restore.test.ts`: a consent-actor designate on the row Confirm the restore inserted
  (`designatedTerm` 0) takes the consent's values. C45 and C46 worded by the field: a spec packet.
- [ ] A2's remaining text: `overlordConsentStore.ts`'s and `overlordConsent.ts`'s headers name the no-row arm that writes
  nothing; the spec's C84 row in the calls table: a spec packet.
- [ ] A8's title in `face-names-store.test.ts`, if its holder agrees (PR 2 left it to the name-pool run).
- [ ] R1: the C84 sentence "the class and the set it starts with" gains "(the row's, once a designate has gone live; C83)":
  a spec packet. The confirm shows `startsWith` (Task 9).
- [ ] 4903 A4: `autoStartRecordLine` gets its own `MUTANT_SETS` key and floor. The mutants R57 to R62 move to a set of their own,
  `server/test/sim/autoStartLineSets.ts`; the floors file gets one key, by a packet to its holder.
- Mutation rows: A6's write of the caller's list (the reorder case kills it).

### Task 16: The note

- [ ] `docs/superpowers/programs/overlord/w339-auto-start-pr4.md`: what landed, the departures, the slips, C4's correction,
  the dependence line, and which carries closed.

## Claims and contested paths

Measured from the claims list on 2026-12-05. Each holder gets an exact diff, checked with `git apply --cached --check` on the
base, before the edit. A holder's objection stops that edit, and the plan then says what was left.

| Path | Held by | Packet |
|---|---|---|
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | another Overlord run | C84's R1 clause, C84's calls-table row (A2), C45 and C46 by the field (A7), the confirm's place in the Security card (open choice 3) |
| `server/test/sim/mutation-floors.json` | the same run | The new floors: `consentWireOf`, `consentProposalOf`, `consentStartsWithOf`, `startLineOf`, `autoStartRecordLine` |
| `server/src/coord/overlordStartPass.ts`, `overlordAutoStartStore.ts` | a Kit run | S5's two comments |
| `server/test/overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` | the same Kit run | None planned: new cases go in new files |

Unheld paths this PR claims at the go, all-or-nothing: the plan and the note, the four `shared/` files above,
`overlordConsent.ts`, `overlordReadiness.ts`, `overlordReadinessLane.ts`, `overlordRoutes.ts`, `overlordDesignationStore.ts`,
`overlordConsentStore.ts`, every `pwa/src` file above, and the test files above. Paths are measured again at the go.

## Suites

Each file alone through `ccrc test --`, at most two workers: the new and extended files above; the consent, designation,
readiness, home and places suites already on `main`; the single-definition censuses; the mutation floors filtered to the new and
the auto-start sets; `tsc --noEmit` over `server`, its test project, `pwa` and `ui`. The touched browser cases locally. The
text-reader tests the fast run skips are run locally for every changed `server/src`, `shared` and `pwa/src` file. Then one full
server run and the pwa suite, whose first result is the wave-done's `suite:` line.

## Not in this wave

- A setup screen for sign-in: the console has none, and the confirm sits on the card where the first passkey is made (open
  choice 3).
- Review 5013's residuals that the refuters dropped (S1, C1 to C3, R3, R5): no carry asked for them.
- Review 4869 A8's title, if its holder does not agree: left to that run, as PR 2 left it.

## Departures (slugs; the coordinator issues the numbers at the go)

| Slug | What |
|---|---|
| `consent-on-designation-read` | The console reads the consent from a `consent` field on the designation read, both arms (open choice 1). |
| `consent-unconfirmed-is-home` | `unconfirmed` counts as on for the home and the Overlord's door, so a fresh install meets the confirm (open choice 2). |
| `consent-confirm-in-your-sign-in-card` | "At sign-in setup, beside the first passkey" is the Your sign-in card on Settings › Security (open choice 3). |
| `consent-prompt-inline-recorded` | The Throne Room's prompt is an inline panel whose two answers are recorded on the server; no device flag (open choice 4). |
| `consent-proposal-server-side` | The proposed set is a server L1 function over the counted accounts (open choice 5). |
| `start-now-consent-own-transaction` | Start now records the consent in its own transaction after the pending write; a body with no `lanes` records nothing (open choice 7). |
| `start-recoveries-on-wire` | `ReadinessStart.recoveries` is the 24-hour count, counted on the server (open choice 9). |
| `quiz-slots-constant` | The quiz's four slots are an L0 constant held equal to the timer's line by a test. |

## Deviations found
