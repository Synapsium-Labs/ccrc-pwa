# W2 request ids, PR B: task note

The task note of plan [`w2-request-ids.md`](../../plans/2026-11-16-overlord-w2/w2-request-ids.md), Tasks B1 to B4: the
`overlord` mail sender and its readers, the push predicate, the attested quote, the fetch's recipient rule and its render,
and the rollback measurement. PR A is #3656. The coordinator folds this note into the programme ledger; this pull request
edits no plan, spec or ledger. No deviation number was allocated to this piece, so every departure below is named by slug.

**Design rule.** This piece adds no dependence on the coding harness: the sender row, the push predicate and the quote are
the server's own mail vocabulary, and the recipient rule is the server's own read rule.

The piece is built in two stages. Stage 1 (Task B2, and step 0 for every task) was built on `main` at `2912d2bfe2`, committed
locally, with nothing pushed. Stage 2 (Tasks B1, B3 and B4) follows the merge of PR A.

## 1. Step 0: what `main` and PR A hold, against what the plan assumed

Measured on `main` at `2912d2bfe2` and on PR A's head at `76f1845593` (2026-11-28). The plan is a snapshot of 2026-11-16;
the code rules where they differ.

| Task | What the plan assumed | `main` | PR A's head |
|---|---|---|---|
| B1 | `SYSTEM_MAIL_SENDER_PUSH` and `isRecordOnlySystemSender` exist if overlaps B landed first (RI15) | Neither exists. `rundefs.ts#SYSTEM_MAIL_SENDER_MAP` has `coordinator`, `operator` and the timer sender; `MAIL_ROLE_IDS` is derived from it | The same: PR A adds neither. So this piece creates both (RI15's "whichever lands first") |
| B1 | `pushNewMail` marks timer mail record-only by a name test | `m.fromId === TIMER_MAIL_SENDER` in the push expression | The same name test, plus `fixedLinePushOf(m) === 'record-only'` for a report (PR A's RI17) |
| B1 | The report row matches mail to `overlord` from a sender that is no role | Not on `main` | `envelope.ts`'s `overlord-report` row matches `!MAIL_ROLE_IDS.has(m.fromId)`, so once `overlord` is a role a relay is never a report |
| B1 | The revive lane skips `operator` only | `mailRevive.ts#REVIVE_SKIPPED_SENDERS` is `['operator']` | Unchanged |
| B2 | The private store has `messageById` and `sha256Of`, and W4's wipe leaves a row `gone` | `messageById` and `sha256Of` exist. No message state is named `gone` (`shared/operatorMessages.ts#MESSAGE_STATE_MAP`): a cited id with no row is `absent` | Unchanged |
| B2 | The cited ids and stored hashes come from `overlord_request_messages` | The table exists (`sha256` per citation). The store has no read of one request's citations: only `citedMessagesForBoot`, which carries no hash | Unchanged |
| B2 | A `TIME_PORT_FILES` row for the new file | `server/src/operatorModel/` is already one of the census's families, so the new file is in its scope with no row | Unchanged |
| B3 | `requestMail.ts` exists (PR A's) | Absent | Present, with `requestMailVerdict` and its helpers; `mailFetchVerdict` goes beside them |
| B3 | `mail.requestId` exists | Absent | Present (`insertMail`, `insertSystemMailTx`) |
| B3 | `GET /api/mail/:id` checks the box token only | As assumed: token, then `deliveryEnvelope`, masked by `maskDeep` | Unchanged |
| B3 | `ccd/ccrc-api` `mail.fetch` sends no pair | As assumed: `[mail.fetch]='GET|/api/mail/{id}|yes|-'` | Unchanged |
| B4 | The oldest kept build and the newest release without this piece | This box kept `v0.0.1516` to `v0.0.1539`; this row named `v0.0.1543` the newest tag, which was stale (`v0.0.1544` existed). Section 6 has the corrected measurement; the other box was not read | — |

**Seams for stage 2, found in step 0, and the coordinator's rulings on them** (stage 1 status, the coordinator's answer):

- **The quote's citation read.** B3 needs one request's cited ids and stored hashes. The request store has no such read
  today. *Ruled:* one reader, in the request store, added in stage 2 after PR A merges; its consumer declares the port.
- **The quote's private-store read.** `citedMessageFacts` leaves a read-ledger line under the door `open-request` and
  carries no text; `messageById` carries the text and leaves no line. *Ruled:* a new read on the private store that answers
  the text, its rehash and its time, and leaves one read-ledger line under a new door word for the mail fetch; the
  operator-message readers' census gains its row. An off-the-record message is never text for this read: the read carries
  the row's off-the-record fact from the store's own answer, and such a message renders as no longer on record.
- **The fetch-time private-name check.** The relay plan (`w2-relay.md`, "The other end, at fetch") carries to this piece a
  re-run of the private-name match over each attested line at fetch, withholding a line that hits. This plan's Table 5 and
  the first brief did not name it. *Ruled in, in Task B3:* each attested line is matched against the list as it reads at
  the fetch, less the recipient programme's own names; a hit is withheld under its own word, apart from the other three; a
  list never uploaded renders the lines; an unreadable list withholds every line. One pure decider, through the matcher and
  the list reader already on `main`.

## 2. Task B2: the attested quote

`server/src/operatorModel/attestedQuote.ts` (L1, C11): `attestedQuoteOf(requestId, cites)`, pure, no imports. Each cited
message answers one of four lines, first match wins (Table 5): an unmeasured read is `unmeasured`; a `gone` row is
`withdrawn`; an absent row, or a hash that is not the one the request stored, is `noLongerOnRecord`; otherwise the text,
its id and its time, the only line that carries the operator's words.

**The oracle.** The cases (`server/test/attestedQuoteCases.ts`, 30 of them) were written by a subagent from Table 5 and the
contract alone, which never opened the decider. The same cases run as the unit suite (`attested-quote.test.ts`) and as the
mutant set's suite.

**Departures, by slug:**

- **`quote-takes-its-request-id`:** the plan's signature answers `{ requestId, lines }` from `cites` alone, and a cite
  carries no request id. The decider takes the request id as its first argument.
  - *Against the plan's words.* Section 5 spells `attestedQuoteOf(cites: readonly CitedRead[]): { requestId: number; lines }`,
    and its `CitedRead` holds a message id, a stored hash and a read, so the answer's `requestId` has no source in the input
    and the plan's own signature cannot be written as it stands. Taking the id as an argument keeps the answer's shape
    exactly as the plan gives it, and keeps the decider pure: the caller already holds the id it read the citations by.
- **`quote-order-is-record-order`:** "each message in time order" is the record order, ascending message id. Message ids
  come from one increasing sequence, and only an attested line has a time, so the time cannot order the other three; a wall
  clock that stepped back cannot reorder a quote.
  - *Against the plan's words.* Task B2 asks for "each message in time order", but Table 5 gives a time to the attested line
    alone, so withdrawn, no-longer-on-record and unmeasured lines carry nothing a time order could place. The message id is
    issued from the private store's one increasing sequence (`nextMessageId`) when the operator's words are recorded, so
    ascending id is the order in time the operator wrote them, for every line, and it cannot be reordered by a wall clock.
- **`quote-unknown-read-is-unmeasured`:** a read whose kind is none of the four (a value a newer build could send) is
  `unmeasured`, never attested.
- **`quote-sha-is-the-rehash`:** an `ok` read's `sha256` is the hash of its text as read (the private store's rehash), not
  the row's stored column, so a text changed under an unchanged column is still `noLongerOnRecord`. The fetch's adapter
  (B3) supplies it.
- **`gone-waits-for-the-wipe`:** no message state is `gone` on `main`. The `withdrawn` line has no producer until W4's wipe,
  and the decider takes the read word already.
- **`time-port-family-covers-the-quote`:** the plan asks for a `TIME_PORT_FILES` row. The file sits in an existing family
  of the census (`server/src/operatorModel/`), so it is scanned with no row, and no row is added.

**Mutants** (16, in `server/test/sim/requestSets.ts`, floor key `server/src/operatorModel/attestedQuote.ts#attestedQuoteOf`
at 1). Each was killed on its first run. Q1 and Q2 are the plan's two.

| Id | Mutant | Killed by |
|---|---|---|
| Q1 | The hash compare flipped, so a mismatch passes | a changed hash is no longer on record |
| Q2 | Unmeasured folded into withdrawn | a failed read is unmeasured |
| Q3 | Unmeasured folded into no longer on record | a failed read is unmeasured |
| Q4 | The hash not read | a changed hash is no longer on record |
| Q5 | Gone read as no longer on record | a gone row is withdrawn |
| Q6 | Absent read as withdrawn | an absent row is no longer on record |
| Q7 | An unknown read withdrawn | an unknown read is unmeasured |
| Q8 | The input order kept | record order |
| Q9 | The newest first | record order, in a mixed list |
| Q10 | The request id lost | every case's `requestId` |
| Q11 | An attested line loses its time | an attested line carries its time |
| Q12 | The input sorted in place | the frozen input is not mutated |
| Q13 | The compare ignores case | a hash differing in case is a mismatch |
| Q14 | A prefix of the stored hash passes | a prefix is a mismatch |
| Q15 | A changed text keeps its words | a changed hash is no longer on record |
| Q16 | An unknown read is attested | an unknown read is unmeasured |

The sets file is held by request record B1 (#3690) and the floors file by chat B (#3632). Each addition went to its holder
as a unified diff against `main` before any edit, and each holder said yes. Request record B1 found that the packet's
constant `UNMEASURED` would redeclare one the file already has, so the applied set names it `QUOTE_UNMEASURED`.

Stage 2 added an eighth read word to the decider, `off-record`, which renders as no longer on record (the coordinator's
ruling), with two oracle-style cases.

## 3. Stage 2: one merge, and step 0 again

PR A (#3656) merged as `34a9b44e33`, and stage 2 merged that commit once (one conflict, in the request sets file: both
sides kept). Step 0 on the merged tree confirmed section 1's PR A column: the report row excludes every mail role, and
`mail.requestId`, `requestMail.ts`, `insertSystemMailTx`'s `requestId` and `CoordStore.requestOwner` are there. One
thing more was found: the coordination routes already receive the private store and the config directory, so the quote
needs no edit of the composition root (`server/src/index.ts`, the plan's Task B3 list) and no new dependency.

## 4. Task B1: `overlord` as a sender

- **The row** (`server/src/coord/rundefs.ts`): `SYSTEM_MAIL_SENDER_MAP` gains the designated Overlord's row, keyed by
  `roleOf.ts#OVERLORD_IDENTITY`. Beside it, `SYSTEM_MAIL_SENDER_PUSH` (exactly as the overlaps plan's Task 5 spells it,
  `satisfies Record<SystemMailSender, …>`) and `isRecordOnlySystemSender`. `overlord` is `record-only` (RI14).
- **The push** (`server/src/watch.ts#FleetWatcher.pushNewMail`): the timer name test becomes the predicate.
- **The readers**, each pinned: `mail-role-senders` (the role set, `unknown-sender` at the mail door, no park notice to a
  session named `overlord`, the predicate's true and false rows including `__proto__` and `toString`), `run-last-move`
  (the role set in the map's order; a relay never moves a run), `mail-revive` (a relay parked on a dead coordinator that
  came back is revived; a case says why the skip list is left alone), `push-copy` and `push-outbox-characterization` (a
  relay is recorded and never pushed; the timer's pinned cases unchanged).
- **Mutants** (by hand, each reverted): `overlord` marked `push` reds three cases; `overlord` added to the revive skip
  list reds four.

## 5. Task B3: the fetch's recipient rule, the quote and the name check

**The rule** (`server/src/coord/requestMail.ts#mailFetchVerdict`, L1): mail from the Overlord's role is served to a
signed-in console on an armed box, or to its recipient (the box token, the pane's pair attribution-checked, the caller is
the delivery's recipient); any other caller of such mail reads `unauthenticated`, `bad-kind` or `unknown-recipient`. Every
other mail is served on the token as before: the characterization commit (`mail-fetch-characterization.test.ts`, 12
cases, green before the change) pins those answers whole, and they stay green after it.

**The quote** (`server/src/coord/mailFetch.ts`): `quoteFor` is the one renderer both envelope routes call, beside the
stored envelope, masked as the envelope is, never stored. It reads the request's citations
(`overlordRequestStore.ts#requestCitationsOf`, the request store's one new reader, with a `CoordStore` delegate), each cited
message through the private store's new read, `OperatorModelStore#quotedMessage` (the text, its rehash and its time; never
text for a message off the record, failing closed on any `offRecord` but 0; one read-ledger line under a new door,
`mail-quote`), the quote's decider, and the name check.

**The name check** (`server/src/operatorModel/quoteNames.ts#quoteNamesOf`, L1): each attested line against the list as
`readPrivateNameList` reads it at the fetch, through the shared matcher `privateNameHits`, less the entries the recipient
programme's own names make (the request owner's slug and its home project, through `entriesOf` in every mode, under the
list's key). A hit is `{ messageId, withheld: true }`; a list never uploaded renders; an unreadable list, or one the matcher
refuses, withholds every attested line.

**The client** (`ccd/ccrc-api`): `mail fetch` sends the pane's pair when the pane's identity derives (tried in a subshell
first), and `mail inbox` prints the quote's lines after an entry that carries one. An entry without a quote, and a fetch
from outside a pane, print exactly as before (`ccrc-api-mail-quote.test.ts`).

**Proof:** the route suite (`mail-fetch-overlord.test.ts`, 15 cases: the recipient, the armed console, the dark box, the
refusals, ordinary mail, each line kind, the name check, the inbox, nothing written to `mail` or `mail_deliveries`, and the
census of envelope routes, RI13), the store read's suite (15), the citations reader's (5), the client's (7), and the
deciders' cases (`quote-names` 26, `mail-fetch-deciders` 26). Mutants: `quoteNamesOf` 7 (QN1 own names not subtracted,
QN2 an unreadable list renders, QN3 a hit rendered, QN4 to QN7), `mailFetchVerdict` 6, `citedReadOf` 4, all killed, floors
at 1; by hand, the recipient compare dropped, `authEnabled` dropped from the console arm, `quoteFor` silenced and the
store's fail-closed test weakened each red a case.

## 6. Task B4: the rollback measurement

Measured in two rounds, each build from a scratch worktree under the session's temporary root, against a fixture `coord.db`
this branch's migrations wrote. Each case ran that build's own code (`openCoordDb`, `CoordStore`, `dueDeliveries`,
`mailNudgeOf`, `deliveryEnvelope` and a real `FleetWatcher` mail sweep over a faked pane). The harness is a throwaway file
(not in the tree), so it cannot be re-run from here (review 4319 A8).

- **Round 1 (stage 2):** `v0.0.1516` and `v0.0.1543`, neither carrying PR A, against a fixture at schema 138. The first
  draft of this section called `v0.0.1543` the newest release. It was not: `v0.0.1549` and later carry PR A and were already
  tagged (review 4319 F2).
- **Round 2 (fix round 1):**
  - `v0.0.1556`, a release that carries PR A (34a9b44e33) and not this piece. An earlier wording called it the newest when
    measured; no measurement time was recorded, and `v0.0.1557` was cut before this note's commit, so that is not claimed
    (review 4343 F8);
  - `v0.0.1521`, the oldest build kept on this box;
  - against a fixture at schema 139, written after this round's merge of `main`.

  `v0.0.1557` to `v0.0.1560` were cut before the tip commit and not run. Read as a diff against `v0.0.1556`, they change no
  migration (the schema stays 139) and nothing on the mail path.

  The oldest build kept on the other box (the server box) was not read: it cannot be reached from a session.

| Case | Expected (plan section 6) | Builds without PR A: `v0.0.1516`, `v0.0.1521`, `v0.0.1543` | `v0.0.1556` (PR A, not this piece) |
|---|---|---|---|
| 4. The columns | Boots, ignores `requestId` | A true rollback: each opens the file with one warning (`coord.db is at schema 139, this build knows 134`, and on round 1 `138`/`133` or `137`, `reading it as-is and migrating nothing`). The schema stays put after an old-build write. Runs, mail, deliveries and goals read with no `requestId`. An old-build mail insert writes it null, and the stored ids stay. As expected | Not a rollback: that build knows schema 139, the fixture's own, so it opens it with no warning and nothing to refuse. It reads runs with no `requestId` key and writes a new mail's `requestId` null. The stored ids stay |
| 1. A queued relay | Delivered, the generic nudge, the stored envelope with no quote | One sweep typed the generic nudge once and delivered it; the fetch serves the stored envelope only. As expected | The same |
| 2. A parked relay | One notice to a session named `overlord`, itself undeliverable, and one push, latched once | As expected (the notice rejected `undeliverable` after 5 attempts, "recipient not in registry"; one push naming `overlord`, latched), and one more: past the 24-hour park ceiling the relay is rejected ("parked 24 h, never delivered") and a second notice, `mail rejected: …`, is queued to `overlord` and never delivered, with no push. Worse than the expectation by that one undeliverable notice | The same, notice for notice |
| 3. A held report (to `overlord`) | An ordinary delivery: the generic nudge, about 21 nudges, a silent `undeliverable` end | 21 identical generic nudges, then `rejected` at the replay ceiling, with no notice, push or sender mail. As expected | Held, by PR A's report hold: its own line ("A report on a request waits in your inbox."), 0 nudges typed over 21 sweeps, and the delivery stays `queued` (attempts 0, replays 0), with no notice and no push. Better than the expectation: nothing is typed, and nothing is dropped |

The exposure of cases 2 and 3 is accepted (RI16): nothing sends `overlord` mail before `overlord-route-v1`, and a rollback is
the operator's act.

**Known limit (the coordinator's ruling: no guard in this piece).** A build without this piece reads a relay from the
Overlord as measured above:

- **case 1, queued, every build measured:** delivered as the generic nudge, its envelope served with no quote;
- **case 2, parked, every build measured:** one undeliverable notice to a session named `overlord` and one latched push.
  Past the 24-hour park ceiling there is one more notice, `mail rejected: …`, queued to `overlord` and never delivered, with
  no push.
- **case 3, a report to the Overlord:** a build without PR A nudges it 21 times, then drops it in silence. A build with PR A
  (`v0.0.1556`) holds it, unnudged and queued.

The guard belongs to the piece that first lets a server advertise the route word, `overlord-route-v1`: the client refuses,
unsent, a relay to a server that does not advertise it. The coordinator tickets it there. A client-side guard cannot reach
relays already queued when a server is rolled back (review 4319 A7): those meet the old build as the table says. Nothing
sends mail to the Overlord in production before `overlord-route-v1`.

**Known limit (review 4343 F8): cases 1 to 3 cannot be re-run from the tree.** The harness was a throwaway file in the
session's temporary root, and cases 1 to 3 need a fleet watcher's mail sweep run per build, so a reader can re-run only
case 4. Review 4343 re-ran case 4 on `v0.0.1521`'s own `server/src` over a fixture the tip wrote, and it agrees: one
`this build knows 134 … reading it as-is` warning, the schema stays at 139, a new mail's `requestId` is null, and the
stored id is kept.

## 7. Stage 2 departures, by slug

- **`name-check-in-this-piece`** (the coordinator's ruling): the relay plan's fetch-time name check is built here (section 5).
- **`off-record-is-no-longer-on-record`** (the coordinator's ruling): Table 5 has no row for a message off the record; it
  renders as no longer on record, kept apart from absent as its own read word up to the decider.
- **`recipient-line-reads-unmeasured`:** the private store's `read_ledger` carries CHECK constraints that keep a null turn
  and `not-a-session` for the console alone, so a recipient's line could not be written that way without a migration of
  the private store, which this piece does not carry. A recipient's line records its generation and turn as `unmeasured`
  (neither is read); the console's line is the console's. It never proves a generation and never opens the Overlord's book.
  The coordinator accepted it as a departure for the review to judge. What a reader of the ledger can tell from
  such a line: that a recipient's fetch quoted one cited message (`door` `mail-quote`, `caller` `recipient`, `scope`
  `message:<id>`), when (`at`), and what the store answered (`outcome` `rows` with `count` 1, or `off-record` or `absent`
  with `count` 0). What it cannot tell: which session or programme fetched it (the line carries no recipient id; the
  delivery's own rows say who it was addressed to), which Overlord generation was in effect, or the recipient's turn. Nor
  does it move the Overlord's last served read: `lastServedReadAt` matches a generation, and this line's is null (a case
  pins it). The line is written by the store's read, before the hash compare and the name check (review 4319 A1): a quote
  whose text changed or that the name check withholds still leaves its one line, `rows` with `count` 1, which says the store
  served the row to the fetch, not that its words reached the pane.
- **`fetch-rule-covers-overlord-mail-only`:** the brief's "a mail naming a request" read against RI12's "mail from
  `overlord`": the rule covers mail from the Overlord's role; a coordinator's mail that names a request carries no operator
  words and is served as before (a route case pins it).
- **`console-arm-before-the-token`:** the console arm is asked first and the token path is the route's one
  `requireMailToken`, so the box-token lanes' count (`coord-token`) stays at twenty and no count line moves.
- **`client-inbox-prints-the-quote`:** the plan names only the fetch's pair for the client; without the inbox's lines the
  quote RI13 adds to the inbox would never reach a pane.
- **`client-tests-in-their-own-file`:** the client's tests are a new file, since the client's test file is held elsewhere.
- **`own-names-fail-closed`:** when the recipient programme's own names cannot be read, none are subtracted, so the check
  withholds more, never less. Its case (review 4319 F3): "an own-names read that throws subtracts no names: a line naming
  the owner is withheld (own-names-fail-closed)", in `server/test/quoteReadsCases.ts`, killing mutant QR2.
- **`rollback-note-in-the-task-note`:** the plan puts the measurement in a file beside the plan, under
  `docs/superpowers/plans/`, where the ledger guard's layout check refuses a file that is not a dated plan; it is section 6.
- **`no-composition-root-edit`:** the plan lists `server/src/index.ts`; the routes already hold the private store and the
  config directory, so it is untouched.

## 8. The off-the-record duty on the decision adapter

#3720 merged while this piece waited at the probe, so the coordinator put its review's duty
(`decision-reads-off-record-fail-closed`) into this pull request, after the one merge of `main` at that commit.
`server/src/operatorModel/decisionStateReads.ts#privateStateReadsOf` read the private store's off-the-record fact as truthy, so
a fact that was missing read as on the record. It now reads `offRecord !== false`: only an exact `false` lets the text through.
`server/test/decisionStateReadsCases.ts` adds two doubles, one with no fact and one with the number 2, and the case "fails
closed: an off-the-record fact that is missing or not a boolean is off-record, and no text of it comes back", which went red on
the old line and is green on the new one. `server/test/sim/decisionModelSets.ts` follows the new line and gains SR-14 (the
truthy test again, failing open) and SR-15 (only `true` counts); both are killed, and the set's score stays 1.

- **`adapter-keeps-its-by-id-read`:** the coordinator asked that, where this piece's new store read gives the fact without
  the text, the adapter ask for the fact first. The adapter keeps the store's by-id read, because a lane read must not be
  recorded as a mail fetch: `quotedMessage` writes a read-ledger line under the mail fetch's own door (`mail-quote`) and its
  own callers. The coordinator accepted it as a departure for the review to judge. The by-id read is also the lane reader the operator-message census names. And the adapter already returns no text
  for an off-the-record row, whatever else the row carries.
- **Known limit, left for its owner:** the store's row mapper turns the column into a boolean with `=== 1`, so a stored
  value this build cannot name (a later build's 2) reaches every caller of the by-id read, this adapter included, as
  `false`, on the record. The adapter's fix cannot see it. This piece's own read, `quotedMessage`, reads the column
  itself and fails closed (`offRecord !== 0`, with a case). The mapper is shared by the chat's readers, so changing it is
  not this piece's: the coordinator ticketed it (`private-store-off-record-mapper-fail-open`) as a duty of the chat's
  carries piece, which holds that file.

The second merge of `main`, at relay A's merge (#3685), conflicted in the mail routes census only, where both pieces admit
their words at the same two spots; it keeps both.

## 9. Fix round 1 (review 4319, ruled in call 2219)

- **F1, the inbox pages before it quotes.** The inbox built a quote for every outstanding Overlord entry before the page
  was cut, so an entry the page cut still read the private store and left a `rows` ledger line, and the quote sat outside
  the page's 20 KiB budget. Now `server/src/coord/mailFetch.ts#quotedInboxPage` cuts the page first through the one pager,
  `server/src/coord/envelope.ts#pageInbox`, which takes a size for each entry: its text's bytes and its quote's reserve
  (`quoteReserveOf`). Only then are the page's rows quoted. Route cases in `server/test/mail-fetch-overlord.test.ts`:
  - "case 11: two pages of Overlord entries: the ledger lines are exactly the page's quoted messages, and the cut entry
    reads nothing";
  - "case 12: a page whose budget the quote would pass: the Overlord entry waits for the next page, and its message is not
    read".

  Cases 7, 11 and 12 went red on the old behaviour, measured with a hand mutation. Case 7's inbox part now reads its two
  relays as two pages.
- **`quote-reserves-its-ceiling`** (departure): a quote's real size is known only from the private store's read, and that
  read writes the ledger line. So the page reserves each quote's ceiling before any read: a fixed head (96 bytes), and per
  cited message a fixed line (96 bytes) and the store's own cap on a message's text (`MESSAGE_TEXT_MAX_BYTES`, 16 KiB). The
  citations come from the coordination store, which writes no ledger line. A quote's real bytes (`attestedBytes`: the head,
  each line, and each text's UTF-8 bytes) never pass its reserve, so every entry after the first fits the budget with its
  quote; the first entry always rides, so a first entry whose text and reserve pass the budget is served whole and that page's
  reserve passes the budget (review 4343 F3). The cost: an Overlord entry with a citation takes most of a page, so such entries
  usually come one to a page. The two sizing numbers, `QUOTE_HEAD_BYTES` and `QUOTE_LINE_BYTES`, live in
  `server/src/coord/mailFetch.ts` beside the page: they are the server's byte budget, not request vocabulary, so they stay out
  of L0's `shared/overlordRequests.ts` (review 4343 F7). `attestedBytes` has no source caller: it is the measure the reserve
  is proven against, in `quoteReadsCases.ts` and mutant QR9.
  The size function is a parameter of `pageInbox` in `envelope.ts`, the inbox's one pager, so no second pager grows beside
  it; the review judge reads that file as a rules file (`rules-mixed`), and the coordinator accepted the reason (call 2239).
- **F3, the quote builders' seam gets its proof.**
  - `server/test/quoteReadsCases.ts`, run by `server/test/mail-quote-reads.test.ts`, has 16 cases:
    - stub reads that throw (the citations read, the own-names read, the name-list read);
    - a programme row whose home project is on the list;
    - the own names reaching no wider than the owner and its home;
    - the reserve, the byte measure and the page.
  - Mutant set `QUOTE_READS_SET`, in `server/test/sim/quoteReadsSets.ts` and registered beside CR1-CR4, has floor 1. Each
    of its mutants names its killing case: QR1 to QR12, 12 of 12 killed (new; nothing before).
- **F2, the rollback measured again.** The four cases were re-run on `v0.0.1556`, the newest release carrying PR A and not
  this piece, and on `v0.0.1521`, the oldest build kept on this box. Section 6 now gives the answer per build, and its Known
  limit is rewritten from those answers.
  - The other box's oldest kept build was not read.
  - On `v0.0.1556`, case 3 is held, with no nudge and nothing dropped.
  - On `v0.0.1556`, case 4 is no rollback at schema 139.
- **`quote-unmeasured-whole`** (departure, A7): a citations read that fails answers the whole quote as the request id with
  `unmeasured`. Table 5 has per-line answers only; with no citations there are no lines to answer. The client prints it as
  "its citations could not be read". The first case of `quoteReadsCases.ts` pins it.
- **`gate-suite-untouched`** (departure, A5): the plan's Task B3 lists `server/test/auth-gate.test.ts`. This piece changes
  one reason text in the gate's exempt table and no count. The gate's own sweeps still cover the route, and the new
  behaviour is pinned by the route suite's cases 2, 3 and 3b. So the gate suite is not edited.
- **A3:** the fetch's `unauthenticated` branch, unreachable after the token check, sends its own 401, so a later edit cannot
  leave the request hanging. It answers through `refuseRoute`, at the 401 the shared table gives the word: the first push sent
  it inline, and the round's first fast run went red on the inline-send ratchet (`server/test/refusal-status.test.ts`),
  which reads the branch's diff and was not in the proof run before that push. Before this round the branch sent nothing:
  the handler resolved without a reply, so there is no earlier byte string to match. It now sends status 401 and
  `{"ok":false,"error":"unauthenticated","detail":"no box token presented"}`. The branch stays unreachable: the route asks
  the verdict with a literal `token: true`, and the verdict answers `unauthenticated` only without the token (review 4343
  F4).
- **A4:** the client indents a quoted text's later lines four spaces under its line (`ccd/ccrc-api`, its holder's yes
  first). `server/test/ccrc-api-mail-quote.test.ts` adds a multi-line case and a backtick case, both red before.
- **A6:** route cases 13 (the list changed between two fetches: rendered, then withheld) and 14 (the list unreadable at
  fetch: every attested line withheld, the other lines kept, 200).
- **A1:** in section 7, the recipient's line is written before the hash compare and the name check.
- **The merge:** one merge of `main` at 3473885b96, clean.

## 10. Fix round 2 (review 4343, ruled in call 2262)

- **F1, the quote's role test gets its killing case.** `quoteFor` quotes only mail from the Overlord's role. On the inbox
  nothing gates it first, so dropping that test would put the operator's words beside a coordinator's mail that names a
  request.
  - `server/test/quoteReadsCases.ts`: "a coordinator's mail naming a request is never quoted: no quote field, and no
    citation or message read (review 4343 F1)", which calls `quoteFor` and `quotedInboxPage` directly. It kills mutant QR13,
    the role term dropped, which is new in `QUOTE_READS_SET`.
  - `server/test/mail-fetch-overlord.test.ts`, case 15 (inbox): the same mail is listed with no `attested` key, its words
    nowhere and no ledger line. With QR13 applied by hand, it and the direct case go red.
  - Case 16 (fetch) asks the same mail by its recipient's pair and by a signed-in console that also holds the box token: no quote and no ledger line. On
    the fetch, the verdict's own role term gates the quote before `quoteFor` runs, and each of the two role terms covers the
    other, both measured by hand:
    - QR13 alone leaves case 16 green (the verdict answers `as-before`, with no quote);
    - the verdict's role term dropped alone reds cases 2 and 5 and leaves case 16 green (`quoteFor` still refuses);
    - both dropped red cases 2, 5, 15 and 16.
- **F2, every line break in a quoted text is indented.** The client turns each break (CR LF as one, LF, a lone CR, VT, FF,
  U+0085, U+2028 and U+2029) into its own newline plus four spaces, rather than printing a visible escape. A lone CR then
  cannot return to column 0 over the attested header, and none of those line-break characters reaches the screen raw. Other
  control characters (backspace, escape sequences) are not touched. The pattern is plain
  ASCII in `ccd/ccrc-api`, changed after its holder's yes. `server/test/ccrc-api-mail-quote.test.ts` has one case per
  character, the six that were red before, and a CR LF case. The comment that said no later line could pass for the
  client's own now says what the pattern catches.
- **F5, the home's lookup key is pinned.** The quote-reads stub now finds a programme row by the owner's slug alone, as the
  store keys it.
  - New case: "the home project is looked up by the owner's slug, never by the request id (review 4343 F5)". It kills
    mutant QR14, the home looked up by the request id, which is new in `QUOTE_READS_SET`.
  - Route case 17 gives the owner a real programme row with a home on the list. A line naming the home renders, and a line
    naming another listed name is withheld. QR14 applied by hand reds it.
- **F3:** the budget wording is corrected in `mailFetch.ts`'s comment and in section 9. `attestedBytes` stays: it has no
  source caller and is the measure the reserve is proven against (section 9).
- **F4:** what the 401 sends now, and that it sent nothing before, is in section 9's A3.
- **F6:** the two test comments now name `sim/quoteReadsSets.ts` as the set's home.
- **F7:** the sizing constants' home is in section 9.
- **F8:** section 6 says the harness was a throwaway, gives review 4343's agreeing re-run of case 4 on `v0.0.1521`, and adds
  the known limit that cases 1 to 3 cannot be re-run from the tree.
- **A1:** the ledger line for a quote whose hash changed, or that the name check withholds, stays as section 7 documents it.
- **Mutants:** `QUOTE_READS_SET` is 14, all killed (QR1 to QR12 as before; QR13 and QR14 new), floor 1. Each mutant's
  killing case is named beside it.

## Corrected on the programme's ledger PR after review 4351 (2026-11-29)

The third review (round 3, narrow, last, at 2bc8b31c08) found nothing that held the landing (call 2270). These wording
points are corrected here:

- A1: section 10's F2 says the pattern catches the listed line-break characters, and that other control characters (backspace,
  escape sequences) are not touched, instead of "no break character reaches the screen raw".
- A2: section 9 says the first page's reserve passes the budget, not the page: the budget is the pager's count, and the real
  bytes can only be at or below it.
- A3: section 10's case 16 says "a signed-in console that also holds the box token", since the fetch sends the box token and
  the token arm serves that half.
- A4: section 6 says `v0.0.1557` to `v0.0.1560` were cut before the tip commit, not run, and read as a diff against `v0.0.1556`
  change no migration and nothing on the mail path.
- Not folded: the review's F1 (QR5's killing case named in `server/test/sim/quoteReadsSets.ts`) is a code comment, not in the
  four points asked.
