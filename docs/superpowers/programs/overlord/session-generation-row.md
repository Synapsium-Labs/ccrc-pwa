# Wave 355, the session's generation in its side panel

Base: main `25877693ad`. No deviation number was allocated for this wave. What the ledger should learn is below.

The operator asked for this: "add Generation to the side panel for the session where generation is a property - we can add
it next to the renew button perhaps". The scope was later widened to show how close the session is to its renewal.

## What a session shows

The overview card's Overview section draws the generation in the muted state-word style of the Browser tools switch:

| The row says | The panel shows |
|---|---|
| live, term 1 | `Generation 70`, after Renew now's label |
| live, term above 1 | `Term 2 · generation 4` |
| live, renewing (`draining`, `checkpointed`, `clearing`, `carded`, `probing`) | `Generation 70 · renewing` |
| live, degraded | `Generation 70 · renewal stopped` |
| live, due | `Generation 70 · renewal due`; the title gives the trigger's own words (`RENEWAL_TRIGGER_MAP`) |
| live, headroom measured | `Generation 70 · 62% to renewal`, from the largest fraction; the title names the row in its trigger's own words: `62% to renewal (context at the hard cap).` |
| live, headroom none or unmeasured, or the due unmeasured | `Generation 70`, with no gauge |
| none | nothing |
| unmeasured | `—`; the title gives the reason |
| the key absent (an older server) | nothing |

Only one of phase, due and gauge is shown, in that order of priority. A session with a generation but no Renew now row (Renew
now is drawn for coordinators only) gets a read-only line in the row's place, after Move. That line is never a button. The
gauge makes no countdown promise: it counts every row that is a threshold on a measured number, and an event can still renew
the session sooner. The percent is the whole percent the fraction reaches, guarded against float error (0.58 reads 58%), and
never above 100.

For a screen reader the generation word is hidden (`aria-hidden`), so Renew now keeps "Renew now" as its accessible name. The
button is described (`aria-describedby`) by a visually hidden line (`sr-only`) with the words and the title's reason, so touch
and keyboard users get what the hover title gives. The read-only line carries the same hidden description.

## The field's contract

`FleetSession.generation?: SessionGeneration` (`shared/sessionGeneration.ts`, import-free, L0) is additive, so
`FLEET_PROTO` is not bumped.

- `{kind:'live', term, n, phase?, due?, headroom?}`
  - `phase` is present only when the `state` column is not plainly live: `renewing` or `degraded`. It is read from
    `state`, never from `shadowState`, the same column the mail gate reads, so a shadow walk renews nothing on screen.
  - `due` is the row's stored `dueWhy` and `dueClass`, from the row already read:
    - both set: `due`;
    - both null: `none`;
    - only one set: `unmeasured`.
  - `headroom` is the generations lane's own judgement (below):
    - `measured` (a fraction and the row it came from, a forecastable `RenewalTrigger`: `hard-cap`, `resumed-long`,
      `soft-ceiling`, `turns` or `two-compactions`);
    - `none` (the role takes no forecastable row);
    - `unmeasured` (with its reason; never 0).
  - `term` may be 0: a first designation's row is term 0 until it goes live, and a generation minted meanwhile carries it.
    `n` is at least 1. The words show the term only above 1.
  - `due.cls` is `GenerationDueClass`, spelled in the import-free file; a test ties it to `TriggerClass` both ways.
- `{kind:'none'}`: no live generation for this session's identity.
- `{kind:'unmeasured', what}`: the generations read or the designation read failed. Every row carries it, and the rest of
  the frame is unchanged.
- The key is absent when the server has no coordination store, or when an older server sent the frame.

There is one reader on each side. `sessionGenerationOf` (L0) answers the PWA's view, which adds `unknown` for an absent key
or a value it cannot read. `sessionGenerationKey` is the revive's reader: a persisted row keeps a readable value, and drops
an unreadable due or headroom without dropping the generation.

`assembleFleet` reads the live generations and the designation once per assembly (`readGenerations`, `server/src/fleet.ts`),
never once per session, and a test counts the reads. Each session is looked up by `identityOf`, so the Overlord's designated
body reads the generation the lane minted under `overlord`.

**Headroom** is decided in L1, beside `renewalDue`, by `renewalHeadroom` and its per-row `rowForecast`, which read the
constants and helpers each row's predicate reads (`capOf`, `measuredCount` and the Table 3.3.11b figures). `COMPACTIONS_SOFT`
is the two-compactions threshold, which the row now reads instead of a literal. Fix round 1 (review 5490 F1) widened the
gauge from two rows to every forecastable row the role takes in `RENEWAL_ROWS`:

| Row | Fraction (1 is the row's own threshold) | Roles |
|---|---|---|
| `hard-cap` | context ÷ the hard cap; fires at 1 | coordinator, overlord |
| `resumed-long` | context ÷ (`RESUMED_LONG_FRACTION` × the cap); only when the start report says resumed, dropped when it is measured not resumed; fires just past 1 | coordinator, overlord |
| `soft-ceiling` | context ÷ (`SOFT_CEILING_FRACTION` × the fitted ceiling); a fitted ceiling that is not a positive size is unmeasured; fires just past 1 | overlord |
| `turns` | turns ÷ `TURNS_SOFT`; fires just past 1 | overlord |
| `two-compactions` | compactions ÷ `COMPACTIONS_SOFT`; fires at 1 | coordinator, overlord |

The largest fraction wins, and a tie goes to the row `RENEWAL_ROWS[role]` names first. `row` is the trigger itself, so the
title uses the trigger's words (`renewalTriggerWords`) and the old second naming (`context`, `compactions`) is gone. Rows that
combine an event with a floor (`idle`, `wave-boundary`) and pure events are not forecast. A reading that a forecastable row
of the role needs and that is not measured makes the whole gauge `unmeasured`, never 0: the start report for `resumed-long`,
and for the overlord the fitted ceiling and the turns, which stay unmeasured until W1's readings answer them.

The forecastable rows are one list, `GENERATION_HEADROOM_ROWS`, spelled once in the import-free
`shared/sessionGeneration.ts`, because the wire's reader checks `row` against it and that file may import nothing. L1
(`renewalDue.ts`) names that same list `FORECAST_ROWS`, typed `RenewalTrigger[]`, so a name that is not a trigger is a compile
error. A test ties it in both directions: every trigger a role takes is forecastable or an event (the test's own list), and
none is both. It replaces the old pin that named only the two rows. A second test reads `renewalHeadroom`, `rowForecast` and
the three shares they read (`contextShare`, `ceilingShare` and `countShare`, since wave 357) and fails on any number in them
but the bare 0 of a positive-size test (`f > 0`), which restates no threshold.

The forecast is legitimately different from the verdict (`renewalDue`), and is not a second mechanism beside it: it is a
continuous number shown beside a yes or no, read from the same constants and helpers. Its two degenerate edges, where the
two answer differently, are both "unmeasured" on the gauge's side:

- **An unmeasured window above the hard cap.** With the window unmeasured, the verdict still fires `hard-cap` for a context
  past `HARD_CAP_TOKENS` (the cap is at most that bound whatever the window), while the gauge has no cap to divide by and
  reads `unmeasured` (`window: …`).
- **A fitted ceiling of 0.** The verdict's `soft-ceiling` predicate reads any context above 0 as past it, while the gauge
  reads a ceiling that is not a positive size as `unmeasured` (`fitted ceiling: not a positive size`).

The inputs are the generations lane's own (`HeadroomInputs` adds `startResumed`, `fittedCeilingTokens` and `turns`, which
`renewalInputsOf` already carries; no new read). After each pass, the watcher maps every live generation to
`renewalHeadroom(renewalInputsOf(…))`, using the readings that pass gathered, and hands the map to every assembly
(`currentGenerationHeadroom`). It builds the map as soon as `generationsPass` returns, before any act. On any throw of the lane
body, wherever it comes from, the watcher empties the map (F2), so every generation then reads "not judged", which the wire
carries as `unmeasured`: a safe answer, and never an old fraction served as measured. The console never reads usage or
compactions a second way. A generation the pass has not yet judged reads `unmeasured`.

## Measured: which sessions have a live generation

The code answers this; the live store could not be read. The generations lane mints only for the long-lived roles: the
roles `RENEWAL_ROWS` gives rows, `overlord` and `coordinator`. So in practice the panel shows a generation on a
coordinator's card, on the Renew now row, and on the Overlord's designated body's card. The body has no Renew now row, so
it gets the read-only line. Workers, reviewers and plain sessions read `none` and show nothing. The live `coord.db` could
not be read from the box this wave ran on: the copy there is an empty file, so no live census of rows is given.

## Screens it touches

- The overview card's Overview section (`pwa/src/inspector/OverviewDoorsSection.tsx`).
- The header's view gains `generation` (`pwa/src/session/sessionHeaderView.ts`).
- The words are `pwa/src/session/generationWords.ts` (L1), which also decides where the words are drawn.

The palette and the fleet list are unchanged.

## Mutation rows

Each mutant below was applied by hand, and the named test went red; the code was then restored.

**Round 0 (the first build).** The tests credited here are named as they stand after wave 357, which renamed or widened some
of them (review 5512, F2); a credit the round could not have measured is not given.

| Mutant | Red in |
|---|---|
| read the generations once per session | `session-generation-wire`: "reads the generations and the designation once per assembly, never once per session" |
| fold unmeasured into none (server, the generations arm) | `session-generation-wire`: "a failed generations read carries unmeasured on every row, and the rest of the frame is unchanged" |
| fold unmeasured into none (reader) | `session-generation-row`: "unmeasured is never folded into none, and a value this build cannot read is unknown, never a guess" |
| show the term always | `session-generation-row`: the words; the panel's "term 2 shows the term; renewing says so" |
| compute the fraction against a literal cap | `renewal-headroom`: "the context against the hard cap for its window: just under the cap, and at it, where hard-cap fires"; "the larger fraction wins and names its row" |
| fold an unmeasured context into 0 | `renewal-headroom`: "a reading a row of the role needs that is not measured is unmeasured with its reason, never 0" |
| give a role without the row a gauge | `renewal-headroom`: "a role that takes no forecastable row has no gauge, whatever its readings say" |
| stop building the watcher's map | `session-generation-watcher`: "empty before a pass; after one, every live generation has an answer, and one with no usage reading is unmeasured" |

Round 0's "no threshold restated" credit on the literal-cap and fold-to-0 rows is withdrawn: that scan read only
`renewalHeadroom` and `rowForecast` then, and the cap is divided in `contextShare`. Since wave 357 it reads the shares too
(the F5 row of `renewal-follow-ups.md`).

Fix round 1 (review 5490) added these, each measured the same way:

| Mutant | Red in |
|---|---|
| ignore `resumed-long` (always dropped) | `renewal-headroom`: the resumed coordinator at 0.49 and 0.5 of the cap |
| measure `soft-ceiling` against the hard cap | `renewal-headroom`: the soft ceiling wins over the hard cap; the tie; never 0 |
| measure `turns` against a literal 40 | `renewal-headroom`: no threshold restated |
| a tie goes to the later row (`>=`) | `renewal-headroom`: the tie |
| replace the unmeasured-designation guard by a cast (F3; a plain deletion is already a type error) | `session-generation-wire`: the designation read that answers unmeasured |
| build the watcher's map from a constant unmeasured value (F4) | `session-generation-watcher`: the measured fraction from the lane's inputs |
| keep the old map when the lane throws (F2) | `session-generation-watcher`: the lane that throws after a good pass |
| term floor back to 1 (F5) | `session-generation-wire`: the revive round trip with term 0 |
| percent without the float guard (F6) | `session-generation-row`: 0.58 reads 58% |
| no 100% clamp (F10) | `session-generation-row`: 1.02 reads 100% |
| a due title without the trigger guard (F10) | `session-generation-row`: an unknown trigger gives no title |
| the generation word not `aria-hidden` | `session-generation-row`: Renew now keeps its accessible name |

## Size offset in `shared/api.ts`

`shared/api.ts` is capped at net zero growth in code lines. The new field, its import line and its revive spread add three
code lines (and three comment lines), so this change saves three code lines in two existing revivers, `reviveReleasedFrom`
and `reviveSessionRun`, to offset them. It folds a one-use local into its destructuring, and joins two pairs of `if` tests that
each return `null` into one test each. The merges are a behaviour-free offset against the cap and nothing more; review 5490
(F8) checked that their behaviour is identical.

## Follow-ups

- `generationsLane.ts` keeps its own usage and compaction readers. A later change could have them share
  `renewalInputsOf`'s helpers, and nothing here duplicates them.
- The watcher reads `liveGenerations()` a second time after each pass, because the pass does not return its rows. A pass
  that returned them would make the second read unnecessary.
- The overlord's gauge stays unmeasured while its fitted ceiling or its turns are unmeasured (W1's readings). That is the
  monotonic rule, not a gap in the gauge: once the readings answer, the gauge shows.
