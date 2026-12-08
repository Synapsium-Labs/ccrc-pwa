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
| live, headroom measured | `Generation 70 · 62% to renewal`, from the larger fraction; the title names the row |
| live, headroom none or unmeasured, or the due unmeasured | `Generation 70`, with no gauge |
| none | nothing |
| unmeasured | `—`; the title gives the reason |
| the key absent (an older server) | nothing |

Only one of phase, due and gauge is shown, in that order of priority. A session with a generation but no Renew now row (Renew
now is drawn for coordinators only) gets a read-only line in the row's place, after Move. That line is never a button. The
gauge makes no countdown promise: it names only the context row and the compaction row.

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
    - `measured` (a fraction and the row it came from: `context` or `compactions`);
    - `none` (the role takes neither row);
    - `unmeasured` (with its reason; never 0).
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

**Headroom** is decided in L1, beside `renewalDue`, by `renewalHeadroom`, which uses `hardCapTokens`, `measuredCount` and
`COMPACTIONS_SOFT`. `COMPACTIONS_SOFT` is the two-compactions threshold, which the row now reads instead of a literal. The
headroom applies only to the rows the role takes in `RENEWAL_ROWS`:

- `hard-cap` gives context divided by the cap;
- `two-compactions` gives compactions divided by `COMPACTIONS_SOFT`;
- the larger fraction wins.

A test reads the function's body and fails on any number in it.

The inputs are the generations lane's own. After each pass, the watcher maps every live generation to
`renewalHeadroom(renewalInputsOf(…))`, using the readings that pass gathered, and hands the map to every assembly
(`currentGenerationHeadroom`). The console never reads usage or compactions a second way. A generation the pass has not yet
judged reads `unmeasured`.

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

| Mutant | Red in |
|---|---|
| read the generations once per session | `session-generation-wire`: the counted read |
| fold unmeasured into none (server) | `session-generation-wire`: the failed read carries unmeasured |
| fold unmeasured into none (reader) | `session-generation-row`: unmeasured is never folded into none |
| show the term always | `session-generation-row`: the words; the panel's Renew row |
| compute the fraction against a literal cap | `renewal-headroom`: just under and at the cap; the larger fraction; no threshold restated |
| fold an unmeasured context into 0 | `renewal-headroom`: never 0; no threshold restated |
| give a role without the row a gauge | `renewal-headroom`: a role that takes neither row |
| stop building the watcher's map | `session-generation-watcher` |

## Follow-ups

- `generationsLane.ts` keeps its own usage and compaction readers. A later change could have them share
  `renewalInputsOf`'s helpers, and nothing here duplicates them.
- The watcher reads `liveGenerations()` a second time after each pass, because the pass does not return its rows. A pass
  that returned them would make the second read unnecessary.
- The Overlord's soft ceiling (`fittedCeilingTokens`) is a context row too, but its threshold is fitted, not fixed. The
  gauge leaves it out until a fitted reading can be shown honestly.
