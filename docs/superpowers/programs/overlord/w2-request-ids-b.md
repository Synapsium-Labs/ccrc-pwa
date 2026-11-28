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
| B4 | The oldest kept build and the newest release without this piece | This box keeps `v0.0.1516` to `v0.0.1539`; the newest tag is `v0.0.1543` | — |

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
