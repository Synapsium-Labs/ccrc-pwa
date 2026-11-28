# Overlord W1, the chat, PR B's carries: task note

Run 4294, wave 279 (tickets chat-b-record-state-carries and chat-b-words-and-pins-carries). Builds on chat B (#3632, on main):
its note `w1-chat-b.md` (fix rounds 1 and 2, departures, known limits) and #3632's Known limits, which review 4268 left. Plan:
`docs/superpowers/plans/2026-11-14-overlord-w1/w1-chat.md` (the brief named it under `2026-11-25-overlord-w1/`; on main it is under
`2026-11-14-overlord-w1/`). No deviation number was allocated: departures are by slug.

**The one rule, above every item:** a mistake falls toward off the record; a reply is never more public than the most private message
whose work it may carry.

**The programme's design rule:** this piece reads the coding harness's transcript, as chat B does, only through the one library that
knows that grammar (`ccd/lib/transcript.jq`); it adds no second reader of it. Everything behind the report door reads the body alone.

## Step 0, answered (one mail to the coordinator; ruled by call "the opener as built; shape B by the tie")

Measured over the 40 newest transcripts on the fleet box, each read as the hook reads it (the last 4 MiB), shapes only, never text.

- **The opener is decidable from rows the library already reads.** Of 507 gaps between a turn end (an `end_turn` assistant row) and
  the next assistant row: 325 a nudge prompt alone, 4 another prompt, 65 a task notice alone, 21 a compaction's rows then a prompt,
  4 a meta row then a notice, 9 meta rows alone or with a command, 1 a notice then a prompt (78 were rows of one message). A meta row
  that opens a turn has no leading tag (a scheduled wake): it is not a prompt.
- **The hook adds no counted line.** The two fields ride `reply_report`'s jq output, which the hook sends as built. The hook changed
  in one comment, above the growth counter's false heredoc (slug `growth-counter-false-heredoc`), so its count is unchanged.
- **Shape B can be tied.** Every task notice names its tool call (`tool-use-id`), third in its head after `task-notification` and
  `task-id`. Of 144 notices: 137 named a call found earlier in the window's main thread, 3 a call outside it, 4 none. Of the found: 71
  opened a turn, each launched in a turn that had already ended; 71 were absorbed mid-turn and launched in the same, still-open turn
  (the turn's own work); 4 were absorbed and launched in an earlier turn: a prompt turn carrying another turn's work, which rule 2 alone
  would have left on the record.
- **A session under a new id** (a rebind or a restart binds a new session): the previous reply was read by session id, so the new id
  had none and fell toward on. Ruled: the previous reply is the store's newest whatever its session.

## What was built

| Piece | Where | Ring, context |
|---|---|---|
| `opener` (`prompt` or `other`) and `carries` (the launching turns' keys) in the reply body; `tr_noticeid`, `tr_notices`, `tr_chatter`, `tr_opening`, `tr_end`, `tr_last`, `tr_launch`, `reply_carries_max` | `ccd/lib/transcript.jq` | ccd library |
| The reply arm's two fields; `ReplyOpener` | `shared/continuity-reports.ts` | L0, K |
| Their one reader: an absent opener or any word but `prompt` reads `other`; `carries` optional, at most `REPLY_CARRIES_MAX` lowercase entry keys, and given a doubt no key list is read at all | `server/src/continuity/hookReports.ts` | L1, C3 |
| `REPLY_CARRIES_MAX`, `ReplyCarriedRecord`, `replyLinks(…, opener, carried)` (rules 2, 3, 4 and the tie), the separators as escapes, the turn comment's words | `shared/operatorMessages.ts` | L0, C11 |
| `recordReply`: the previous reply newest by id whatever its session; the window from this session's newest reply by id; each carried key looked up among every session's replies, the most private row winning (`measured`, `absent`, `unread`); the row mapper's off-the-record fact fails closed | `server/src/operatorModel/store.ts` | L3, C11 |
| The route hands the two fields to the store (one line, the holder's yes) | `server/src/continuity/routes.ts` | L4, C3 |
| The fallback's words | `pwa/src/overlord/chatWords.ts` (comment only) | L1 |
| The hook: untouched by this piece (the completion round took its two comment lines out; they can ride a later hook piece) | `ccd/session-hook.sh` | hook |

**The rules as built** (`replyLinks`): the previous reply is asked when the turn names nothing, whatever opened it (rule 4, which
closes shape C), and whenever no prompt opened it (rule 3, shape A); a prompt turn that names a message decides by what it names and
its window (rule 2). Asked, off before is off now and unread falls off; on before, or no earlier reply, leaves the reply's own state.
Every carried reply is asked whatever opened the turn: off, absent or unread makes the reply off the record (shape B). An older hook
sends neither field: `other` and none (rule 5).

## Departures, by slug

- **`opener-other-without-a-proven-start`**: a turn found by no key (a session's first reply, a key past the window, a transcript a
  clear replaced) is `other`, though a prompt may have opened it: its start is the newest prompt the reader found, so no prompt stands
  among its opening rows. It costs nothing on a first reply (no previous reply) and elsewhere only takes the previous reply's state
  when that was off.
- **`opener-prompt-only-with-chatter-before-it`**: the opening rows may hold, before the prompt, other prompts and chatter (a
  compaction summary, a command's echo, text that leads with a tag other than a task notice); a notice, a meta row with no tag, an
  absorbed row or a tool result there makes the turn `other`.
- **`notice-id-read-from-its-head`**: the notice's `tool-use-id` is read only before any `summary` or `result` tag, where the task's
  own words could hold a lookalike tag.
- **`launch-key-is-the-end-turn-messages-last-row`**: the launching turn's key is the last non-error assistant row of the first
  `end_turn` message at or after the launch, the key the hook built at that Stop. A Stop that a Stop hook continued past would split a
  turn; the key then names a reply the store may not hold, which reads `absent` and falls off.
- **`carried-keys-are-this-sessions`**: REVERSED by ruling 2161, point 10 (see "The completion round"). A carried key is now looked
  up among every session's replies, by the same read as the previous reply.
- **`previous-reply-across-sessions`** (the coordinator's ruling): the previous reply is the store's newest whatever its session. The
  window stays this session's own, and `previousEntryUuid` (the console's bound) stays per session, since it bounds one transcript.
- **`window-and-previous-by-id`** (review 4268): the window begins at this session's newest reply BY ID, not at its latest `at`. They
  differ only after the server's clock stepped back: the newest reply's `at` is then below an older one's, the window begins earlier and
  can only hold more messages, so it only widens off the record. Messages picked up while the clock stood behind that reply's `at`
  still fall outside the window, as before.
- **`report-parser-reads-opener-forgivingly`**: an absent opener or any other value reads `other`, never a refusal, because the hook
  drops a refused body for good and a lost reply is worse than one taken off the record. A malformed `carries` is refused by field, as
  a malformed `answers` is.
- **`opener-type-lives-with-the-report-vocabulary`**: `ReplyOpener` is declared in `shared/continuity-reports.ts`, which imports
  nothing, and `shared/operatorMessages.ts` imports its type, so the wire file stays import-free.
- **`prompt-rule-spelled-three-times`** (review 4268, chosen): the console cannot import the library or the server's parser, so the
  shared words spell the prompt rule a third time. The chain: ccd-transcript-turn-reply.test.ts holds `replyTurnOpens` to the library's
  `prompttext` on every jq it finds, and continued-in-parity.test.ts holds the library to the server's parser. The server's parser does
  not call the shared word: its three patterns are the continuation reader's verbatim copy of Claude Code's (D-4940), the reference the
  other two are held to.

## Part 2, the pins and words

- The console's earlier-generation walk: a case bounded by a previous reply's key with a prompt mid-turn, and a case with a notice and
  a typed command inside the turn; mutants H5 (the bound replaced by none) and H6 (every user item opens) each red.
- The previous key's direction: a third and fourth reply of one session in the readers' case, so the newest and the oldest below
  differ; the order mutant (`ASC`) reds.
- The window and the previous reply by one order (above), with a case for a clock stepping back.
- The two line separators in `replyTurnOpens` are escapes; each has a row in the opener table and a mutant (O8, O9).
- Words: the console's fallback names the four row shapes it reads differently; the shared comment says the library has no rule 3; the
  prompt rule's three spellings and their chain are recorded (above).

## Mutation rows

| Where | Mutant | Red |
|---|---|---|
| `replyLinks` set | L10 previous ignored, L11 unread read as on, L12 asked although a prompt turn names a message, L13 shape C open again, L14 every turn a prompt turn, L15 carried ignored, L16 absent carried read as on, L17 unread carried read as on, L18 only the first carried asked | each killed |
| `hookReportOf` set | R35 an absent opener read as prompt, R36 any truthy opener a prompt, R37 the carries check removed, R38 its bound dropped, R39 a key of any shape, R40 the keys not handed on | each killed |
| `historyItemsToChat` set | H5, H6 | each killed |
| `replyTurnOpens` set | O8, O9 | each killed |
| the store, by hand | the window from the latest `at`; the previous reply by session; a carried key from any session; the previous key `ASC`; an absent carried reply read as on | 1 each (the last two run together, each red in its own case) |
| the library, by hand | J1 every opener a prompt (9 red); J3 carries dropped (3); J4 an own-turn notice tied (2); J5 the whole notice read for its id (1); J6 the tie's doubt not sent (3); J7 a notice counted as chatter (1); J8 the first row of the `end_turn` message keys (3) | each red, each reverted |

J2 (the opener's key-found condition dropped) was equivalent: a turn found by no key starts after its prompt, so its opening rows never
end in one. The condition was removed and the reason written beside the rule.

## Cases that pinned the old outcome, changed on purpose

- The replies suite's "another session's off-the-record reply leaves this one's first reply on the record" pins the ruled outcome
  now: the new id's notice turn falls off.
- The `replyLinks` cases where nothing is named and the window holds an on-record message pin rule 4 now (off after an off reply).
- Two library cases used a notice that named no tool call; under shape B that raises the doubt, so one names a call of its own turn and
  the other opens with a typed command.

## The completion round (ruling 2161, the coordinator's GO before any review)

- **Point 10, carried keys whatever the session** (`store.ts` `recordReply`): each carried key is read across the whole store. The
  store keys a reply by session and entry, so one key may stand under two session ids; every row bearing it is read and the most
  private wins. The store's SHAPE B case, before and after: its step (g), a prompt turn naming an on-record message and carrying the
  key of an on-record reply recorded under an older session id, read `absent` before (the reply went off) and reads that reply's own
  state now (it stays on). New steps: (h) a key found under an older id whose reply is off takes this reply off; (i) one key under two
  ids, the on row stored first and the off row second, is off.
- **Points 11 and 12, past the bound** (`transcript.jq`, `hookReports.ts`): more than `reply_carries_max` distinct keys sends the
  doubt and an EMPTY list, never the first 64. The parser, given a doubt, reads no key list at all: keys beside it (an older hook's
  truncated list, or a malformed one) are dropped, never refused, since a refused body is a lost reply. Library cases at exactly 64
  keys (all carried, no doubt) and 65 (the doubt, no keys); the truncating build is the mutant, red on the 65 case.
- **Point 13, what rule 3 costs under full ties.** Step 0's count stands: 70 of 507 turn openings were notice turns, and under rule 3
  each takes the previous reply's state. Measured again for this round (the 40 newest transcripts, the last 4 MiB each, every turn
  the library could read end to end, cut at its own end as the hook saw it at its Stop; shapes only): 324 turns, 81 opened by no
  prompt. Of those 81: 35 carry only the key of the reply just before them, so the previous reply IS the launching reply and rule 3
  changes nothing; 36 carry an earlier turn's key; 10 carry none (a wake, a command); 4 raise the doubt. **What the tie alone would
  have kept**: a notice turn whose every carried reply is on and that names nothing off. Rule 3 takes such a reply off only when the
  reply just before it is off, so its cost is bounded by the 36 that carry an earlier key plus the 10 that carry none: at most 46 of
  324 turns (14%), each only while the reply just before it is off. The real count needs record states, which shapes do not carry
  and the private store is no session's to read, so it is unmeasured.
- **The duty, ticket `private-store-off-record-mapper-fail-open`** (`store.ts`): the row mappers (`revive`, `reviveReply`) and the
  two replays (a resent message, a re-reported reply) read the off-the-record fact as "not 0" instead of "is 1": only a stored zero is
  on the record, so a value this build cannot name reads off for every by-id caller. Case: "the off-the-record fact fails closed",
  writing a 2 past the column's check, then reading the message by id, the reply by page, and both replays.
- **The hook comment is out**: `ccd/session-hook.sh` equals main; this piece no longer touches it.
- **One merge of main at 4566d9819c**, clean, before this round's edits.

| Where | Mutant | Red |
|---|---|---|
| the store, by hand | carried keys read by this session again (the old read) | step (g) |
| the store, by hand | only the first row of a key read | step (i) |
| the store, by hand | each of the four off-the-record reads back to "is 1" (`revive`, `reviveReply`, the message replay, the reply replay) | the fail-closed case, at its own assertion each |
| the library, by hand | the first 64 keys sent past the bound (the tip before this round) | the 65 case |
| the library, by hand | J9 no doubt past the bound | the 65 case |
| the library, by hand | J10 the bound off by one (`>=`) | the 64 case |
| `hookReportOf` set | R41 a key list read beside a doubt | killed (the set's floor holds) |

## Known limits

- **The tie's window**: a notice whose launching call is outside the 4 MiB window raises the doubt (3 of 144 measured), as does one
  with no `tool-use-id` (4 of 144): those replies fall off the record.
- **A rebind's first notice turn**: the new session's transcript cannot hold the old session's launching turn, so a notice carried
  across a rebind raises the doubt (off).
- **jq 1.6** is still untested on this box (only 1.8.1); the new functions use none of the builtins the module forbids.
- **The opener's chatter list is measured, not total**: a row shape Claude Code adds later that is neither a prompt nor chatter makes
  the turn `other`, the safe side.
