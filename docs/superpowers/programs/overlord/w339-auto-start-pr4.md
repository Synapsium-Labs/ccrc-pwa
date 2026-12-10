# Overlord wave 339, run 5071: the Overlord starts by itself, PR 4 of 4 (the console)

Plan: `docs/superpowers/plans/2026-12-05-overlord-auto-start-pr4.md`, revised at the go (call 3605, plan review 5078, every
finding folded). Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.2.1 (C83 to C87) and §4, "While it starts".
Pull request #4358.

## What landed

- **The consent on the designation read** (`GET /api/overlord/designation`, D-9424). A `consent` field beside `designation`, on
  both arms. It carries the read word (`consentWireOf`: the record's key never leaves the server), the product's proposal
  (`consentProposalOf`, D-9428: class `opus` and every pool that holds a counted account, untagged only when no pool holds one;
  null when the account facts cannot be read), and the class and set a start would use (`consentStartsWithOf`: the row's once
  a designate went live, else the consent's, else the proposal). A consent read that throws is `unmeasured`, never a refusal.
  With a row, a facts read that throws still refuses `unavailable` (the existing pin in `overlord-designate-route.test.ts`);
  with no row the answer stands with `proposal: null`.
- **Start now records the consent** (D-9292, D-9429). Only once `createBody` succeeds, through the consent door's own verdict
  and the consent store's one writer. The `fleetFailed` arm and every earlier refusal record nothing, and a body with no
  `lanes` records nothing. The answer carries `consent: {recorded: true}` or `{recorded: false, word, detail}`; a refused
  write leaves the start standing. `DesignateBody.lanes` is optional and canonical (`isConsentLaneList`). The consent census
  now counts the designate door among the consent's writers.
- **Recoveries on the readiness wire** (D-9430). `ReadinessStart.recoveries` on `recovering` only, counted by the lane's own
  `autoStartCounts`, so a waiting Try again resets the served count as it resets the lane's. The readiness port gains
  `consentRead`.
- **One class-and-set rule** (`consentStartValuesOf`, review 5078 F9): the start lane's step 6, the designate admission under
  the consent actor (A6) and `consentStartsWithOf` all ask it.
- **The quiz's slots as an L0 constant** (`shared/lane-arm.ts#QUIZ_SLOT_HOURS_UTC`, `QUIZ_SLOT_MINUTE`, D-9431), held equal to
  the weekly timer's line by a case in `census-w8/cadence.test.ts`.
- **The console's deciders** (L1): `pwa/src/overlord/startLine.ts` (the one line under the Throne Room's header, the gate
  table with a sentence and a place for every gate, the stop words, `laneArmKeyOf`) and `pwa/src/overlord/consentWords.ts` (C85's
  lane effects word for word, the confirm's and the row's words, the baseline wait, the quiz's next slot and next ISO week, the
  three draw rules, Start now's words, `laneLiveIn`, the one test of a lane's state).
- **The components**: `ConsentConfirm` (it mounts no step-up and takes the host's handle), `StartLine` in `StartLinePart.tsx`
  (Try again only on a stop, and not while one is queued; the file is not `StartLine.tsx`, which a case-insensitive disk could
  not tell from the decider `startLine.ts`, as the module-case census in `drawer-keybar.test.tsx` found on the first push), `ConsentRow` (the Its session card's "Start the Overlord by itself"), Start now's
  "Set these live too" box in `BodyPart`, and the confirm beside the first passkey in Settings › Security's sign-in card.
- **One step-up per screen** (F3). The Throne Room's `OverlordPlace` mounts the one `useStepUp`, and also draws its step once:
  the restore banner and the consent prompt both take `hostDrawsStep`. That closes a case the build found, where both could
  draw "Confirm it's you" from one handle. The place's source census now allows exactly one `ConfirmItsYou` in
  `OverlordPlace.tsx` beside its one `useStepUp(`.
- **Home and doors under the consent** (D-9425): `unconfirmed` counts as on for `homePlace`, the places list and the desk's
  Fleet door, so a fresh install meets the confirm.
- **Mutation sets and floors**: `consentWireSets.ts`, `startLineSets.ts`, `autoStartLineSets.ts`, plus new mutants in
  `homeSets.ts` and `readinessSets.ts`. Every mutant is killed, and each new key's floor is 1. Floors are kill scores, so
  `autoStartRecordOf` keeps 1 over its remaining mutants. The plan's earlier "lowered by nine" was corrected.

## The build's own review (two Opus lenses, before the push)

- **The proposal** offered untagged accounts whenever no pool held a counted account, which is against C84 ("It leaves
  untagged accounts out when pools exist") and C46. It now offers them only where no pool is tagged at all, and pools that hold
  no counted account propose the empty set, which waits on `overlord-single-account`.
- **The Throne Room** said "Confirm once to start the Overlord" over a bound Overlord whose consent read `unconfirmed`, and
  hid the stopped note. It now draws no line there; the prompt still asks. The prompt is drawn only while sign-in is armed
  or unread (C84, "on a box whose sign-in is already armed"), and with sign-in off the line waits on sign-in.
- **Loading is kept apart from a failed read**: the Shadow lanes card's read is `loading` until it answers, and the confirm's
  Confirm waits for it. An unreadable pending list or tick reads `unread`, never "next slot".
- Also: a hidden class picker posts the start's own class, one pool-set text, Try again's own refusal words, unknown
  consent words draw nothing, and every gate link resolves through the router.
- Census and parity: Start now's consent writer is pinned to the designate door's body. The console's ISO week, the weekly
  runner's week key and the server's `utcIsoWeek` are held equal (the cadence census). The reason first given for three copies
  ("the PWA bundles no server code") did not hold for a function that imports nothing; fix round 1 made it one copy in
  `shared/` (below).
- The first push's fast run found two more: the module-case census (the component file renamed, above), and the seven-day
  census in `token-shared.test.ts`, which counted the console's next-ISO-week step (`7 * DAY_MS`) as a 25th seven-day holder.
  The next week is a calendar step, so `nextIsoWeek` now takes the same UTC day a week on by `Date.UTC`'s day arithmetic and
  holds no interval. The census is unchanged. The `nextIsoWeek` set's mutants W1 and W2 (`startLineSets.ts`, not the census,
  which has none) now mutate that step (corrected at review 5093 F15).
- Left as nits: `StartNowConsent.word` stays a plain string; the no-row designation read now reads the account facts on each
  poll (a throw answers `proposal: null`); the hand-run wait links to the Shadow lanes card, not to the run's row.

## Fix round 1 (review 5093, call 3631)

No blocker and no safety finding. What changed:

- **C1, the stale line** (D-9440). Under a consent read of `on`, the lane's `unconfirmed` and `consent-off` causes are its last
  pass's, so the line now says "Starting the Overlord" (no line over a bound Overlord) until the next pass, never "Confirm once".
  The case that pinned the old behaviour changed first, red.
- **C2, the sign-in wait on a fresh load** (D-9441). The store keeps a designation read refused `auth-off` apart from the
  consent (`consentRefused`), and the line draws the readiness read's own cause then: its wait on `auth-off`, and the lane's
  `unconfirmed` as the same wait. The designation door's gate is unchanged. New cases fake no consent answer: the decider's,
  the store's (a real `ApiError` refusal) and the place's.
- **CF2, one owner for "is sign-in armed"** (D-9443). `ARMED_MODES` and `armedMode` live at L0 beside `AuthStatus`, in
  `shared/auth-modes.ts`, which imports only `AuthStatus`'s type. The first push put them inside `shared/api.ts` (by packet,
  claim 9530, consent 52154), and the fast run failed the growth check there: the file is capped (D-8635), main holds it at its
  cap of 5140 code lines, and the seven new ones made 5147. So `shared/api.ts` is back to main's bytes and the held-file edit is
  withdrawn. `lib/auth.ts` re-exports them and `consentWords.ts` reads them. Its `ARMED_SIGN_IN` is
  gone, and the mutants that mutated that table (K8 to K12) with it.
- **CF4, the spec**. The two spec edits outside the packet list are ledgered (D-9437, D-9438), and §4 C8 says that an
  `unconfirmed` consent counts as on (D-9425), by packet (claim 9553, consent 52140).
- **CF5 and R1, the ISO week** (D-9444). `utcIsoWeek` is one copy in `shared/iso-week.ts`, which the server reads through
  `time/rules.ts` (a re-export, so the file stays L1 and its callers are unchanged) and the console's `isoWeekOf` reads for
  its key. The runner's `.mjs` copy stays, held equal by the cadence census. Its mutation set (`quizSets.ts` QUIZ_WEEK_SET)
  now mutates the shared file and gains the year mutant (W6, moved from the console's W7). The pwa test has the 2024-12-23
  case: with the year mutant applied by hand it fails (`2024-W53` for `2025-W01`), and it passes restored.
- **F4, the notes** (D-9442). The stopped note and the start note step aside only for `starting`, `recovering`,
  `backing-off`, `failed` and `could-not-start`. My call on `could-not-start`, which the ruling did not list: that line says
  the start note's own failed sentence, so drawing both would say it twice. `startLineShown` became `startLineHoldsNotes`.
- **F5, the planned cases**. `overlord-api.test.ts` pins the consent door's three bodies, a refusal passing through and Start
  now's `lanes` only when given; `home-route.test.tsx` pins the home under the consent (on and unconfirmed to `/overlord`, off to
  `/fleet`). Both pin plumbing that already worked, so neither was red first.
- **F8**: `ConsentPoolsWire` is `PoolSet`, and the consent's class fields are `OverlordModelClass`.
- **F9**: the plan's two decider changes are ledgered (D-9439), and its floors row now says the build sent two packets
  (14 keys, then 11), each applied byte-equal.
- **F15**: the sentence crediting W1 and W2 to the census is corrected (above).

The other minors, with my call on each:

- **F10** (L1 modules import pure values such as `ROUTES`): kept. The imports are pure and the rings stay legal; the plan's
  "types and L0 only" was stricter than the ring rule, and a route path is a fact the decider needs.
- **F11** (no place case for the restore banner's refusal through the one step-up): left for a later wave. The census
  (one `ConfirmItsYou`, one `useStepUp(` in the place) and the consent prompt's refusal case cover the shared handle.
- **F12** (the mutation sets restate the PWA deciders' cases): kept. The sets run in the server suite and cannot import pwa
  test files. The year-end drift R1 measured is closed by the shared copy.
- **F13** (Start now's step-up pinned only for a body without `lanes`): left. The door asks the step-up before it reads the body,
  and the reviewer's own mutant M2 is killed by the existing pin.
- **F14** (the `unmeasured` check that only narrows the type): kept, as the reviewer found no kill overstated.

## Departures (issued at the go)

| D | Slug |
|---|---|
| D-9424 | consent-on-designation-read |
| D-9425 | consent-unconfirmed-is-home |
| D-9426 | consent-confirm-in-your-sign-in-card |
| D-9427 | consent-prompt-inline-recorded |
| D-9428 | consent-proposal-server-side |
| D-9429 | start-now-consent-after-body |
| D-9430 | start-recoveries-on-wire |
| D-9431 | quiz-slots-constant |

Fix round 1 added eight:

| D | Slug |
|---|---|
| D-9437 | consent-pieces-row-retire-arm |
| D-9438 | consent-prompt-shows-row-values |
| D-9439 | consent-rules-read-sign-in |
| D-9440 | start-line-stale-cause-is-starting |
| D-9441 | start-line-auth-off-from-readiness |
| D-9442 | start-notes-yield-to-moving-lines |
| D-9443 | armed-modes-in-shared |
| D-9444 | iso-week-in-shared |

The plan's Deviations found section defines each.

## Review 5013's C4, corrected

PR 3's note understated the failed item. The start lane's failed item is `blocking`, like the invariant findings; the
readiness item is `soon` or `later`. While it is open, it also holds the coord-ball rung and the idle nudge of the
coordinator of a programme slugged `overlord`, and both lift when it closes. PR 3's note is not edited, since task notes are
new files.

## Carries closed

- Review 5013: R2 (the watcher hands its item reach to the start pass, `overlord-autostart-watcher-reach.test.ts`), S2
  (`recordRestartOutcomeInTx`'s refusals, `overlord-autostart-restart-outcome.test.ts`), S5 (the start pass's header and the
  lane write's comment, by packet), C4 (above), R4 (the recovery case's title names the 2-hour edge).
- Review 4869: R1 (the confirm shows `startsWith`), A2's remaining text, A3's prompt case, A5 (characterization), A6 (a
  designate under the consent actor writes the admitted source's set, never the caller's list), A7, A8's title.
- Review 4903: A4 (`autoStartRecordLine` has its own mutant set and floor).
- PR 3's "Not in this wave": the console's words for `consent-off` and the readiness `start` field.

## Dependence

This wave adds no dependence on the coding harness. Every new piece reads facts the server already holds and calls doors that
already exist. The one new server act is Start now's consent record, through the consent store's one writer.

## Held files, by packet

- `shared/lane-arm.ts`, `overlordAutoStart.ts`, `overlordStartPass.ts`, `overlordAutoStartStore.ts` (claims 9475 and 9509).
- `pwa/src/lib/api.ts` (claim 9493).
- The design spec (claim 9464, then 9553 for fix round 1's §4 C8).
- The two mutation-floors files (claims 9462 and 9465).
- `pwa/test/control-census.test.ts` (claim 9564).

Each edit is byte-equal to its consented packet. Fix round 1's `shared/api.ts` packet (claim 9530) was consented and applied,
then withdrawn after the fast run on its head, which failed the growth check (above, CF2): this branch leaves that file as main
holds it.

## Slips

- Two build agents wrote tree files with shell writers once each: a `sed -i` on `overlord-readiness-start-cause.test.ts`, which
  mangled four lines that were repaired with Edit, and heredoc appends to two pwa test files. The content was checked, and the
  suites pass.
- Task 2's server decider was written before its tests, so it has no true red. Its route cases were red before the `consent`
  code, and its mutant set kills every mutant.
- `pwa/test/restore-banner.test.tsx` and the control census were edited outside the plan's file list. The first was claimed
  (9569), the second went by packet.
- Fix round 1 pushed seven code lines into `shared/api.ts` without first checking its growth stage. The file is capped, and the
  fast run's growth check failed on it (server shards 3 and 4). The second push moves the table to `shared/auth-modes.ts`.
