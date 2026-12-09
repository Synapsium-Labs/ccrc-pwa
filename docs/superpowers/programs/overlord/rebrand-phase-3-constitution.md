# Rebrand phase 3, PR D: the constitution's words, with a restart instead of a refusal

Programme overlord, wave 288, run 4539. Design: `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`. This picks up
phase 2's departure `constitution-carried-to-phase-3` (`rebrand-phase-2-prose.md`). No deviation number was allocated for
this wave, so departures are recorded here by slug.

## What changed

| Piece | Change |
|---|---|
| `ccd/lib/overlord-constitution.md` | Its four product words say Overlord: "their Overlord environment" (opening paragraph), "Overlord's tooling" (R5), "the operator's Overlord environment" (R10), "leave Overlord" (A6). Nothing else moved. |
| `shared/fleetRoles.ts#OVERLORD_SURFACE` | `constitutionSha256` is the new file's digest. A new column, `constitutionPredecessorSha256`, names main's digest before this change as the one predecessor, with a comment saying when to drop it. |
| `server/src/continuity/sandboxCheck.ts` | The expected surface carries the predecessor. The instructions arm holds a file whose digest is the current constitution (`the constitution`) or its one predecessor (`the constitution's predecessor`). Any other digest still fails. `isConstitutionPredecessor` is the one test of "is this the predecessor", shared with the renewal reading. |
| `server/src/continuity/renewalReadings.ts` | A new reading, `startConstitutionBehindOf`: the newest start's own report loaded the predecessor. `overlordInstallBehindOf` takes it as a fourth input, by the same Kleene's or as the roll's "behind" and the launch digest. |
| `server/src/continuity/renewalReadingsWiring.ts` | The Overlord's `installBehind` passes that reading, from the same newest-start read as the digest. |

## Why a predecessor, and why only one

The launch row carries the constitution's path, not its digest (`launchProfile.ts#launchRowOf`), so changing the words leaves the
launch digest as it was. A designated Overlord that started before the update keeps the old digest in its newest start report.
Before this change the sandbox check read that start as not engaged, the ladder's `launch-profile-unengaged` stood, and the
gate refused every non-start door at step 6 until some unrelated renewal, at worst the daily backstop, which still waits for a
break.

Now that start reads engaged, so the gate serves it, and install-behind, so the soft `new-install` renewal that already exists
(`renewalDue.ts`) restarts it on the new words at its next break (`softRenewal.ts#softRenewalMay`). There is no refusal window
and no new restart mechanism.

Exactly one predecessor is accepted. Any other digest still reads not engaged and refuses at step 6, as before. A predecessor
equal to the current digest counts as none, so a start on the current file can never read install-behind and loop renewals.

**Dropping the predecessor.** Set `constitutionPredecessorSha256` to null once no start report can carry it: once every
designated Overlord has started again on the new file since the update that shipped it. The renewal this change brings does
that at the Overlord's first break after the update.

**Dependence.** This piece adds no dependence on the coding harness: the reading, the verdict and the renewal are the product's
own, and the restart is the existing soft renewal.

## Tests

| Case | Where |
|---|---|
| A start on the current digest is engaged, the gate passes step 6, and no new-install renewal is due | `server/test/overlord-constitution-predecessor.test.ts` |
| A start on the predecessor is engaged and install-behind; the gate passes step 6; the renewal is due, soft, and starts at a break, not before | same |
| A start on a third digest is not engaged; the gate refuses `launch-profile-unmet` at step 6; it is not install-behind | same |
| With no predecessor, main's old digest is a third digest | same |
| The file says Overlord and never ccrc; the surface names the file's digest and main's old one | same |
| The predecessor's verdict, and `isConstitutionPredecessor` with none and with one equal to the current | `server/test/sim/sandboxSets.ts` (`sandbox-check.test.ts`) |
| `startConstitutionBehindOf` over every arm, and `overlordInstallBehindOf` over all 81 combinations of its four inputs | `server/test/sim/renewalHoldReadingSets.ts` (`continuity-renewal-holds.test.ts`) |
| The wiring: an equal launch digest on the predecessor reads install-behind; on the current file it does not | `server/test/continuity-renewal-readings-wiring.test.ts` |

The predecessor's cases write main's old digest out as a literal, never read from the constant, so a constant set to the
current digest or removed reds them.

## Mutation rows

Measured at this branch's tip. The rows marked "floors" run in memory on every run of `server/test/sim/mutation-floors.test.ts`
(each set's every mutant killed: `sandboxCheck.ts#sandboxVerdict` and `renewalReadings.ts#overlordInstallBehindOf`). The rows
marked "by hand" were made in the file, the named tests run, and the file put back.

| Mutant | Where | How run | Result |
|---|---|---|---|
| Predecessor set to the current digest | `shared/fleetRoles.ts` | by hand | killed: 2 cases in `overlord-constitution-predecessor`, 1 in the wiring test |
| Predecessor removed (null) | `shared/fleetRoles.ts` | by hand | killed: the same 3 cases |
| The wiring passes `false` for the constitution reading | `renewalReadingsWiring.ts` | by hand | killed: the wiring's predecessor case |
| P1 the predecessor not held | `sandboxCheck.ts` | floors | killed |
| P2 any digest is the predecessor | `sandboxCheck.ts#isConstitutionPredecessor` | floors | killed |
| P3 a predecessor equal to the current counts | `sandboxCheck.ts#isConstitutionPredecessor` | floors | killed |
| C1 the constitution reading ignored | `renewalReadings.ts#overlordInstallBehindOf` | floors | killed |
| C2 an unmeasured constitution read as no | `renewalReadings.ts#overlordInstallBehindOf` | floors | killed |
| C3 any loaded file read as the predecessor | `renewalReadings.ts#startConstitutionBehindOf` | floors | killed |
| C4 unread instruction files read as no | `renewalReadings.ts#startConstitutionBehindOf` | floors | killed |

The existing mutants of `overlordInstallBehindOf` (I1 to I5, D1, D2, B1) still apply to its unchanged lines and are still
killed.

## Departures

- **`constitution-one-predecessor`.** The surface grows one column, `constitutionPredecessorSha256`, rather than a constant
  beside the row: the sandbox check already reads the digest from the surface (`expectedSurfaceOf`), so the predecessor travels
  the same way, and the launch row does not include it, so the launch digest does not move.
- **`wiring-fixture-carries-loaded`.** The wiring test's fake start report carried only a profile digest. It now carries one
  instruction file too, because the new reading reads it. A real report always has both.
