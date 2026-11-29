# Overlord W2, label queue: the console piece (task note)

The console half of the label queue (plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md`, Task 6, with its
section 5 and Review Focus), over the two doors the server half shipped in #3641. Run 4239, wave 267. No deviation number was
allocated: departures are recorded by slug below.

**Design rule.** This piece is console code over the server's own two doors (`GET /api/labels`, `POST /api/labels/:id`). It
adds no dependence on the coding harness.

## Step 0: measured on main `1ca7c235e1`

Main against the plan's Task 6 and the server note's section "What the console piece reads":

- **The read answers more than the plan's Table 4.** `LabelCardsAnswer` (`shared/labelQueue.ts`) also carries `heldBack` (the
  shown cards past the ten drawn), `skipped` (`absent`, `unmeasured`, `noReader`) and each card's `week`. The console reads them
  from there, not from Table 4.
- **The doors send one word more than the plan lists.** Both doors answer `unavailable` (503) when the label store is not
  wired, a route word in neither shared list (`ACCOUNT_GATE_REFUSALS`, `LABEL_DOOR_REFUSALS`). The words module adds it to both
  of its lists by name.
- **The account gate's list is wider than the doors use.** `ACCOUNT_GATE_REFUSALS` also holds `unsupported` and
  `step-up-required`, which a `{ cap: null }` gate never sends. The words module derives its lists from the shared one, so it
  says a text for both anyway, and a word the gate gains is a compile error there.
- **The door's answers already end in `not-sure`.** A yes-or-no row answers `['yes', 'no', 'not-sure']`, a choice row each
  `{ option }`, then `'none'`, then `'not-sure'`. The section draws the door's answers in its order with `not-sure` left out, then
  "Not sure", so "Not sure" is last whatever the door sends.
- **Two of the files Task 6 modifies are held.** `pwa/src/lib/api.ts` and `pwa/src/ledgers/WaitingScreen.tsx` are claimed by
  other runs; each edit there went to its holder as a diff packet first (below).
- **The architecture spec's path table** names `coord/labelCard*.ts` in C6's server column and nothing for the console. This
  piece adds `labels/**` to C6's console column, the row Task 5's file list asked for.
- **The server half's two known limits from review** (the route case counting one of each skip word; the draw rule's mutant
  set missing a middle count) are this piece's two test carries.

## What was built

- **`pwa/src/labels/labelWords.ts` (L1).** The words, the readers of both doors' answers, and what the section does after each.
  - The read is one of five values: the cards (none is the cards answer with none), `no-doors` (a 404 on the read: an older
    server), a refusal by its word, `unreadable` (an answer of another shape, with its status), and `no-answer` (no response). So
    "no cards", "no label doors here", "sign-in is off" and "could not read" are four different values.
  - The answer is `answered` (with `changed`), a refusal by its word, `unreadable` or `no-answer`.
  - `LABEL_READ_REFUSALS` is `ACCOUNT_GATE_REFUSALS` plus `unavailable`; `LABEL_ANSWER_REFUSALS` adds `LABEL_DOOR_REFUSALS`. The
    refusal sentences are a record keyed by that union, so a word either list gains is a compile error.
  - The reader rebuilds each card from its own fields alone, so anything else the wire carried goes no further.
  - `foldRead`, `goDark`, `sendOutcome`, the three marks deciders (`marksOnTap`, `marksAfterSend`, `marksAfterRead`) and
    `sectionView` decide; the section only acts. `sectionView` answers the whole drawing (the title and its count, the cards,
    whether they take buttons, each card's note, the sentences about cards that left, the held-back and unmeasured sentences), or
    nothing.
  - The section draws only over something drawn under the title: a card, the held-back sentence or the unmeasured sentence. The
    title's count is what the operator can still answer or wait for: the read's `open`, less the cards skipped as `absent` and as
    having no reader, and less the cards removed here that the read still lists (review 4254, F1; call 2100).
  - On each applied cards read the section's own marks are pruned (F3): the sign-in note goes (the read answered, so sign-in is
    on), a note stays only on a card the read draws, a sentence about a card that left goes when the read draws that card again,
    and every sentence goes when the read draws nothing. A sentence never draws the section by itself.
- **The client's two calls in `pwa/src/lib/api.ts` (L3):** `fetchLabelCards` and `sendLabelAnswer`, through the file's
  `readAnswer`, so a refusal and a 404 are read and never thrown, and only a request with no answer is `no-answer`. A 401 still
  raises the one login screen through the file's funnel.
- **`pwa/src/labels/LabelCards.tsx` (L4) and `labels.css`.** One mount on Waiting on you, after the list (and after the empty
  sentence), before the cleared trail, drawn only once the list has been heard. It is a `details` section, keyed by the collapse
  so it folds again when the operator's own items come back.
  - "The operator's own items" are what makes the list not empty: the screen's own `empty` (no group and no parked approval).
  - It reads on mount, when the page is shown again, on window focus, and after an answer that removed a card. It keeps no
    timer. Re-reading after each answer also brings in the cards held back past the ten drawn.
  - The in-flight guard is a ref, so two taps inside one batch still send once; the buttons are also held while in flight.
  - Self-grounded for the contrast audit: the section on `--bg-page`, each card on `--bg-raised`, and every ink rule names one
    of the two. The sheet joins the audited list in `pwa/test/contrast.test.ts`.
- **The architecture spec's C6 row** gains `labels/**` in its console column.
- **This piece adds no door, route, gate row, migration or count line, and does not touch `shared/api.ts` or
  `shared/labelQueue.ts`.**

## The words, as decided

| Where | Words |
|---|---|
| Title | "Help the Overlord learn (n)", n the read's `open` less the cards skipped as `absent` or no-reader, and less those removed here |
| Answers | "Yes", "No", "None of these", "Not sure"; an option is its own text |
| Held back | "and n more after these" |
| Unmeasured (quiet, not an error) | "1 card could not be read just now. It comes back on a later read." / "n cards could not be read just now. They come back on a later read." |
| `absent`, `no-reader` | nothing |
| No answer | "The answer did not reach the server. Try again." |
| Another shape | "The server's reply could not be read (HTTP n). Try again." |
| `auth-off` (the dark text) | "Sign-in is off, and label cards need it. Turn sign-in on to answer them." |
| `row-changed` (removes the card) | "This card was withdrawn: its question was switched off or changed." |
| `not-found` (removes the card) | "This card is gone: the server has no card by that number." |
| `write-failed` | "The server could not save the answer. Try again." |
| `bad-request` | "The server did not take that answer for this card. Reload to get the card again." |
| `unavailable` | "Label cards are not set up on this server, so the answer was not taken." |
| `insecure-origin`, `unauthenticated`, `unsupported`, `step-up-required` | one sentence each, in `LABEL_REFUSAL_TEXT` |

## Departures, by slug

- **`label-console-auth-off-read-draws-nothing`** (the coordinator's ruling, call 2068, on this run's ask). Plan Task 6's test
  line reads "auth-off shows the dark text and no buttons" for the section. As built: a read refused `auth-off` draws nothing at
  all, not even the title, like an older server and a box with no cards. The ruling's reason: a dark console asks nothing; the
  cards wait on the server and are shown when sign-in returns. Only an answer refused `auth-off` (a card was on screen when
  sign-in went off) keeps the cards, removes every button and shows the dark text on the answered card; the next read then draws
  nothing, and a later read of cards clears that text. The client still keeps `auth-off` as its own value.
- **`label-console-title-counts-what-can-be-answered`** (the coordinator's ruling, call 2100, on review 4254's F1). The brief
  says the title's count is the read's open count. As built it is the read's `open` less the cards skipped as `absent` (never
  answered) and as having no reader (never drawn), and less the cards this section removed that the read still lists; unmeasured
  cards stay in it, since their sentence says why they are not shown (a card whose record or text cannot be read is in `open`; a
  card whose row mode cannot be read is counted unmeasured but is not). The section draws only over something drawn under the
  title, so a read whose open cards were all skipped as `absent` draws nothing, and so does a read after the only card on screen
  was answered and refused (the last card, see Known limits).
- **`label-console-reads-after-each-answer`.** The brief says the section reads again after the last drawn card is answered
  when cards are held back. It reads again after every answer that removes a card, which covers that case. The title's count is
  derived in the words module (the read's `open` less what cannot be answered, as the departure above says), not the read's own.
- **`label-console-send-label-answer`.** The plan names the answer call `answerLabelCard`. The console's one-answer-path census
  (`server/test/census-w7/pwa.ts#answerPathsIn`, pinned by `rings/pwa-one-owner` and `census-w7/pwa`) counts every `.answerX(…)`
  call in the console as a second path for answering a session's question, so the first push's fast run went red in both. The
  call is `sendLabelAnswer`: a label card is not a session's question, so it stays out of that census rather than widening it.
- **`label-console-words-own-the-readers`.** The plan names `labelWords.ts` for the words alone. The readers of the two doors'
  answers and the deciders live there too, as `decisionModelWords.ts` reads the decision model's answers, so the console has two
  suites, not three.
- **`label-console-server-test-carries`** (the brief asked for them). Two server test files change, tests only: the label card
  routes suite's skip counts are made asymmetric (two unreadable, one absent, one no-reader), so a route that swaps two skip words
  goes red; and the label sets' draw rule gains a middle input and the `RD5` mutant row. No floor is lowered and no server source
  changes.

## Known limits

- A row already in shadow keeps being picked while sign-in is off (the lane checks no sign-in state), and the console shows
  nothing until sign-in is back.
- The read is whole or not at all, as the decision model's card reads: a card of a shape this console does not know, or an
  answer word a newer server adds, makes the read unreadable, so the section on an older console draws nothing (or keeps what it
  showed). A failed first read draws what an empty box draws.
- **The last card's refused answer.** When the only card on screen is answered and the server refuses `row-changed` or
  `not-found`, the sentence about the card is recorded, but nothing is drawn under the title, so the section unmounts and the
  sentence is never seen: the operator sees the card go, as after an accepted answer. This follows from the ruled draw rule
  (the section draws only over something drawn under the title) and is pinned on purpose; the sentence could not outlive the
  re-read that follows. The plan's line "`row-changed` removes the card with a line" holds when something else keeps the
  section drawn. It is recorded here, not changed in code (review 4270, F5).
- Not here, ticketed elsewhere: a sentence for the session gate's wrong-origin refusal, which is console-wide; and the server
  side of F1, a card whose cited record is gone staying open.

## Proof

Each file alone through the fleet test wrapper, at most two workers, fixture homes only. As of fix round 1 (review 4254):

- Console: `label-words` 47, `label-cards` 31, the console's type check clean.
- The suites that mount the Waiting screen: `waiting-screen` 118, `parked-approvals` 9, `overlord-readiness-line` 11,
  `overturn-sheet` 14 (with `label-cards` above).
- The api file's suites: `api` 155, `api-timeout` 28, `api-leaf-identity` 6, `overlord-api` 5.
- Censuses and gates: `tap-targets` 108, `control-census` 13, `contrast` 378 (the build round also ran the gate's own command:
  every pair passes; the stylesheet is unchanged since), `review-contrast` 7, `theme-catalogue` 20, the markup 11, literal 5,
  shape 7, role 10, skin-axis 3, fixture 3 and model-name 3 censuses, `quiet-control` 5, `css-vars` 3, `button-line-height` 4,
  `focus-ring` 11, `ui-package-boundary` 24.
- Browser (run locally; a pull request's fast run does not run it): `browser/label-cards.browser.test.ts`, 6 of 6. At 360 px in
  both skins and both themes, the section follows the item, is collapsed, and opened, fits with no sideways scroll, every button
  meets the tap floor and nothing is cut. One tap sends one request and the card leaves. `row-changed` removes the card with its
  sentence and, after the read that answer started has landed without it, the card is still gone; `write-failed` keeps it, says
  so and frees its buttons. Chrome puts its singleton socket under `TMPDIR`, and a socket path has a short limit, so a long
  temporary directory fails to launch with "Socket path too long". It ran under this session's own temporary root (59
  characters): `ccrc test -- ./node_modules/.bin/vitest run --config vitest.browser.config.ts browser/label-cards.browser.test.ts`
  from `pwa/`. Where `TMPDIR` is longer, set a short one inside the wrapper's command:
  `ccrc test -- env TMPDIR=<a short directory> ./node_modules/.bin/vitest run --config vitest.browser.config.ts …`.
- Server: `label-card-routes` 23, the floors suite's label keys (14 of 14), the console's rings (`pwa-one-owner` 42,
  `pwa-rings` 10), `outward-edges` 8, `census-w7/pwa` 55, and every file in `server/test/single-definition/`. The growth check
  (100) is armed only when its variable is set inside the wrapper's command, after the `--`:
  `ccrc test -- env GROWTH_CHECK=1 ./node_modules/.bin/vitest run …`; set outside it, the wrapper drops it and the check reports
  63 passed, 3 skipped, unarmed.

## Mutation rows

Each measured red with the mutant and green with it restored.

| Mutant | Red cases |
|---|---|
| The section mounted above the items | 2 in `label-cards`; 4 in the browser file |
| A second tap sending (the hold and the guard removed) | 1 |
| The in-flight guard alone removed (the buttons still held) | 1 (two taps inside one batch) |
| A refusal removing the card | 1 in `label-words`, 2 in `label-cards` |
| The older server read as a refusal | 1 in `label-words`, 1 in `label-cards` |
| The section drawing an error line where it draws nothing | 2 |
| The model's answer rendered on a card | 1 (the marker case) |
| The reader passing the wire's other keys through | 1 |
| Sign-in off on the read drawn as a line | 1 in `label-words`, 2 in `label-cards` |
| Carry 1: the route swapping the record-absent and record-unreadable words | main's test: green (survives); carried: red |
| Carry 2: `RD5`, a refusal at a middle count | main's inputs: survived; with the middle input: killed |

Fix round 1 (review 4254, call 2100). Before: at the reviewed tip the first two rows below survived (24 of 24 green, the
reviewer's measure), and the others had no case. After: each red with the mutant and green restored, measured on the round's
tip, in `label-words` and `label-cards` together.

| Mutant | Red cases |
|---|---|
| The stale-read check removed (an older read may overwrite a newer one) | 1 |
| The removed-card filter removed (cards drawn straight from the read) | 4 (2 in each suite) |
| Every removal mark dropped by any read | 2 (1 in each suite) |
| The section drawn on the open count alone, the title counting `open` | 8 (6 in `label-words`, 2 in `label-cards`) |
| The sign-in note kept after a cards read | 2 (1 in each suite) |
| A sentence about a card that left drawing the section by itself | 1 |
| A sentence kept after the read draws its card again | 2 (1 in each suite) |
| Sentences kept when a read draws nothing | 1 |
| Dark cards keeping their buttons | 2 (1 in each suite) |
| The removal keyed to the read sequence React reads late (inside the state updater) | 1 |
| The in-flight guard alone removed (re-measured: the component changed around it) | 1 |

The last-but-one row is a bug the round found: the removal mark read `started.current` inside the state updater, which React
runs after `read()` has started the next read. So the mark was keyed to the re-read itself, and a card the server still listed
after a `row-changed` answer stayed hidden until yet another read. The mark now captures the sequence before the re-read starts.

## What an operator sees at merge

Nothing. No row is asked until a row is switched to shadow, so the read answers no cards and the section draws nothing on a fresh
box, and nothing on a box whose sign-in is off.

## Corrected on the programme's ledger PR after review 4270 (2026-11-29)

The second review (round 2, narrow, at 40f05212ce) was accepted with a LAND call (call 2123). These wording points are
corrected here:

- The departure `label-console-reads-after-each-answer` no longer says the title's count is "the read's own" (F4).
- The last card's refused answer is recorded under Known limits and named in the title departure (F5).
- The departure on the title's count says which unmeasured cards are in `open` and which are not (F6).
- Not folded: F1, F2, F3 and F7 are gaps in tests and test comments (code), and the note's claim that every test read is built
  from the route's own arithmetic is left as the review leaves it, true for two branches and not for the row-mode one.
