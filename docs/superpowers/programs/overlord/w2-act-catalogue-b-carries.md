# Overlord W2, the act catalogue, PR B's carries (run 4248, wave 266)

The task note of the carries from the last review of PR B (#3660, review 4231): the may-act decider `overlordMayAct`, its grant
test `grantCovers`, its census and its oracle. PR B's note is `w2-act-catalogue-b.md` beside this one; it is not edited here,
and the sentences of it that this piece makes untrue are listed under "Corrections" below (the programme's ledger PR folds them). No
deviation number was issued for this wave; every departure is named by slug.

## In short

The rule this piece finishes: **a value outside its type at any fact the decider reads never reaches an allow**, and that is held
by a case and a mutant for every read, not by an argument about who produces the value. The decider now holds each fact to its
type before it compares, iterates, indexes or coerces it, and an object-valued fact that is not an object answers `unmeasured`
instead of throwing. Nothing changes for a well-typed input: the oracle, changed apart, and every existing case are green over
the exhaustive sweep, the 2,000 drawn cases and both monotonicity properties.

The design rule of the programme: this piece adds no dependence on the coding harness. It is the product's own L1 decider, its
census and its tests.

No door, route, migration, count line, shared word or `shared/api.ts` line moved. `shared/overlord-identity.ts` is untouched:
the F-D fix lives in the decider alone.

## What changed, by the review's letters

| Letter | What the review found | What this piece does |
|---|---|---|
| F-A | The cast case covered one of a stated entry's five booleans; four truthy reads survived | The cast loops over all five; D79 to D82 restore each truthy read beside D69, each killed |
| F-C | `suspendedNow` and `conditions` were read in the negative form: a string covered, a null or an object threw | Both are read positively: `suspendedNow` an array of numbers, `conditions` an array of objects, anything else unread (`unmeasured`, never a cover). Null and objects now answer, they no longer throw (cases with a string, an empty string, a number, null, an object and a list of the wrong element type; G24 to G27) |
| F-D | A caller that only coerces to `attributed` passed the strength step and skipped staging | A strength is read by membership in the strengths' list, never by an object index: the caller and a grant's least strength that are not words of the list refuse `identity-too-weak` at step 4, so staging only reads a real word (D83, D84). In the decider alone; the shared file is untouched |
| M-2 | `now < expiresAt` coerced a numeric string; the model class covered when both sides were `undefined` | The expiry and the clock are compared only as numbers (G34, G35), the model class only when both sides are strings (G38, G39), and a daily limit only as a number (G36) |
| F-B | The re-export census missed an object literal holding the binding, and other forms | The census flags a decider binding named anywhere in an exported declaration's value positions unless it is the callee of a call inside a function body. Fourteen new forms are planted in the controls, and the negative control's body now calls the decider. The shared scanner's parser is unchanged: the rule reads the syntax tree in its own file |
| M-4 | "Every interpolation is a `said`" was held by convention | A census rule: no template with an interpolation in the decider's file but a `said` one. A plain template planted in a copy of the decider's text reds, and so do another tag and a template nested in a `said` value |
| M-10 | The two lists built by subtraction had no pin | `ISOLATED_WORDS` and `PASSING_CELLS` are exported and pinned as exact lists |
| M-5 | A null at an object-valued fact threw | The first option: the decider answers `unmeasured` (step `effect-ceiling`, `covers`, `isolation` or `evidence`, by where the fact is read), with cases. The facts bag itself is not a fact: the wrapper builds it field by field |
| Words | The wrapper header's "covers every form" and "any act under an armed cell"; `shown`'s comment on a Symbol; D16's id | The header says what the census sees and what it does not, and that the armed rows reach the arming step only with an effect; `shown`'s comment says `String` renders a Symbol, it does not replace it; D16 is named for what it does (a moved command reads as unread, not as no) |

Added by the coordinator's call 2084, for act rows part three (run 4249): one exported pure read,
`mayActAllowState(v: unknown): MayActAllowState`, answering exactly one of `fresh` (minted here and not spent), `spent` (minted
here and spent) or `forged` (anything else: a frozen clone, a spread or parsed copy, a literal, a value that is not an object).
It changes neither registry; its words are a closed map in the decider's file (`MAY_ACT_ALLOW_STATES`), and `isMayActAllow` is
derived from it (`fresh`), so there is one definition; `spendMayActAllow`'s answer is unchanged. No census lists the decider's
exports: the importer census governs it per name, so an importer takes it only through its own `MAY_ACT_IMPORTERS` row (a
control holds that). Cases: one per word, spent stays spent, forged never becomes fresh, reading changes nothing; mutants D101 to
D103 (each arm), D104 and D105 (the check derived from something else), D61 and D62 rewritten on the read.

The review found three more holes in the same family while reading the decider whole: a cover fact of a kind this build does
not know, an id that is not a number, and the facts an allow binds (the target, the key and the generation) were not held to
their types. All three are held now (below).

## Every read the decider makes, with what holds it

Anchors are in `server/src/coord/overlordMayAct.ts`; the Anchor column gives the name after `#@`, and a citation is the whole
form, for example `server/src/coord/overlordMayAct.ts#@may-act-read-act-kind`. "Positive" means
the fact is held to its type and only its passing values go on; "closed" names the file on main that produces the value. The
cases are in `server/test/sim/mayActSets.ts`, run by `server/test/overlord-may-act.test.ts` and by the mutation floors.

| Fact | Anchor (name after `#@`) | Read | Case | Mutants |
|---|---|---|---|---|
| The act kind | `may-act-read-act-kind` | Closed: the default lookup is `actRow` in `shared/overlord.ts` (a string that is an own key of the catalogue); another lookup is the test seam W2's wrapper never passes | The step 1 cases | D3, D4; W11 in the wrapper's set |
| The effect | `may-act-read-effect` | Positive: listed in the row (strict membership), then in the catalogue | The step 1 cases | D1 to D4 |
| The effect's ceiling verdict | `may-act-read-effect-ceiling` | Positive: `not-asked`, or an object whose `pass` is `true`; anything else that is not an object is `unmeasured` | "an object-valued fact that is not an object is unread" (null, undefined, a number, a string) | D96, D6, D68 |
| A stated entry, its kind and five booleans | `may-act-read-stated-entry` | Positive: an object of kind `none` or `cited`, anything else unread; each boolean must be `true` | The cast case (all five), "an object-valued fact…" | D85, D86, D9, D10, D69, D79 to D82 |
| A request, its kind, origin and naming | `may-act-read-request` | Positive: an object of kind `none` or `bound`, else unread; origin `operator`; naming `true` covers, `false` no, else unread | The cast case, "an object-valued fact…" | D87, D88, D11, D12, D13 |
| A command, its two booleans and whether its targets moved | `may-act-read-command` | Positive: `null` or an object, else unread; `live` and `forThisProposal` `true`; moved `false` covers, `true` no, else unread | The cast case, "an object-valued fact…" | D89, D14, D15, D70, D71, D16, D17 |
| A cover's id (entry, request, command) | `may-act-read-cover-id` | Positive: a number, else unread; a failing fact answers no first | "an id that is not a number never covers" | D93 |
| The grants, a grant row and its id | `may-act-read-grants` | Positive: an array, else unread; a row an object with a number id, else dropped and unread; sorted by number | "an object-valued fact…" (null, a string, an object, a number; a null row, a string row, a text id; an allow beside an unread row stands) | D90, D91, D92 |
| The caller's strength and a grant's least strength | `may-act-read-strengths` | Positive: a word of the strengths' list, by membership; anything else refuses `identity-too-weak` | "a strength that only coerces to a strength word is not one" | D83, D84, D20, D21 |
| The rows' least strengths | `may-act-read-row-strengths` | Closed: the catalogue in `shared/overlord.ts`, through `actRow` | The identity cases | D19 |
| The isolation read | `may-act-read-isolation` | Positive: an object, `measured` with `separate-user` or `separate-host` goes on, `shared-user` refuses, else unread | The cast case, "an object-valued fact…" | D94, D22 to D25, D72, D73 |
| The cell | `may-act-read-cell` | Positive: one of the four passing cells, else unread | The cast case; the exact-list pin | D74, D26 |
| The arming | `may-act-read-arming` | Positive: `true` live, `false` shadow, else unread | The cast case | D27, D28, D75 |
| The answer facts and their kind | `may-act-read-answer` | Positive: an object of kind `answer`; `not-an-answer` as the row says; else unread | The cast case, "an object-valued fact…" | D95, D76, D33, D34 |
| The evidence verdict | `may-act-read-evidence` | Positive: only `enough` goes on | The evidence cases | D35, D36 |
| Ask or act | `may-act-read-ask-or-act` | Positive: only `act` goes on | The ask-or-act cases | D37, D38 |
| The blind check | `may-act-read-blind-check` | Positive: only `clear-yes` and `not-armed` go on, else defer | The blind check cases | D40, D41, D65 |
| The facts an allow binds: the target, the key, the generation | `server/src/coord/overlordMayAct.ts#boundUnread` and `#programmeOf` | Positive: a target whose programme is `null` or has number ids, a string key, a number generation; else `unmeasured` at the step and path that would have allowed | "the facts an allow binds are held to their types" | D97 to D100, D51 to D55 |
| The grant facts | `grant-read-facts` | Positive: an object, else unread | "grant facts, a scope or a target programme…" (undefined, a number, a string, a boolean) | G28, G3 |
| A grant's state | `grant-read-state` | Positive: only `live` | The state cases | G1 |
| The suspended grants | `grant-read-suspended` | Positive: an array of numbers, else unread | "a fact list that is not a list of its type cannot say" | G24, G25, G2 |
| A grant's effect | `grant-read-effect` | Positive: strict equality with a catalogue kind | The kind cases | G4 |
| The target's programme and a grant's scope | `grant-read-scope` | Positive: `null` is no; an object with number ids, else unread; then equality | "grant facts, a scope or a target programme…" | G29 to G32, G5 to G7 |
| A grant's expiry and the clock | `grant-read-expiry` | Positive: two numbers, else unread | "an expiry, a clock, a limit or a model class…" | G34, G35, G8 |
| A grant's conditions and each condition | `grant-read-conditions` | Positive: an array of objects, else unread | "a fact list that is not a list of its type cannot say" | G26, G27 |
| Who started the programme | `grant-read-started-by` | Positive: read only from an object target; `operator` covers, `unmeasured` unread, else no | The condition cases, a null target | G33, G9, G10 |
| A daily limit and the uses today | `grant-read-uses` | Positive: the limit a number; the uses read only from an object, and only a number counts | "an expiry, a clock, a limit…" | G36, G37, G11 to G13, G22 |
| The model class, both sides | `grant-read-model-class` | Positive: both strings, the generation's not `unmeasured`, else unread; then equality | "an expiry, a clock, a limit or a model class…" | G38, G39, G14, G15 |
| The coordinator's recommendation | `grant-read-recommendation` | Positive: `true` covers, `false` no, else unread | The recommendation cases | G16, G17, G23 |
| A condition of an unknown kind | `grant-read-unknown-kind` | Positive: never a cover | The unknown kind cases | G20, G21 |

Not a fact the decider reads: `isMayActKebab`, the census's admission guard for the decider's own words, takes a string from the
coordination directory's census and is no input of an answer.

## Departures, by slug

- **`object-valued-facts-answer-unread`**: the brief offered two options for a null at an object-valued fact. The decider
  answers `unmeasured`, naming the fact, at the step that reads it: the effect's ceiling at `effect-ceiling` (kind `refused`, not
  `ceiling`, because there is no verdict to carry), the cover facts at `covers`, the isolation read at `isolation`, the answer
  facts at `evidence`. The facts bag itself is the argument, not a fact; it is built field by field by the wrapper.
- **`an-unknown-cover-kind-is-unread`**: PR B's note said a stated entry or request of another kind "adds no cover, so fewer
  paths". It is now an unread cover: it adds no path, and when every path refuses the answer is `unmeasured`, as for any unread
  cover, never `operator-only`. Only a value outside the type is affected.
- **`no-beats-an-unread-id`**: a cover whose id is not a number is unread only when it would otherwise cover; a failing fact
  (an entry that does not hold, a request not the operator's) answers no first, matching the grant test's "any no beats any
  unread".
- **`the-bound-facts-are-held-at-the-mint`**: the facts an allow binds are checked once the best path is chosen, and a bad one
  answers `unmeasured` at that path's own step and path. Checking them before step 1 would change the answer of every refused act
  with a bad key; at the mint only an answer that would have allowed changes.
- **`a-strength-outside-the-list-is-too-weak`**: a caller or least strength outside the list keeps the word an unknown string
  had before, `identity-too-weak`, rather than `unmeasured`, so no existing answer moves; what changes is that a value that only
  coerces to a word no longer passes.
- **`the-census-reads-value-positions`** (F-B): the brief's rule is "a decider binding named anywhere in an exported initializer,
  unless it is the callee of a call inside a function body". The census applies it to every exported declaration (constants,
  functions, classes, a default export) and to top-level variable aliases and holders exported later. A function, a class or a namespace that holds the binding and is
  exported later, not on its own statement, is not seen (Known limits 1). A call made at load time, outside a
  function body, is flagged too, as the rule says. Type positions are not value positions.
- **`the-null-cases-call-the-module-directly`**: the suite's two helpers read a missing target, clock or grant facts as their
  defaults (`??`), which turned the first null cases into the default; those cases call `overlordMayAct` and `grantCovers`
  directly.
- **`the-oracle-is-written-apart`** (continued): the oracle's seven new rules (the strengths, the ceiling verdict, the cover
  facts and ids, the grant test's positive reads, the isolation read, the answer facts, the bound facts) were written by a
  subagent from the rule text, without opening the decider. The oracle runs on typed facts only, so it changes no answer there;
  the cast cases hold the values outside the types.

## Not here

- **Bounding or stripping a read's text** (review 4231 M-3): an answer's `evidence.read` renders a cast value as it is, with no
  bound and no stripping. Its first consumer, a door or a screen that shows a read, bounds and strips it at its own edge.
- **Grant id uniqueness** (review 4231 I3): two grant rows with one id are found by array order. The first piece that passes
  grants (W3's gatherer) makes ids unique or carries the grant on its cover path.

## Corrections for the w2-act-catalogue-b note

Each quotes the old sentence exactly, then gives the new one.

1. Old: "A non-array `suspendedNow` makes the decider throw, which fails closed (no allow), not open."
   New: "A `suspendedNow` that is not an array of numbers, and `conditions` that are not an array of objects, are unread: the
   grant does not cover and the decider answers, never throws (review 4231 F-C)."
2. Old: "an unknown strength has no rank, so `strengthAtLeast` answers false and the step refuses `identity-too-weak`."
   New: "a strength is read by membership in the strengths' list before any rank is read: an unknown word, or a value that only
   coerces to a word, refuses `identity-too-weak`, so staging only ever reads a real word (review 4231 F-D)."
3. Old: "the cast-value cases are what hold a value outside the types."
   New: "the cast-value cases are what hold a value outside the types. Since the carries (review 4231) a case and a mutant hold every
   read the decider makes, listed one by one in `w2-act-catalogue-b-carries.md`: a cast case where the type is open, an ordinary
   case where the read is a strict equality (the act kind, the evidence verdict, ask or act, a grant's state and effect). At
   PR B's merge the cast cases covered one of a stated entry's five booleans."
4. Old: "each compares with its one passing value (`operator`, `live`, equal ids, `now < expiresAt`, an equal class), so anything
   else is no or unread."
   New: "each is held to its type first: who started it is read only from an object target, the scope and the programme as
   numbers, the expiry and the clock as numbers, the model class as two strings; then it compares with its one passing value
   (review 4231 M-2)."
5. Old: "a kind other than `cited` or `bound`, or no command, adds no cover, so fewer paths, never an allow."
   New: "no command, or an entry or request of kind `none`, adds no cover; a cover fact that is not an object, or of a kind this
   build does not know, is an unread cover, and a grant list that is not an array, or a row that is not an object with a number
   id, is one too (review 4231)."

## Mutation, before and after

Measured with the in-tree runner (`server/test/sim/mutation-floors.test.ts`, the may-act keys), before on `main` at
`90249eede7` and after at this branch's tip. Every mutant killed; no floor lowered; the new rows join the existing sets.

| Set | Before (main) | After |
|---|---|---|
| `server/src/coord/overlordMayAct.ts#overlordMayAct` | 77 of 77 | 104 of 104 (D79 to D105 new; D13, D24, D54, D55, D61 and D62 rewritten on the new text; D16 renamed) |
| `server/src/coord/overlordMayAct.ts#grantCovers` | 23 of 23 | 39 of 39 (G24 to G39 new; G5, G6, G7, G9, G10, G13 and G15 rewritten on the new text) |
| `server/src/coord/overlordMayActW2.ts#mayActW2` | 11 of 11 | 11 of 11 (unchanged: the header's words only) |

Measured equivalent and left out: a guard that the target is an object before its programme is read (`programmeOf` reads a
non-object target as an unread programme already, so the guard was removed instead); and the allow read's test that a value is
an object, which the type checker needs before the registry is asked, while the registry itself answers no for a primitive.

## Known limits

1. The census's re-export rule reads one file's syntax. It does not see a type exported through `typeof`, a destructured alias,
   or a variable assigned the binding after its declaration, nor a function or class declaration exported later (`function g()
   { return overlordMayAct } export { g }`, `export default g`, `export { g as default }`), a class holding it as a static
   field, or one inside an `export namespace`. The class arm and the getter forms have no planted control of their own (review
   4258 F2). The importer census and the empty `W2_IMPORTERS` still keep every
   other file from importing the decider, so these forms could only be written inside the wrapper itself.
2. The whole tests project's type check (`test/tsconfig.tests.json`) was killed by the test slice's memory cap on this box, as at
   review 4231; the changed test files and their sources were type-checked together instead, clean. CI's `typecheck-tests` is
   the arbiter.

## Corrected on the programme's ledger PR after review 4258 (2026-11-29)

The carries' first review (round 1, at 4f39fa1d7c, 4258) found these wording points, corrected here:

- The anchor table now says its column holds the name after `#@`, with one full citation, instead of bare names under a
  `path#@name` rule (F6).
- The rule `the-census-reads-value-positions` no longer says "holders exported later" without a limit: it names the variable
  alias and holder only, and Known limits 1 lists the function, class and namespace forms the census does not see (F1, F2).
- Correction 3 no longer says the cases "cover every read" loosely: a cast case where the type is open, an ordinary case where
  the read is a strict equality (F3).
- Not folded: D16's id text "review 4231 M-6" is in the test sets (code), and the note has no M-6 letter. The review's R1
  (a duplicate grant id can flip an allow) and R2 (a NaN grant id throws) are left to the coordinator's ruling: the "Not here"
  sentence on grant ids is unchanged.
