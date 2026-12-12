# Overlord: a renew refused before its call loops and tells nobody (wave 361, run 5771)

Ticket: `overlord-renew-refusal-loops`. Coordinator's call 5020. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`
§3.3.11 (Table 3.3.11a) and H13. This note covers part A, the surfacing. Part B, the cause behind the live refusals, waits on
the server's log lines (the coordinator's item 1123) and is not in this pull request.

## The fault

The designated Overlord could not renew, and nothing told the operator why. Its handover asks came in bursts (three asks about
13 minutes apart, then hours of quiet). Every note was accepted on the same generation row, and no ccd hibernate or route act
followed, so each try stopped on the server before ccd.

The cause of the loop was in `renewalActs.ts#renew`. For the role `overlord` it first runs `deps.beforeRenew`, which writes the
renewal's account set and model class through ccd. When that step refused, the act logged the refusal, counted the try failed
and returned. Nothing was claimed, answered or fed to the machine, so:

1. The generation stayed in `clearing` until its deadline. `renewOwed` re-planned the unclaimed try on every pass, and every pass
   asked `beforeRenew` again.
2. At the deadline the try went back to `active` with a hold-off (proven, no host end measured), came due again after the
   hold-off, and asked for another handover: the burst.
3. A degraded renewal raised its operator item only for a coordinator (`raise-item` skipped every other role), so even a
   degrade would have been silent for the Overlord.

## What changed, arm by arm

- **A1. The refusal is fed, keyed to its try** (D-9561). `renew` now feeds `refusedBeforeCallEvent(refusal)` through the same
  feed a held call's answer takes (`feedEvent`, which `feedAnswer` now calls), keyed to the try that was refused. Nothing is
  claimed and no renew call is made.
- **A2. The machine splits the refusal** (D-9561). A new event, `refused-before-call { lasting, why }`, read in `clearing`:
  - lasting: the generation degrades once, and unproven (`degrade({ ...g, proven: false })`). Unproven because the machine
    never makes a proven degraded view (review 1920, R4), and a proven one would go back to `active` on its next failure and
    ask for a handover again. A degraded generation ignores every soft due, so it never asks on its own; only a hard due (the
    operator's Renew now, which drains without a handover ask) or a late proof moves it.
  - passing: the ccd refusal's edge before the first half (`host-failed { afterEnd: false }`): back to `active` with the
    hold-off when proven, `degraded` when not, and a retry within the deadline once the host is known to have ended. The two
    events share one function, `hostFailed`, so the edges cannot drift apart.
- **A3. Each step says whether its refusal lasts** (D-9563). `beforeRenew` answers `{ ok: false, step, detail, lasting }`
  (`BeforeRenewAnswer`, `renewalPreCall.ts`), and the step words are one table, `BEFORE_RENEW_STEP_WORDS`:
  - `facts`: the account facts could not be read. Passing. The port used to let this read throw out of the act; it now
    catches it and answers a refusal (D-9563).
  - `designation`: `renewalSetOf` refused. Only an unmeasured designation read passes. No Overlord bound, another session
    bound, a set that cannot be spelled and an empty ordered account list last: each changes only through the operator's data
    (the binding, the account set, a lane disabled or not home-able, a provider or pool change).
  - `set-write` and `class-write`: the route write refused. It lasts, unless its call was lost (`writeRefusalLasts`). The body
    marks a lost call (`lost: true`) when ccd did not run or the call was cut short (`overlordBody.ts`'s route write); ccd's own
    refusal and a missing ccd capability last until the operator or a ccd update changes them.
  - The act's log line now names the step and whether it lasts: `try N not made: <step> refused before it[, lasting] (<detail>)`.
- **A4. The Overlord's degraded renewal reaches the operator** (D-9562). The owner of the degraded-renewal item is extended,
  not doubled: `RENEWAL_ITEM_HOME` (`renewalFeed.ts`) gives each role its item home, and `itemProgrammeOf` (`renewalActs.ts`) is
  the one reader the raise, the late-proof settle and the lane's standing check (`generationsLane.ts#itemStandingOf`) all use.
  - coordinator: its claimed programme, the `renewal` label and its how lines, as before.
  - overlord: the Overlord's items programme (`OVERLORD_ITEM_PROGRAMME`) with **no** `renewal` label, so the item is not
    `isDegradedRenewalItem` and its tick is a plain tick (the coordinator's binding move, D-9495, never fires for it). Its how
    lines send the operator to the binding or to Settings › The Overlord, then to Renew now.
  - every other role: no home, so no item (logged once, counted skipped).
  - The item's title carries the refusal's own words, built by `beforeRenewWords`:
    `the renewal was refused before its call: <step words> (<detail>)`, through `degradeWhy`.

No second mechanism was added, so there is no "legitimately different" note. The readiness lane's item kinds were weighed and
set aside: a new kind needs a CHECK-constraint table rebuild, and the renewal item owner already had the raise, the standing
re-raise and the late-proof settle.

## Pins

| Arm | Where it is pinned |
|---|---|
| A1 feed | `continuity-renewal-acts.test.ts`: a passing refusal goes back to active with its hold-off and owes no renew; a lasting one degrades and raises |
| A2 machine | `sim/renewalDeciderSets.ts` (the exhaustive oracle, 1152 × 21 cases, three new rules; mutants G23 to G26); `overlord-renew-refusal.test.ts` (the walk to clearing, no soft due moves the degraded view, Renew now asks no handover) |
| A3 steps | `overlord-lane-port.test.ts` (each step and its `lasting`, the lost write, the class write, the facts refusal); `overlord-restart-deadline.test.ts` (`renewalSetOf`'s `lasting` per refusal); `overlord-renew-refusal.test.ts` (the body's `lost` mark, the words) |
| A4 item | `continuity-renewal-acts.test.ts` (the item on the Overlord's programme, no label, not a renewal item; nothing more on later passes; the standing re-raise; the late-proof settle; another role skipped); `overlord-renew-refusal.test.ts` (`RENEWAL_ITEM_HOME` per role); `sim/renewalActSets.ts` (`actsOfStep` raises with the words) |

Two guards the first fast run caught, both fixed in the second push. `mail-routes.test.ts`'s code census now admits the step
words `set-write` and `class-write` through `isBeforeRenewStep`, derived from `BEFORE_RENEW_STEP_WORDS`. The generations lane
reads the item's programme through `renewalFeed.ts#renewalItemProgramme` and no longer imports the acts, so
`continuity-generations-lane.test.ts`'s rule that the lane imports nothing that sends holds unchanged.

## The mutation table

The machine's four are in its mutation set (`mutation-floors.test.ts`, `generationMachine.ts#generationStep`), all killed. The
rest were run by hand (each applied, the named tests run, the edit reverted, the tree checked clean):

| Id | Mutant | Result | A test that goes red |
|---|---|---|---|
| G23 | the machine's `refused-before-call` edge deleted | killed | the exhaustive oracle |
| G24 | a lasting refusal read as passing | killed | the exhaustive oracle |
| G25 | a passing refusal degrades | killed | the exhaustive oracle |
| G26 | a lasting refusal degrades proven | killed | the exhaustive oracle (and R4's property) |
| M1 | `renew` does not feed the refusal | killed | a passing refusal … is fed keyed to its try |
| M2 | the event always reads passing | killed | a lasting refusal degrades once and unproven |
| M3 | no binding reads passing | killed | no live binding … answers why, lasting |
| M4 | an unmeasured read lasts | killed | an unreadable row answers why, passing |
| M5 | a set write always lasts | killed | a failed writeSet answers its refusal at the set-write step |
| M6 | a failed account read throws again | killed | an account read that fails answers a passing refusal at the facts step |
| M7 | the body never marks a lost call | killed | a call that did not run, or was cut short, is marked lost |
| M8 | `degradeWhy` drops the refusal's words | killed | a lasting refusal … raises one item on the Overlord's items programme |
| M9 | the Overlord's item carries the `renewal` label | killed | the Overlord's goes on its items programme without the renewal label |
| M10 | the Overlord's item has no programme | killed | the same |
| M11 | the standing check reads only a coordinator's programme | killed | the lane's standing check reads the Overlord's items programme |
| M12 | the settle skips every role but a coordinator | killed | a late proof settles the Overlord's item |
| M13 | a lost write lasts | killed | a route write lasts unless its call was lost |

Seventeen of seventeen killed.

## Spec rows

Table 3.3.11a, the `clearing` row, gains one sentence: a renew try refused before its call is an answer to that try; a lasting
refusal degrades the generation, unproven; a passing one is a failure before the first half, as a ccd refusal is. H13's text
does not change. The coordinator folds the spec edit.

## Known limits

- If the item's raise is lost (a crash between the degrade and the raise), the lane's standing check raises it again on a later
  pass, but with the generic words ("its renewal did not complete"): the refusal's words live only in the degrade's event.
- `lasting` is a classification of today's refusals. A designation read that keeps answering unmeasured passes on every try, so
  that case still retries after each hold-off (with a log line each time) rather than degrading.
- The split is read only in `clearing`, where `renew` runs. A renewal that began from `degraded` (Renew now) is unproven, so a
  refusal of either kind returns it to `degraded`, and the item is raised for that new stay through the same standing check.

## D-numbers

D-9561 (the refusal is fed and split by the machine), D-9562 (the Overlord's item home) and D-9563 (each step's `lasting`, the
facts read as a refusal, the body's lost mark, the log line). None other was used.
