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
  runner's week key and the server's `utcIsoWeek` are held equal (the cadence census); the three copies stay, since the PWA
  bundles no server or deploy code.
- The first push's fast run found two more: the module-case census (the component file renamed, above), and the seven-day
  census in `token-shared.test.ts`, which counted the console's next-ISO-week step (`7 * DAY_MS`) as a 25th seven-day holder.
  The next week is a calendar step, so `nextIsoWeek` now takes the same UTC day a week on by `Date.UTC`'s day arithmetic and
  holds no interval. The census is unchanged, and its mutants W1 and W2 now mutate that step.
- Left as nits: `StartNowConsent.word` stays a plain string; the no-row designation read now reads the account facts on each
  poll (a throw answers `proposal: null`); the hand-run wait links to the Shadow lanes card, not to the run's row.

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
- The design spec (claim 9464).
- The two mutation-floors files (claims 9462 and 9465).
- `pwa/test/control-census.test.ts` (claim 9564).

Each edit is byte-equal to its consented packet.

## Slips

- Two build agents wrote tree files with shell writers once each: a `sed -i` on `overlord-readiness-start-cause.test.ts`, which
  mangled four lines that were repaired with Edit, and heredoc appends to two pwa test files. The content was checked, and the
  suites pass.
- Task 2's server decider was written before its tests, so it has no true red. Its route cases were red before the `consent`
  code, and its mutant set kills every mutant.
- `pwa/test/restore-banner.test.tsx` and the control census were edited outside the plan's file list. The first was claimed
  (9569), the second went by packet.
