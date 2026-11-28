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
  - `foldRead`, `goDark`, `sectionDraws` and `sendOutcome` decide; the section only acts.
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
| Title | "Help the Overlord learn (n)", n the read's `open` |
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
  all, like an older server and a box with no cards, because no row can be put in shadow while sign-in is off and the arm door in
  Settings already says label cards need it. Only an answer refused `auth-off` (a card was on screen when sign-in went off) keeps
  the cards, removes every button and shows the dark text on the answered card; the next read then draws nothing. The client
  still keeps `auth-off` as its own value.
- **`label-console-reads-after-each-answer`.** The brief says the section reads again after the last drawn card is answered
  when cards are held back. It reads again after every answer that removes a card, which covers that case and keeps the title's
  count the read's own.
- **`label-console-send-label-answer`.** The plan names the answer call `answerLabelCard`. The console's one-answer-path census
  (`server/test/census-w7/pwa.ts#answerPathsIn`, pinned by `rings/pwa-one-owner` and `census-w7/pwa`) counts every `.answerX(…)`
  call in the console as a second path for answering a session's question, so the first push's fast run went red in both. The
  call is `sendLabelAnswer`: a label card is not a session's question, so it stays out of that census rather than widening it.
- **`label-console-words-own-the-readers`.** The plan names `labelWords.ts` for the words alone. The readers of the two doors'
  answers and the four deciders live there too, as `decisionModelWords.ts` reads the decision model's answers, so the console
  has two suites, not three.

## Proof

Each file alone through the fleet test wrapper, at most two workers, fixture homes only:

- Console: `label-words` 33, `label-cards` 24, the console's type check clean, the Waiting screen's nine suites (`waiting-screen`
  118 among them), the api file's four suites, `tap-targets`, `control-census`, `contrast` 378 (and the gate command: every pair
  passes), `review-contrast`, `theme-catalogue`, the markup, literal, shape, role, skin-axis, fixture and model-name censuses,
  `quiet-control`, `css-vars`, `button-line-height`, `focus-ring`, `ui-package-boundary`.
- Browser (run locally; a pull request's fast run does not run it): `browser/label-cards.browser.test.ts`, 6 of 6. At 360 px in
  both skins and both themes, the section follows the item, is collapsed, and opened, fits with no sideways scroll, every button
  meets the tap floor and nothing is cut. One tap sends one request and the card leaves. `row-changed` removes the card with its
  sentence, and `write-failed` keeps it, says so and frees its buttons.
- Server: `label-card-routes` 23, the floors suite's label keys (14 of 14), the growth check armed (100), the console's rings
  and the outward edges, and every file in `server/test/single-definition/`.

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

## What an operator sees at merge

Nothing. No row is asked until a row is switched to shadow, so the read answers no cards and the section draws nothing on a fresh
box, and nothing on a box whose sign-in is off.
