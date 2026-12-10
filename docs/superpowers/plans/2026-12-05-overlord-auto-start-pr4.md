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
values, the set the product proposes and the class and set a start will use (one rule, `consentStartValuesOf`, which the lane's
verdict and the consent actor's check call too). The readiness wire's `start` gains the count of restarts and rebinds, counted
by the lane's own `autoStartCounts`, so a Try again resets the line as it resets the lane. Start now records the consent through
the consent door's verdict and the consent store's one writer, only once the body is made. In the PWA, every decision is an L1
function: `homePlace`, `homeSettled` and the places list take the consent, `startLineOf` turns the lane's cause, the consent and
the Shadow lanes card's read into the line, and `consentWords.ts` holds the confirm's words and its three draw rules. The
components only read, ask and draw. The confirm is one component, drawn in three places, each under its host's one step-up.

**Rulings at the go (call 3605, plan review 5078):** the nine open choices stand as recommended, except where these change them.
F1: `startLineOf` takes the Shadow lanes card's read as one more input, so the line itself says the baseline wait, the week's stop
word, the lane set back to shadow and the week after a narrowing (no static-line departure). F10: Start now writes the consent
only after `createBody` succeeds, in the act that answers; the `fleetFailed` arm and a refused designate record none. F2: the
count goes through `autoStartCounts`. F3: one step-up host per screen, the screen's existing one where it has one. F4 to F6: the
files and claims tables below are complete, and each holder gets a packet. Every other finding of the review (F7 to F14) is
folded into the task it names.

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
  held equal to the timer's `OnCalendar` line by the cadence census.
- **The line is one L1 decider.** `startLineOf` maps the lane's cause (`ReadinessWire.start`), the designation, the consent and
  the Shadow lanes card's read to one of §4's lines, the baseline wait and the lane set back to shadow included (F1). A gate goes
  through a full `Record<AutoStartGate, …>` that names one sentence and the one place that fixes it, and the cause half is a full
  `Record<AutoStartCause, …>`. Try again is drawn only on a stop, and it posts `{ tryAgain: true }` with no step-up. While the line
  is drawn, the stopped note and the failed-start note yield, so the slot holds one line (F8).
- **The home takes the consent.** `homePlace` and `homeSettled` gain a fourth input. With the consent on or unconfirmed, nothing
  bound and the rung not `off`, the home is the Throne Room, and it waits for the ladder before it settles (F7). The places list
  draws the Overlord's door in the same state, through one decider, so the desk's rule gives the desk a Fleet door.
- **Start now records the consent** (D-9292), with the lanes its form shows ticked, through `consentDoorVerdict` and
  `setConsent`, only after the body is made (F10). A designation answer with no `consent` (an older server) gets no lanes box and
  a body with no `lanes`.
- **One step-up per screen (F3).** `ConsentConfirm` mounts none: it takes its host's handle. The Throne Room's is hoisted from
  `RestoreBanner` into `OverlordPlace` and shared by the banner and the prompt; Settings › The Overlord's is `OverlordSection`'s;
  Settings › Security has none today, so the confirm's wrapper in `YourSignInCard` mounts the page's one.
- **The carries.** Review 5013's five (R2, S2, S5, C4, R4), review 4869's open ones (A2's remaining text, A3's prompt case, A5's
  thin case, A6, A7, A8's title, R1) and review 4903's A4 (the floors key). Each is a task below or is left out with a reason.

## What the code says, measured at `2ecbd81407`

| Name in the spec or the carry | Where it is | Agrees? |
|---|---|---|
| The consent door | `server/src/coord/overlordRoutes.ts`, `POST /api/overlord/auto-start`; body `shared/overlord-consent.ts#ConsentDoorBody` | Yes. It has no PWA caller. Its no-row answer is already `unconfirmed`, `recorded: false` (review 4869 A1, done in PR 2). |
| The consent's read | `server/src/coord/overlordConsent.ts#consentReadOf`, `CoordStore.consentRead` | Yes, server side. **No console wire carries it.** The Overlord's own board read carries its word (`overlordBoardRead.ts`, box-token gated); the designation read answers `{ designation, accounts, warnings }` only. |
| The class and set a start uses | `overlordAutoStart.ts#autoStartVerdict` step 6, repeated in `overlordDesignationStore.ts` (`consentActorStands`) | Yes, twice: a row never live takes the consent's, a live one its own. This PR makes it one function (F9). |
| The lane's cause on the wire | `shared/overlord-readiness.ts#ReadinessStart`, built by `server/src/coord/overlordReadiness.ts#readinessStartOf` | Yes, but **no PWA reader**, and it carries no count of restarts and rebinds, which §4's "Bringing the Overlord back" line names. The lane counts them in `overlordAutoStart.ts#autoStartCounts` (after the last consumed Try again; zero while one waits). Pinned by `server/test/sim/readinessSets.ts` too. |
| The step-up | `pwa/src/accounts/useStepUp.ts`: one instance per session at a time | The Throne Room keeps one in `RestoreBanner`; Settings › The Overlord in `OverlordSection`; Settings › Security none. |
| The places' callers | `pwa/src/skins/PhoneBar.tsx` (`placesFor`), `skins/refined/AppBar.tsx` and `skins/instrument/TopBar.tsx` (`deskPlacesFor`) | `allPlacesFor` is not exported; its cases go through the two exported functions. |
| The last outcome for "Could not start" | `DesignationView.lastAttempt.outcome`, worded by `pwa/src/overlord/placeWords.ts#ATTEMPT_OUTCOME_TEXT` (it has `consent-off`) | Yes. No new wire field. |
| The Its session card | `pwa/src/screens/settings/overlordCards.tsx#SessionCard`, `pwa/src/overlord/BodyPart.tsx` (Start, Open, Rebind, Restart), words `pwa/src/fleet/settingsText.ts` `SETTINGS_CARDS.session`, section step-up `OverlordSection.tsx` (`useStepUp`, `ConfirmItsYou`, `useCardDoor`) | Yes. Start's body (`DesignateBody`) carries no lanes. |
| The Throne Room | `pwa/src/overlord/OverlordPlace.tsx`, notes slot `data-throne-slot="notes"` (`StoppedNote`, `LatchHolds`, `StartNote`, `NameCard` in `ThroneParts.tsx`) | Yes. `StartNote` words a failed first start from the designation. |
| The home | `pwa/src/overlord/homePlace.ts#homePlace(caps, d, rung)`, `HOME_TABLE`, `OVERLORD_DOOR`; `pwa/src/lib/places.ts#allPlacesFor`, `#deskPlacesFor`; `stores/overlord.ts#useHome` | Yes. `none` and `failed-start` always answer the Fleet; nothing reads the consent. |
| Sign-in setup | **No setup screen in the PWA.** The first passkey is enrolled on Settings › Security, `pwa/src/screens/settings/YourSignInCard.tsx` (`enrollPasskey`, `status.passkeysEnrolled`) | The spec's "at sign-in setup, beside the first passkey" can only be that card (open choice 3). |
| The quiz's slots | `deploy/systemd/ccd-quiz-weekly.timer` `OnCalendar=*-*-* 00/6:17:00 UTC`; its literal pinned by `server/test/census-w8/cadence.test.ts` (`timerSpellings`) | Nothing in `shared/` names it. |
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
| 7 | How does Start now record the consent (D-9292)? | (a) After `createBody` succeeds, in its own transaction through `consentDoorVerdict` and `setConsent`, with the form's class, set and lanes, in the act that answers. The `fleetFailed` arm and a refused designate record none. A refused consent write (its second append failing) leaves the start standing, and the answer says so. A body with no `lanes` field (an older bundle) records nothing. (b) One transaction for both. | **(a), ruled F10.** `designatePending` and `setConsent` each own their authority receipts. One transaction would need a third writer of both. A consent never stands without a body. An older bundle never widens the consent unseen. |
| 8 | Where do the confirm's lanes and baseline wait come from? | (a) The Shadow lanes card's read (`LaneArmView`: rows, `quizBaseline`, `unattended`), plus an L0 slot constant pinned to the timer file. (b) New fields on the consent read. | **(a).** One owner per fact. The card's read already answers the lanes, the baseline and the week's stop word. |
| 9 | Where does "its count of the last 24 hours' restarts and rebinds" come from? | (a) `ReadinessStart` gains `recoveries`, counted by `readinessStartOf(row, { now, tryAgainAt })` through the lane's own `autoStartCounts`. (b) The PWA counts a list sent on the wire. | **(a), ruled F2.** The lane's counter is the one counter: after a consumed Try again the line counts what the lane counts, and zero while a Try again waits. It is additive, and a reader treats an absent count as "not served". The readiness lane's port gains the consent read (`CoordStore.consentRead`) for `tryAgainAt`. |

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
| `shared/lane-arm.ts` (held, claim 9475: packet) | L0 | C5 | `QUIZ_SLOT_HOURS_UTC`, `QUIZ_SLOT_MINUTE` (the timer's four slots) |
| `server/src/coord/overlordConsent.ts` | L1 | C5 | `consentStartValuesOf` (the one class-and-set rule, F9), `consentWireOf`, `consentProposalOf`, `consentStartsWithOf` |
| `server/src/coord/overlordAutoStart.ts` (held, claim 9509: packet) | L1 | C5 | `autoStartVerdict` step 6 calls `consentStartValuesOf` (F9); no behaviour change |
| `server/src/coord/overlordReadiness.ts` | L1 | C5 | `readinessStartOf(row, { now, tryAgainAt })` counts `recoveries` through `autoStartCounts` |
| `server/src/coord/overlordReadinessLane.ts` | L4 | C5 | Passes the lane's clock and the consent's `tryAgainAt` to `readinessStartOf`; its port gains `consentRead` |
| `server/src/coord/overlordReadinessWiring.ts` | L5-side wiring | C5 | The port's `consentRead: () => coord.consentRead()` |
| `server/src/coord/overlordRoutes.ts` | L4 | C5 | The designation read answers `consent`; Start now records the consent after the body |
| `server/src/coord/overlordDesignationStore.ts` | L3 | C5 | Review 4869 A6: a designate under the consent actor writes the admitted source's set; `consentActorStands` calls `consentStartValuesOf` (F9) |
| `pwa/src/lib/api.ts` (held, claim 9493: packet) | L3 | C5 | `overlordAutoStart(body)`; the designation answer's type gains `consent`; Start's body carries `lanes` |
| `pwa/src/overlord/consentWords.ts` (new) | L1 | C5 | The confirm's words, each lane's effect (C85), the baseline wait, the next slot, and the three draw rules (`consentPromptShown`, `consentPasskeyShown`, `consentRowOf`; F13) |
| `pwa/src/overlord/startLine.ts` (new) | L1 | C5 | `startLineOf`, `START_CAUSE_LINE` (`Record<AutoStartCause, …>`) and `START_GATE_PLACE` (`Record<AutoStartGate, …>`) |
| `pwa/src/overlord/homePlace.ts` | L1 | C5 | The consent input (`ConsentHome`, `consentHomeOf`), `HOME_TABLE`'s consent rows, `overlordDoorOf`, `homeSettled`'s wait |
| `pwa/src/lib/places.ts` | L1 | C5 | `placesFor` and `deskPlacesFor` (and the private `allPlacesFor`) take the consent, through `overlordDoorOf` |
| `pwa/src/overlord/placeWords.ts` | L1 | C5 | `startNoteOf` and `stoppedNoteOf` yield while the start line is drawn (F8); Start's label "Start now" and its lanes box words |
| `pwa/src/stores/overlord.ts` | L4 | C5 | The consent from the designation read; `useConsentHome`; `useHome` and `useHomeSettled` pass it |
| `pwa/src/skins/PhoneBar.tsx`, `skins/refined/AppBar.tsx`, `skins/instrument/TopBar.tsx` | L4 | C1 | Each call passes `useConsentHome()` (F6) |
| `pwa/src/overlord/ConsentConfirm.tsx` (new) | L4 | C5 | The one confirm, drawn in three places; takes its host's step-up handle and mounts none |
| `pwa/src/overlord/StartLinePart.tsx` (new; not `StartLine.tsx`, which differs from `startLine.ts` only in case), `ThroneParts.tsx`, `OverlordPlace.tsx`, `RestoreBanner.tsx` | L4 | C5 | The line, Try again, the prompt panel; the place's one step-up, which the banner now takes as a prop (F3) |
| `pwa/src/overlord/ConsentRow.tsx` (new), `screens/settings/overlordCards.tsx`, `overlord/BodyPart.tsx`, `fleet/settingsText.ts` | L4, L1 | C5 | The consent row; Start now's lanes box |
| `pwa/src/screens/settings/YourSignInCard.tsx` | L4 | C8 | The confirm beside the first passkey, under the page's one step-up |
| `docs/superpowers/programs/overlord/w339-auto-start-pr4.md` (new) | note | — | What the ledger learns, review 5013 C4's correction |
| Mutation sets and floors: `server/test/sim/consentWireSets.ts` (new), `startLineSets.ts` (new), `autoStartLineSets.ts` (new), `homeSets.ts`, `readinessSets.ts`, `autoStartSets.ts` (R57 to R65 move out), `mutation-floors.test.ts` (held, claim 9465: packet; imports and spreads the three new sets), `mutation-floors.json` (held, claim 9462: packet) | — | — | — |
| Tests (new): `pwa/test/overlord-consent-words.test.ts`, `overlord-start-line.test.ts`, `overlord-consent-confirm.test.tsx`, `overlord-start-line-part.test.tsx`, `settings-overlord-consent.test.tsx`, `security-consent-confirm.test.tsx`; `server/test/overlord-consent-wire.test.ts`, `overlord-start-now-consent.test.ts`, `overlord-autostart-watcher-reach.test.ts`, `overlord-autostart-restart-outcome.test.ts` | — | — | — |
| Tests (extended): `pwa/test/overlord-home-place.test.ts`, `places.test.ts`, `home-route.test.tsx`, `overlord-store.test.ts`, `overlord-api.test.ts`, `overlord-place.test.tsx`, `settings-overlord.test.tsx`, `phone-bar.test.tsx`, `instrument-shell.test.tsx`; `server/test/overlord-consent-actor.test.ts` (A5, A6), `overlord-restore.test.ts` (A7), `overlord-readiness-start-cause.test.ts` (`recoveries`), `overlord-autostart-recovery.test.ts` (R4's title), `census-w8/cadence.test.ts` (the quiz slots); browser `home-root`, `overlord-place`, `settings-overlord` | — | — | — |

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

```ts
// shared/overlord-readiness.ts, additive:
//   ReadinessStart's first arm gains `readonly recoveries?: number` (on `recovering` only; absent means "not served")
// shared/overlord-designation.ts, additive:
//   DesignateBody gains `readonly lanes?: readonly ConsentLane[]` (sorted, unique; absent means "record no consent")
```

`ConsentValuesWire` is `ConsentValues` without `opKey`, which stays on the server. `proposal` is null when the account facts
cannot be read (a throwing read included, on both arms: a test). `startsWith` follows C83 through the one rule
(`consentStartValuesOf`): the row's class and set when a row has gone live (`designatedTerm` > 0), else the consent's when it
reads `on` or `held`, else the proposal (open choice 6); `from` says which. The proposal and Start's opening set differ only for a
pool with no counted account: the proposal leaves such a pool out, because the start would find no account in it.

## Tasks

### Task 1: The wire's words (L0)

- [ ] Packet to the holder of `shared/lane-arm.ts` (claim 9475) before the edit.
- [ ] Red first, `server/test/overlord-consent-wire.test.ts` (shape half): `DesignateBody`'s parser admits a canonical `lanes`
  list and refuses a non-canonical one; an absent `lanes` parses as absent, never `[]`. (The round trip of `ConsentWire` through
  the designation read is Task 3's, where the wire is first produced: F14.)
- [ ] Red first, `server/test/census-w8/cadence.test.ts` gains one case: `QUIZ_SLOT_HOURS_UTC` and `QUIZ_SLOT_MINUTE` spell the
  `OnCalendar` line of `deploy/systemd/ccd-quiz-weekly.timer` that `timerSpellings` already pins (one reader of the timer, not a
  third).
- [ ] Write the types and constants. `ReadinessStart.recoveries?: number` with its doc comment.
- Mutation rows: the parser admitting an unsorted list; the slot minute changed (the census case kills it).

### Task 2: The consent's wire (L1, server)

- [ ] Packet to the holder of `overlordAutoStart.ts` (claim 9509) before the edit: step 6's two lines become one call.
- [ ] Red first, `overlord-consent-wire.test.ts` (decider half), and a set `server/test/sim/consentWireSets.ts` with one floor
  each:
  - `consentStartValuesOf(row, values)`: the one class-and-set rule (F9). A row that is absent or never live
    (`designatedTerm` 0) answers the consent's values, a live row its own. `autoStartVerdict`'s step 6 and
    `overlordDesignationStore.ts#consentActorStands` call it in place of their own copies; their existing cases
    (`overlord-autostart-verdict.test.ts`, `overlord-consent-actor.test.ts`) stand unchanged as the characterization.
  - `consentWireOf(read)`: every arm of `ConsentRead` to its wire arm, `opKey` dropped, `tryAgainPending` from `tryAgainAt`.
  - `consentProposalOf(facts)`: pools holding a counted account, in roster order; `untagged` true only when no pool is tagged;
    null when the facts are unread.
  - `consentStartsWithOf(row, read, proposal)`: `consentStartValuesOf` where the consent reads `on` or `held` or a row has gone
    live (`from: 'row'` or `'consent'`); otherwise the proposal (`from: 'proposal'`); null when nothing is known.
- [ ] Write them in `overlordConsent.ts`.
- Mutation rows: each decider's arms (about 18 mutants over the four), every one killed. Floor keys: `consentStartValuesOf`,
  `consentWireOf`, `consentProposalOf`, `consentStartsWithOf`.

### Task 3: The designation read answers the consent (L4)

- [ ] Red first, route cases in `overlord-consent-wire.test.ts`: the answer carries `consent` with no row (the fresh box:
  `unconfirmed`, `never`, a proposal), with a live row, with the consent `off` and `held`, and with the consent row unreadable
  (`unmeasured`, the designation still answered); an account-facts read that throws answers `proposal: null` on both arms (C16's
  residual); `ConsentWire` round-trips through the answer (moved here from Task 1); an unreadable designation still refuses
  `unavailable`, as today.
- [ ] Wire it in `overlordRoutes.ts`'s GET. The account facts are read once for both the counts and the proposal.
- Mutation rows: the `consent` field dropped on the no-row arm; the proposal built from every account (untagged included).

### Task 4: Start now records the consent (D-9292)

- [ ] Red first, `server/test/overlord-start-now-consent.test.ts`: a designate whose body carries `lanes` appends one
  `authority-consent` `on` record with the form's class, set and lanes after the pending write and after `createBody` succeeds,
  and the consent reads `on`; a body with no `lanes` records nothing; a `createBody` that fails (the `fleetFailed` arm) records
  no consent, and neither does a refused designate (F10); a refused consent write (its second append failing,
  `overlordConsentStore.ts`'s append path) leaves the pending designation and the body standing and answers
  `consent: { recorded: false, word }`; a recorded one answers `consent: { recorded: true }`.
- [ ] Write it in the designate door, on the same serialiser task, after `createBody`: the write is built by the consent door's
  own verdict, `consentDoorVerdict({ state: 'on', model, accountPools, lanes }, read, opKey)`, over a read made there, and goes
  through `setConsent` (F13). No second builder of the record.
- Mutation rows: the consent written before `createBody` (the `fleetFailed` case kills it); the consent written with no
  `lanes`; the refusal folded into the designate's answer.

### Task 5: The restart and rebind count on the wire (L1)

- [ ] `overlordReadiness.ts` is unheld (measured at the go).
- [ ] Red first, `overlord-readiness-start-cause.test.ts` and `server/test/sim/readinessSets.ts` (whose `start:` cases call
  `readinessStartOf` with one argument and pin `recovering` to carry nothing): `recovering` carries `recoveries`, which is
  `autoStartCounts(...).recoveries` at `now` (an entry 24 hours and 1 ms old is not counted, one exactly 24 hours old is); after a
  consumed Try again only the later entries count; while a Try again waits (`tryAgainAt` set) the count is 0; every other cause
  carries none.
- [ ] `readinessStartOf(row, { now, tryAgainAt })` calls `autoStartCounts(row.counts, { now, tryAgainAt, digest: row.counts.digest
  ?? '', liveNow: false })` and reads `recoveries`, which reads neither the digest nor `liveNow` (a comment says so). Its one caller,
  `overlordReadinessLane.ts`, passes the lane's clock and the consent's `tryAgainAt` (`on` only, else null) from the port's new
  `consentRead` (`overlordReadinessWiring.ts`); a consent read that throws passes null.
- Mutation rows, under the existing `readinessStartOf` key in `readinessSets.ts`: the count on every cause; the count from the
  raw list (bypassing `autoStartCounts`, the consumed-tap case kills it); `tryAgainAt` dropped (the waiting case kills it).

### Task 6: The console's words (L1, pwa)

- [ ] Red first, `pwa/test/overlord-consent-words.test.ts` and a set `server/test/sim/startLineSets.ts`:
  - each consent lane's effect, word for word from C85 (the launch profile and its `compact` ownership with `continuity` live,
    continuity's renewals, the anchor slot);
  - `baselineWaitOf(view, now)`, over the Shadow lanes card's read (`LaneArmView`, or that it is not read yet or failed), one
    answer, first match: nothing when the baseline is recorded; `unread` when the baseline or the view cannot be read; `narrow`
    naming the lane when the baseline is not yet and one of the three consent lanes reads live ("The replay quiz can make its
    baseline only while all three lanes are in shadow: set `<lane>` back to shadow"); `hand-run` naming the oldest pending run
    when a run recorded by hand waits for the operator's confirm on the card (the line links to that row); `stopped` with the
    week's stop word when the last tick's outcome is `waiting`, `refused` or `failed`; `next-week` naming the next ISO week when
    this week's tick reads `done` and `ok` with no baseline (the week after a narrowing confirmed as a non-baseline); else
    `slot`, "Waiting for the replay quiz's first baseline: next slot at `<time>`";
  - `nextQuizSlot(now)`: the next of the four UTC slots, rolling over midnight; `nextIsoWeek(now)`: the next ISO week's key,
    rolling over the year;
  - the three draw rules (F13): `consentPromptShown(consent, caps)` for the Throne Room's panel (the consent reads
    `unconfirmed`), `consentPasskeyShown(consent, signIn, passkeys)` for the Security card (sign-in armed, at least one passkey,
    the consent `unconfirmed`, `overlord-v1` advertised), and `consentRowOf(consent)` for the Its session card's row (its word,
    its values, whether a switch is offered: none for `unmeasured` or not served).
- [ ] Red first, `pwa/test/overlord-start-line.test.ts`: `startLineOf({ consent, designation, start, laneArm, now })` answers one
  line per §4 case. The cause half is a full `START_CAUSE_LINE: Record<AutoStartCause, …>` (F11): "Confirm once to start the
  Overlord" (the consent `unconfirmed`, `never`, whatever the lane's cause; the lane's own `unconfirmed` cause draws the same
  line), "Confirm again …" (`held`), "Starting the Overlord" (`pending`, and `probe-due`, the lane asking the fleet box before a
  start), "Waiting on `<gate>`" with the gate's sentence and link (all ten gates; `baseline-missing` carries `baselineWaitOf`'s
  answer, `overlord-lanes-unarmed` names the ticked lanes not live), "Could not start: `<outcome>`. Next try at `<time>`"
  (`backing-off`), "Bringing the Overlord back" with the count (`recovering`; no count when `recoveries` is absent), "Could not
  start: `<outcome>`" naming the stop with Try again (`failed`, each of `third`, `ceiling`, `recoveries`), the unread line for
  `unmeasured`, and none for `live`, `consent-off`, the consent `off` and an absent `start`. A line never offers a tap the lane
  makes itself.
- [ ] `START_GATE_PLACE` is a full `Record<AutoStartGate, …>`, all ten named (F11): `auth-off` and `insecure-origin` to Settings
  › Security; `authority-rolled-back` and `journal-unreadable` to the Confirm the restore banner on this page (no link);
  `capability-missing` and `launch-profile-unmet` to the Updates card; `overlord-lanes-unarmed` and `baseline-missing` to the
  Shadow lanes card in Settings › Debug (or the pending run's row); `overlord-single-account` to the Accounts screen;
  `bad-request` to the Its session card.
- [ ] Write `consentWords.ts` and `startLine.ts`. While `startLineOf` draws a line, `startNoteOf` and `stoppedNoteOf` answer null
  (each takes `startLineDrawn: boolean`), so the slot holds one line (§4: "with the consent on, a failed start shows on the
  Throne Room line"; F8: while the lane recovers a bound dead body the stopped note no longer says "It has stopped").
- Mutation rows: each line's arm, each gate's place, each baseline-wait arm, the slot and week roll-overs, each draw rule, and
  each yield; every one killed (about 40 mutants). Floor keys: `startLineOf`, `baselineWaitOf`, `nextQuizSlot`, `nextIsoWeek`,
  `consentPromptShown`, `consentPasskeyShown`, `consentRowOf`; the two yields under the existing `startNoteOf` and
  `stoppedNoteOf` keys if the floors name them, else in `startLineSets.ts` under `startLineOf`.

### Task 7: The home and the doors (L1, pwa)

- [ ] Red first, `overlord-home-place.test.ts` and `places.test.ts`: with the consent `on` or `unconfirmed`, `none` and
  `failed-start` answer the Throne Room (why `start-consent`) unless the rung is `off`; with the consent `off`, `unmeasured` or
  not served, today's answers stand; an unreadable designation still goes to the Fleet. The Overlord's door is drawn in the same
  state, and `deskPlacesFor` then gives the desk a Fleet door. The places cases go through `placesFor` and `deskPlacesFor`
  (`allPlacesFor` is private). Every table stays total.
- [ ] Red first, `homeSettled` (F7): while the consent puts `none` or `failed-start` on the Throne Room, the home is not settled
  while the ladder loads (its `off` would send it to the Fleet); with the consent off, today's answer stands.
- [ ] Add the consent input (`ConsentHome`: `on`, `off`, `unmeasured`, `not-served`; `consentHomeOf(wire | undefined)`, with
  `unconfirmed` read as `on`) to `homePlace`, `homeSettled` and the places functions. The door goes through one decider,
  `overlordDoorOf(d, consent)` (`OVERLORD_DOOR[d.kind]`, or the consent `on` with `none` or `failed-start`), so the home and the
  door read the consent through one function each. Extend `HomeAnswer` and the `homeSets.ts` set.
- [ ] The three callers take the consent from one new store hook beside `useDesignationState`, `useConsentHome()`:
  `skins/PhoneBar.tsx` (`placesFor`), `skins/refined/AppBar.tsx` and `skins/instrument/TopBar.tsx` (`deskPlacesFor`). Their tests,
  `phone-bar.test.tsx` and `instrument-shell.test.tsx`, gain a case each: the door drawn under the consent with nothing bound.
- Mutation rows (in `homeSets.ts`, under the existing `homePlace`, `homeSettled` and places keys): `unconfirmed` read as off; the
  rung `off` row lost; the door not drawn under the consent; the desk's Fleet door rule unchanged; `homeSettled` not waiting under
  the consent.

### Task 8: The store and the API (L3, L4)

- [ ] Packet to the holder of `pwa/src/lib/api.ts` (claim 9493) before the edit.
- [ ] Red first, `overlord-api.test.ts` and `overlord-store.test.ts`: `overlordAutoStart` posts each of the three bodies and
  passes a refusal through; `designate` sends `lanes` only when given; the store keeps the consent from each designation read,
  keeps it absent for an older server, and `useHome`, `useHomeSettled` and `useConsentHome` pass it.
- [ ] Write them. Plumbing only: no decision, so no mutation row (F14 notes it).

### Task 9: The confirm (L4)

- [ ] Red first, `pwa/test/overlord-consent-confirm.test.tsx`: it shows the class and set that will start (`startsWith`, R1),
  the class picker (`opus` by default, `fable` allowed) and the set fieldset (opening on the proposal) only where they decide
  the start; each lane not yet live with its full effect and one "Set these live too" box, ticked by default; the baseline wait
  where there is none (`baselineWaitOf`). A hidden picker posts `startsWith`'s values (C7's residual). Confirm posts `on` with
  the class, set and lanes through the host's step-up handle (`stepUp.runAct`); "Not by itself" posts `off` with no step-up; a
  `step-up-required` refusal draws Confirm it's you from the same handle and waits for the operator's tap; `auth-off` says
  sign-in is off and links Settings › Security.
- [ ] Write `ConsentConfirm.tsx` on `ui` primitives (`Section`, `RadioFieldset`, `Button`, `TextLink`) and the existing
  `AccountSetFieldset`. It takes `stepUp: StepUp` (the `useStepUp` handle) as a prop and mounts no instance of its own (F3); a
  test renders it with a spy handle and counts no `useStepUp` call inside it.
- Mutation rows: the box unticked by default; a lane already live listed; the step-up skipped on `on`.

### Task 10: The Throne Room's line, Try again and the prompt (L4)

- [ ] Red first, `pwa/test/overlord-start-line-part.test.tsx` and `overlord-place.test.tsx`: the notes slot draws the start
  line; Try again draws only on `failed`, posts `{ tryAgain: true }`, and shows the door's refusal words; with the consent
  `unconfirmed` the confirm draws in the notes slot (review 4869 A3: a box whose Retire landed row-only reads `never`, so it asks
  again); with the lane `recovering` a bound dead body, the slot draws "Bringing the Overlord back" and no stopped note (F8); the
  baseline wait and the named lane draw from the Shadow lanes card's read; the Throne Room census still finds no Start, Rebind or
  ladder control.
- [ ] Red first, one step-up on the Throne Room (F3): `OverlordPlace` mounts the place's one `useStepUp` and hands it to
  `RestoreBanner` (which takes it as a prop and mounts none) and to the prompt panel; a render with the banner and the prompt
  both drawn counts one instance (a spy on the hook's module).
- [ ] Write `StartLinePart.tsx`; draw it and the prompt panel in `OverlordPlace.tsx`'s notes slot. The place reads the Shadow lanes
  card's read (`api.laneArm`) while the line or the prompt needs it (the consent `unconfirmed`, or a `waiting` cause on
  `baseline-missing` or `overlord-lanes-unarmed`), again when that cause or gate changes and when the page comes back to the
  front. `OverlordPlace.tsx`'s header comment says the place now keeps the one step-up.
- Mutation rows: Try again on a `backing-off` line; the prompt drawn with the consent `on`; a second step-up instance in the
  prompt (the count case kills it).

### Task 11: The Its session card's consent row and Start now

- [ ] Red first, `pwa/test/settings-overlord-consent.test.tsx` and `settings-overlord.test.tsx`: the row "Start the Overlord by
  itself" shows the word, the class, the set and the lanes recorded; turning it on opens the confirm in the card under the
  card's step-up; turning it off posts `off` with no step-up; `unmeasured` shows the reader's detail and offers no switch. Start
  reads "Start now", its form says it also turns the start consent on, gains the "Set these live too" box with each lane not
  yet live and its effect, and its body carries `lanes`. With the designation answer carrying no `consent` (an older server),
  the form draws no box and the body carries no `lanes` (F10 (a)): a case each way. With every lane live, the box is not drawn
  (C1's residual).
- [ ] Write `ConsentRow.tsx`, wire it into `SessionCard`, and extend `BodyPart`'s Start form, all under `OverlordSection`'s one
  step-up. `SETTINGS_CARDS.session`'s purpose names the consent.
- Mutation rows: the off switch asking a step-up; Start's body without `lanes`; `lanes` sent to a server that serves no
  consent.

### Task 12: The confirm beside the first passkey

- [ ] Red first, `pwa/test/security-consent-confirm.test.tsx`: with sign-in armed, at least one passkey and the consent
  `unconfirmed`, the confirm draws under the passkey list; with no passkey, a confirmed consent or no `overlord-v1`, it does not
  (the rule is `consentPasskeyShown`, Task 6).
- [ ] Write it in `YourSignInCard.tsx`: a wrapper drawn only while `consentPasskeyShown` holds mounts the page's one `useStepUp`
  (Settings › Security mounts none today, measured) and hands it to `ConsentConfirm`; a render counts one instance.
- Mutation rows: the passkey count ignored (the no-passkey case kills it); the confirm drawn with the consent `on` (F14).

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
- [ ] R4: the recovery test's case title at `overlord-autostart-recovery.test.ts`'s first `CONTROL` case (the one before the
  ceiling case; there are two) drops "CONTROL" and names the 2-hour edge it pins.

### Task 15: Review 4869's and 4903's carries

- [ ] A5, red first, `overlord-consent-actor.test.ts`: on the `designatedTerm` 0 row, opus with the row's set, fable with the
  consent's set and a third set are each refused, with the row unchanged.
- [ ] A6, red first, the same file: a designate under the consent actor with the set reordered or with a duplicate writes the
  admitted source's set in its own order. The fix is in `overlordDesignationStore.ts`'s designate: write the source's values,
  not the caller's.
- [ ] A7, red first, `overlord-restore.test.ts`: a consent-actor designate on the row Confirm the restore inserted
  (`designatedTerm` 0) takes the consent's values. C45 and C46 worded by the field: a spec packet.
- [ ] A2's remaining text: the two header edits are already on `main` (`overlordConsentStore.ts`'s header and
  `retireConsentVerdict`'s comment in `overlordConsent.ts`, recorded in `w319-auto-start-pr2.md`), so only the spec's C84 row in
  the calls table remains: a spec packet (F12).
- [ ] A8's title in `face-names-store.test.ts`, if its holder agrees (PR 2 left it to the name-pool run).
- [ ] R1: the C84 sentence "the class and the set it starts with" gains "(the row's, once a designate has gone live; C83)":
  a spec packet. The confirm shows `startsWith` (Task 9).
- [ ] 4903 A4: `autoStartRecordLine` gets its own `MUTANT_SETS` key and floor. The mutants R57 to R65, every one of which mutates
  the line function (F12), move from `autoStartSets.ts`'s `autoStartRecordOf` set to a set of their own,
  `server/test/sim/autoStartLineSets.ts`, run against the record's line cases. Floors are kill scores, not counts, so
  `autoStartRecordOf`'s stays at 1 over its remaining mutants and the new key gets a floor of 1, by a packet to the holders of
  `mutation-floors.json` and `mutation-floors.test.ts`.
- Mutation rows: A6's write of the caller's list (the reorder case kills it).

### Task 16: The note

- [ ] `docs/superpowers/programs/overlord/w339-auto-start-pr4.md`: what landed, the departures, the slips, C4's correction,
  the dependence line, and which carries closed.

## Claims and contested paths

Measured from the claims list on 2026-12-05. Each holder gets an exact diff, checked with `git apply --cached --check` on the
base, before the edit. A holder's objection stops that edit, and the plan then says what was left.

| Path | Held by (claim) | Packet |
|---|---|---|
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | another Overlord run (9464) | C84's R1 clause, C84's calls-table row (A2), C45 and C46 by the field (A7), the confirm's place in the Security card (open choice 3) |
| `server/test/sim/mutation-floors.json` | the same run (9462) | Every new floor key: `consentStartValuesOf`, `consentWireOf`, `consentProposalOf`, `consentStartsWithOf`, `startLineOf`, `baselineWaitOf`, `nextQuizSlot`, `nextIsoWeek`, `consentPromptShown`, `consentPasskeyShown`, `consentRowOf`, `autoStartRecordLine`, and the two `placeWords.ts` keys, each at 1 (floors are kill scores); existing keys unchanged, since a set that grows keeps its score. This row named the first packet's 14 keys; the build added 11 more by a second packet (consent 51912), so 25 keys in all, each at 1 and each byte-equal to its packet (review 5093 F9) |
| `server/test/sim/mutation-floors.test.ts` | the same run (9465) | Imports and spreads `consentWireSets.ts`, `startLineSets.ts` and `autoStartLineSets.ts` |
| `server/src/coord/overlordStartPass.ts`, `overlordAutoStartStore.ts`, `overlordAutoStart.ts` | a Kit run (9509) | S5's two comments; step 6 calling `consentStartValuesOf` (F9) |
| `shared/lane-arm.ts`, `server/test/overlord-consent-store.test.ts`, `overlord-autostart-store.test.ts` | the same Kit run (9475) | `QUIZ_SLOT_HOURS_UTC` and `QUIZ_SLOT_MINUTE` in `lane-arm.ts`; none planned for the two tests (new cases go in new files) |
| `pwa/src/lib/api.ts` | a polish run (9493) | `overlordAutoStart`, the designation answer's `consent`, `designate`'s optional `lanes` |
| `server/src/watch.ts` | a collab run (9529) | None: Task 14's R2 mutates it only in a scratch measurement, never committed |

Each packet goes to its holder only, never copied to the coordinator. Unheld paths this PR claims at the go, all-or-nothing:
the plan and the note, `shared/overlord-consent.ts`, `shared/overlord-readiness.ts`, `shared/overlord-designation.ts`,
`overlordConsent.ts`, `overlordReadiness.ts`, `overlordReadinessLane.ts`, `overlordReadinessWiring.ts`, `overlordRoutes.ts`,
`overlordDesignationStore.ts`, every `pwa/src` file above but `lib/api.ts`, the three new and three extended set files
(`homeSets.ts`, `readinessSets.ts`, `autoStartSets.ts`), and the test files above. Paths are measured again at the claim.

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
- "Waiting on you" stating the baseline wait (C85: "The line, the consent prompt and Waiting on you all say so"): the line and
  the prompt say it in this PR. Waiting on you's start item is the lane's own failed item (PR 3), raised only on a stop, and the
  baseline wait raises no item; a Waiting on you row for the wait would be a new item kind with its own writer, which this
  console PR does not add. Named for the coordinator (the review's whole-branch note 1).

## Departures

Numbers issued by the ledger allocator for this wave (D-9424 to D-9431), defined below.

| D-number | Slug | What |
|---|---|---|
| D-9424 | `consent-on-designation-read` | The console reads the consent from a `consent` field on the designation read, both arms (open choice 1). |
| D-9425 | `consent-unconfirmed-is-home` | `unconfirmed` counts as on for the home and the Overlord's door, so a fresh install meets the confirm (open choice 2). |
| D-9426 | `consent-confirm-in-your-sign-in-card` | "At sign-in setup, beside the first passkey" is the Your sign-in card on Settings › Security (open choice 3). |
| D-9427 | `consent-prompt-inline-recorded` | The Throne Room's prompt is an inline panel whose two answers are recorded on the server; no device flag (open choice 4). |
| D-9428 | `consent-proposal-server-side` | The proposed set is a server L1 function over the counted accounts (open choice 5). |
| D-9429 | `start-now-consent-after-body` | Start now records the consent in its own transaction once `createBody` succeeds; the `fleetFailed` arm, a refused designate and a body with no `lanes` record nothing (open choice 7, ruled F10). |
| D-9430 | `start-recoveries-on-wire` | `ReadinessStart.recoveries` is the lane's own count (`autoStartCounts`), served on the readiness wire (open choice 9, ruled F2). |
| D-9431 | `quiz-slots-constant` | The quiz's four slots are an L0 constant held equal to the timer's line by the cadence census. |

## Deviations found

- **D-9424** (`consent-on-designation-read`): `GET /api/overlord/designation` answers `consent` (the read's wire, the proposal and
  `startsWith`) on both arms; no new route.
- **D-9425** (`consent-unconfirmed-is-home`): `consentHomeOf` reads `unconfirmed` as `on` for the home and the door.
- **D-9426** (`consent-confirm-in-your-sign-in-card`): the console has no sign-in setup screen; the confirm is drawn on Settings ›
  Security's Your sign-in card under the passkey list while `consentPasskeyShown` holds. The spec's sentence gains the place by a
  packet.
- **D-9427** (`consent-prompt-inline-recorded`): the Throne Room's one-time prompt is an inline panel in the notes slot; Confirm
  and "Not by itself" are recorded on the server, so no device keeps a flag.
- **D-9428** (`consent-proposal-server-side`): `consentProposalOf` (server L1) proposes the pools that hold a counted account,
  untagged only when no pool is tagged.
- **D-9429** (`start-now-consent-after-body`): Start now's consent record (D-9292) is written after `createBody` succeeds, through
  `consentDoorVerdict` and `setConsent`, in its own transaction; it is never written on `fleetFailed`, on a refused designate or
  for a body with no `lanes`, and a refused consent write leaves the start standing and answers `consent: { recorded: false }`.
- **D-9430** (`start-recoveries-on-wire`): `ReadinessStart.recoveries` (additive) is `autoStartCounts(...).recoveries` at the
  serve, so a Try again resets the line's count as it resets the lane's.
- **D-9431** (`quiz-slots-constant`): `QUIZ_SLOT_HOURS_UTC` and `QUIZ_SLOT_MINUTE` in `shared/lane-arm.ts`, held equal to
  `deploy/systemd/ccd-quiz-weekly.timer`'s `OnCalendar` line by a case in the cadence census.

Fix round 1 (review 5093, call 3631):

- **D-9437** (`consent-pieces-row-retire-arm`): the spec's pieces-table row for the consent switch, and C84's row in the
  decisions table, say Retire turns the consent off in every state but §3.2's one arm (no consent row while the journal is not
  coherent, which writes nothing). Both edits were outside the spec packet's list; they restate what the shipped writer does.
- **D-9438** (`consent-prompt-shows-row-values`): C84's prompt bullet gains a second sentence: where a row has gone live, the
  prompt shows the row's class and set as the ones a start will use (C83), which the server answers (`startsWith`). Outside the
  spec packet's list.
- **D-9439** (`consent-rules-read-sign-in`): `consentPromptShown` and `startLineOf` take the console's sign-in read (`SignInRead`):
  the prompt is drawn only while sign-in is armed or unread, and with sign-in read off the line waits on `auth-off`. An
  `unconfirmed` consent over a bound Overlord draws no line (its body lives; the prompt still asks). Tasks 6 and 7 said neither.
- **D-9440** (`start-line-stale-cause-is-starting`): under a consent read of `on`, the lane's `unconfirmed` and `consent-off`
  causes are stale (its last pass ran before the consent changed), so the line reads `starting`, or no line over a bound
  Overlord, never "Confirm once" (review 5093 C1).
- **D-9441** (`start-line-auth-off-from-readiness`): when the designation read is refused `auth-off` (the account gate, sign-in
  dark), the store keeps that refusal beside the consent, and the line draws the readiness read's own cause: `waiting` on
  `auth-off`, and the lane's `unconfirmed` as the same wait. The designation door's gate is unchanged (review 5093 C2).
- **D-9442** (`start-notes-yield-to-moving-lines`): the stopped note and the start note step aside only for a line that says the
  lane is moving or has failed (`starting`, `recovering`, `backing-off`, `failed`, and `could-not-start`, which says the start
  note's own words); an `unread`, a `waiting` or a confirm line leaves them drawn (review 5093 F4).
- **D-9443** (`armed-modes-in-shared`): the table of armed sign-in modes and `armedMode` move to L0 beside `AuthStatus`, in
  `shared/auth-modes.ts`, the one owner, which imports only `AuthStatus`'s type from `shared/api.ts`; `pwa/src/lib/auth.ts`
  re-exports them for its callers and `consentWords.ts` and `startLine.ts` read them, so its own `ARMED_SIGN_IN` is gone
  (review 5093 CF2). Not inside `shared/api.ts`, as the ruling named: that file is capped (D-8635) and main holds it at its
  cap, so the first push's seven code lines there failed the growth check; `shared/api.ts` is back to main's bytes.
- **D-9444** (`iso-week-in-shared`): `utcIsoWeek` moves to `shared/iso-week.ts`, the one copy the server and the console import
  (`server/src/time/rules.ts` re-exports it for its callers, so its ring stays L1); the console's `isoWeekOf` is its key. The
  deploy runner's `weekKeyOf` stays apart (the runner bundles no TypeScript), held equal by the cadence census (review 5093 CF5).
