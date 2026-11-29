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
  4 a meta row then a notice, 9 meta rows alone or with a command, 1 a notice then a prompt (78 were rows of one message, not turn
  openings: so 429 turn openings, of which 70 were notice turns, 16.3%; Step 0's "70 of 507" counted the 78 too, 13.8%). A meta row
  that opens a turn has no leading tag (a scheduled wake): it is not a prompt.
- **The hook adds no counted line.** The two fields ride `reply_report`'s jq output, which the hook sends as built. (At Step 0 the
  hook also changed in one comment; the completion round took it out, and the hook now equals main.)
- **Shape B can be tied.** Every task notice names its tool call (`tool-use-id`), third in its head after `task-notification` and
  `task-id`. Of 144 notices: 137 named a call found earlier in the window's main thread, 3 a call outside it, 4 none (137 + 3 + 4 =
  144 reconciles). The split of the 137 that Step 0 wrote (71 opened a turn and were launched in a turn that had already ended; 71
  were absorbed mid-turn and launched in the same, still-open turn, the turn's own work; 4 were absorbed and launched in an earlier
  turn, a prompt turn carrying another turn's work that rule 2 alone would have left on the record) sums to 146, not 137 (review 4320
  F4): one sub-count was miscopied from an interim tally, and the live run cannot be repeated from here. Read the split as
  indicative only; nothing in the code or the tests depends on it.
- **Does the body carry the previous reply's key?** (Asked by the fix round's Step 0, review 4320 F1.) No. The reply body is
  `{kind, entryUuid, turnAt, text, truncated, answers, answersCut?, opener, carries, fromId, at, fromUuid}`, and the spool adds
  `droppedBefore` (the count of bodies dropped past `REPLY_SPOOL_MAX`) to the body that then stands oldest. No field names the key the
  turn began after, so the server cannot tell from a body whether the reply before it arrived.
- **A session under a new id** (a rebind or a restart binds a new session): the previous reply was read by session id, so the new id
  had none and fell toward on. Ruled: the previous reply is the store's newest whatever its session.

## What was built

| Piece | Where | Ring, context |
|---|---|---|
| `opener` (`prompt` or `other`) and `carries` (the launching turns' keys) in the reply body; `tr_noticeid`, `tr_notices`, `tr_chatter`, `tr_opening`, `tr_end`, `tr_last`, `tr_launch`, `reply_carries_max` | `ccd/lib/transcript.jq` | ccd library |
| The reply arm's two fields; `ReplyOpener` | `shared/continuity-reports.ts` | L0, K |
| Their one reader: an absent opener or any word but `prompt` reads `other`; `carries` optional, at most `REPLY_CARRIES_MAX` lowercase entry keys, and given a doubt no key list is read at all | `server/src/continuity/hookReports.ts` | L1, C3 |
| `REPLY_CARRIES_MAX`, `ReplyCarriedRecord`, `replyLinks(…, opener, carried)` (rules 2, 3, 4 and the tie), the separators as escapes, the turn comment's words | `shared/operatorMessages.ts` | L0, C11 |
| `recordReply`: the previous reply newest by id whatever its session; the window from this session's newest reply by id; each carried key looked up among every session's replies, the most private row winning (`measured`, `absent`, `unread`); the row mapper's off-the-record fact fails closed; a counted lost body (`droppedBefore` above zero) reads the previous reply as `unread` | `server/src/operatorModel/store.ts` | L3, C11 |
| The route hands `opener`, `carries` and `droppedBefore` to the store (one line and its continuation, each with the holder's yes) | `server/src/continuity/routes.ts` | L4, C3 |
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
  turn; the key then names a reply the store may not hold, which reads `absent` and falls off. Bounded by fix round 1's
  `launch-walk-stops-at-the-next-prompt`.
- **`launch-walk-stops-at-the-next-prompt`** (review 4320 D1, the coordinator's ruling): the walk from the launch to its first
  `end_turn` stops at a main-thread prompt row, or at an assistant row whose stop reason is neither `tool_use` nor `end_turn` (a
  max-tokens, refusal, stop-sequence or pause-turn ending, which is any stop reason that is neither of those; only max-tokens has a case). Either one means the next `end_turn` is a later turn's, so there is no end and the
  notice raises the doubt. Whether Claude Code fires its Stop after such an ending is unmeasured; the bound costs at most a doubt
  (off) on a launch that did end there. An interrupted launching turn (no Stop, then a prompt) now raises the doubt too, where before
  the next turn's span covered it; both fall off the record.
- **`lost-reply-reads-the-previous-as-unread`** (review 4320 F1, the coordinator's ruling): when the body counts dropped bodies
  before it (`droppedBefore` above zero), the store reads the previous reply as `unread`, so a turn that asks it (rules 3 and 4) is
  off. A prompt turn that names a message still decides by what it names (rule 2); the previous reply is not asked there, lost reply
  or not, as with any off reply before it. The route now hands `droppedBefore` to the store; the parser read it already and nothing
  used it.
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
- Plumbing, no expectation changed (review 4320 A1): the report route's case for a reply naming a message gained `opener: 'prompt'` in
  its body and its message text was reworded (without the field, rule 5 would make the second reply off); every older `replyLinks`
  call in `server/test/sim/replySets.ts` gained the two new arguments `P, []` (a prompt turn carrying nothing, today's meaning); the
  store suite's `recordReply` helper defaults `opener` to `prompt`, `carries` to `[]` and `droppedBefore` to null; the chat door
  suite's direct store call gained `opener`, `carries` and `droppedBefore`; the hook door reports suite's exact-key list gained
  `opener` and `carries`.
- The store's SHAPE B step (g) (the completion round): a key under an older session id read `absent` (off) before point 10 and reads
  its reply's own state (on) now.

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
- **Point 13, what rule 3 costs under full ties.** Step 0's count stands: 70 notice turns among 507 gaps, which are 429 turn openings
  once the 78 rows of one message are set aside (16.3%; review 4320 A4), and under rule 3 each takes the previous reply's state. Measured again for this round (the 40 newest transcripts, the last 4 MiB each, every turn
  the library could read end to end, cut at its own end as the hook saw it at its Stop; shapes only): 324 turns, 81 opened by no
  prompt. Of those 81: 35 carry only the key of the reply just before them, so the previous reply IS the launching reply and rule 3
  changes nothing; 36 carry an earlier turn's key; 10 carry none (a wake, a command); 4 raise the doubt. These groups are indicative
  and overlap: the first three split the key list and the fourth counts the doubt flag, so they sum to 85 against 81 turns (review
  4320 F4 and R3); the bound below does not depend on the sum, and an overlap only lowers the real count. **What the tie alone would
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

## Fix round 1 (review 4320, the coordinator's call 2226)

- **Step 0**: the body does not carry the previous reply's key (answered under "Step 0" above). So only the `droppedBefore` arm is
  built, and the hook is untouched (byte-identical to main).
- **F1** (`store.ts`, `routes.ts`): slug `lost-reply-reads-the-previous-as-unread`. Store case "a lost reply reads the previous reply
  as unread: after a dropped body, a turn that asks the previous reply is off": D (off by its doubt) is lost, then T, a typed
  command's turn with `droppedBefore` 1, reads off; the same with `droppedBefore` 0 or null keeps today's answer (on); a prompt turn
  naming an on message still decides by what it names. Store case "a bad droppedBefore is refused, naming the field". Route case "a
  lost reply through the door".
- **F2** (tests only): three `replyLinks` rows (a notice turn naming an on message with carried replies all on: previous off reads
  off; previous on, or none, reads on; the third row names no message, so it adds nothing for rule 3 but still kills L20) and the store case "SHAPE B with rule 3 (review 4320 F2)" for the second. The review's M1 and
  M2 are L19 and L20 in the set.
- **F3** (tests only): the fail-closed case now goes on after the planted 2. A prompt turn naming an on message and carrying the
  planted reply's key is off (the carried read's `unread` arm). The planted value on the newest reply, then a turn that asks the
  previous reply, is off (the previous read's `unread` arm). The carried read's catch arm stays untested, as the coordinator allowed:
  it answers only a prepared read that throws, which no fixture here makes.
- **F4, A4**: the Step 0 split and the 70-of-507 figure are corrected or marked indicative above; nothing was re-measured live.
- **D1** (`transcript.jq` `tr_end`): slug `launch-walk-stops-at-the-next-prompt`. Library case "a launching turn that ended on
  another stop reason, or a prompt row before the first end_turn, sends the doubt": a max-tokens ending followed by a woken turn,
  and a launch followed by a prompt with no end between.
- **A5**: a second key whose off row is stored first (store SHAPE B step j).
- **K2**: library case "a launching turn whose last row bears no uuid sends the doubt".
- **D3, the other notice readers**:
  - `parseTaskNotification` (`shared/api.ts`) renders a transcript notice for the console (its summary and status, every other
    member as a display field).
  - The transcript parser's notice fact (`server/src/transcript/parse.ts`) reads the task id, status, summary and result.
  - The hook's delegation spool decoder (`note` in `ccd/session-hook.sh`) reads the task id, tool-use id and status from a
    `UserPromptSubmit` payload, not from the transcript, for the delegation journal.

  The library's `tr_noticeid` is the only one that ties a TRANSCRIPT notice to its launching turn's reply key, inside the one library
  that owns the transcript's grammar. Its output feeds only the reply body's `carries`, a fact none of the others holds, so it is no
  second owner (the consolidation catalogue accepts jq and TypeScript readers of one grammar held by pins). Its read is pinned by the
  library's own cases (the head-only read, J5). No parity case feeds the same envelopes to the hook's decoder; that stays advisory.
- **A2**: the two stale sentences are fixed (Step 0's hook bullet; `replySets`' "no reply of this session bears the key").
- **The second push** (call 2242): the first fast run of this round missed nothing in behaviour but went red on typecheck-tests: the
  store suite's direct store call in its refusal step lacked the new required `droppedBefore`. The tests-project type check cannot
  run locally (it is killed for memory in the shared test slice), so only CI could see it. The call now says `droppedBefore: null`,
  and the field stays required in the store input: every caller must say whether bodies were lost.

| Where | Mutant | Before this round (d3838ba2bd) | After |
|---|---|---|---|
| the store, by hand | the `droppedBefore` arm removed | (no arm) | red: the lost-reply case |
| the route, by hand | `droppedBefore` not handed on (null) | (no arm) | red: the lost reply through the door |
| `replyLinks` set | L19 (review M1) a notice turn with carried keys skips the previous reply | survived | killed |
| `replyLinks` set | L20 (review M2) every notice turn with carried keys off | survived | killed |
| the store, by hand | the carried read's `unread` arm removed | green (review F3) | red: the fail-closed case, carried step |
| the store, by hand | the previous read's `unread` arm reads on | green (review F3) | red: the fail-closed case, previous step |
| the store, by hand | only the newest row of a key read | green (review A5) | red: SHAPE B step (j) |
| the library, by hand | J11 the prompt stop removed from `tr_end` | (no arm) | red: "a prompt row before any end" |
| the library, by hand | J12 the stop-reason stop removed from `tr_end` | (no arm) | red: "a max-tokens ending" |
| the library, by hand | J13 the launching row's uuid check removed | green (no case, review K2) | red: the no-uuid case |

## Older builds (review 4320 A3)

- **A server between chat B and this PR, with this PR's hook**: its parser reads named fields only, so it drops `opener` and
  `carries` (and, as now on main, never hands `droppedBefore` on). Shapes A, B and C then record by chat B's rules, which can fall
  toward on. That is main's behaviour today, which this PR improves, and the wire change is additive, as the repository requires.
- **This PR's server with an older hook**: no `opener` reads `other` and no `carries` reads none (rule 5), so its replies fall
  toward off. A hook sends `droppedBefore` only after it dropped a body; an absent one reads as none counted.

## Known limits

- **The tie's window**: a notice whose launching call is outside the 4 MiB window raises the doubt (3 of 144 measured), as does one
  with no `tool-use-id` (4 of 144): those replies fall off the record.
- **A rebind's first notice turn**: the new session's transcript cannot hold the old session's launching turn, so a notice carried
  across a rebind raises the doubt (off).
- **jq 1.6** is still untested on this box (only 1.8.1); the new functions use none of the builtins the module forbids.
- **The opener's chatter list is measured, not total**: a row shape Claude Code adds later that is neither a prompt nor chatter makes
  the turn `other`, the safe side.
- **`one-lost-reply-without-a-signal`** (review 4320 F1): a body the server refuses for good (a permanent 4xx) is dropped without
  a count, and the hook does not send the previous reply's key, so the next reply reads the store's newest row as its previous one.
  A reply off only by its doubt, a carried off key or its opener can then be followed by an on reply that asks the previous reply.
  Only a spool overflow is counted (`droppedBefore`). This includes a count an earlier overflow put on the refused body: it
  is lost with that body.
- **A name only an absorbed row supplies** (review 4320 D2, pre-existing): a prompt turn whose only named message comes from a
  message absorbed mid-turn decides under rule 2, so a bare prompt turn can be stored on after an off reply.
- **A notice beside a tool result in one row** (review 4320 C5): a user row that holds a tool result and a notice as text is skipped
  with the row, so that notice is not tied. No transcript measured shows such a row.

## Corrected on the programme's ledger PR after review 4345 (2026-11-29)

The second review (round 2, narrow, at cb6b81d9bb) found nothing that held the landing (call 2258). These wording points
are corrected here:

- F1: the known limit `one-lost-reply-without-a-signal` now says a count an earlier overflow put on a refused body is lost with it.
- F3: the stop-reason bound names pause-turn too and says it is any stop reason that is neither `tool_use` nor `end_turn`, and that
  only max-tokens has a case.
- F4: "two `replyLinks` rows" is three; the third names no message, adds nothing for rule 3 and still kills L20.
- F2 is a test title (`server/test/operator-model-replies.test.ts`, "writing nothing" with no row-count check): code, not edited
  here, not folded.
