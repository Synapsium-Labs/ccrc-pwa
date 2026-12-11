# Wave 360, the renewal's call off the coordination serialiser

Programme `overlord`, wave 360, ticket `renewal-call-off-serialiser`. This wave builds option D of wave 359's task note
(`renewal-hung-act-deadline.md`, section 4 D): the renewal's `renew` call leaves the coordination serialiser, as the
automatic roll's call did (D-7541, D-7552). Wave 359's measurement is #4720.

## 1. The argument (T1)

### What the act does today

`renewalActs.ts#renew` runs, in order: the receipt read (try 2 on); for the Overlord only, `beforeRenew`, the write-set step,
which takes the serialiser for itself and leaves it; the claim row (`claimRenewCall`); the seal (`putCheckpoint`); then the
call, through `renewalHostOf`'s `around`, as `serial(() => queue.run(id, call))`; then the answer on the claim, the answer's
acts, the after-call `reread`, and the step. The receipt, the claim and the seal are synchronous store work, and they run
on **neither** the serialiser nor the session's queue today: only the call does. So a door that takes the serialiser can
already run between the claim and the call (while the act waits for the serialiser), and the serialiser does not keep the
act's reads and its call together today. What it does do is keep every other holder of the mutex out **while the call
runs**. That is the property this wave gives up, so the argument is about who that excludes.

### What can a door change between the read and the call, and during the call?

Two kinds of state matter to the call: the generation and its claim (the store), and the session's process (the box).

**The generation.** The generations lane is the writer of `continuity_generations` and of `continuity_renew_calls`, and
its flight is single (`flight: 'skip'`, no `staleAfterMs`), so no second pass runs while the act does. The one writer
outside the lane is the Overlord's designation store, on the serialiser:
- `endOverlordGeneration` ends a body's live generation `retired`: retire, a rebind's old body, a failed or cancelled
  pending body (`overlordDesignationStore.ts`);
- `restampOverlordGeneration` moves a body's live generation to identity `overlord` and the raised term: designate's and
  rebind's go-live.

No door writes a coordinator's generation, and no door writes a claim row.

**The session's process.** Who acts on the renewed session's pane or unit, and on which lock:

| Actor | Lock today | Excluded from the call today | After the change |
|---|---|---|---|
| Sends: mail delivery, the first prompt, the operator's prompt, the asks | session queue | yes, by the queue | yes, by the queue |
| Swap (`POST /api/sessions/:id/swap`) | session queue | yes, by the queue | yes, by the queue |
| The automatic roll's call (D-7541) | session queue | yes, by the queue | yes, by the queue |
| The stop-done and hibernation lanes' acts, deps-shed | serialiser and queue | yes | yes, by the queue |
| Session stop door (its ccd `stop`) | neither (its claim decision only is on the serialiser) | **no** | no (unchanged) |
| Session archive door (its `ws-archive`, `stop`) | neither (its abandon decision only is on the serialiser) | **no** | no (unchanged) |
| Dead-coordinator and dead-dispatch sweeps (`withSweepAbandon`) | serialiser | yes | no: they can run mid-call |
| Overlord designation doors: retire (owed-stop drain, `ccd stop`), rebind (the old body's stop), restart (`restartBody`: owed stops, `ensure`, `keep-awake`), and the Settings writes of the set (`ccd route --set`) | serialiser only (`overlordBody.ts` takes no session queue) | yes, by the serialiser | **no: they can run mid-call** |
| The Overlord attempt action and start lane pass | serialiser | yes | yes: they run in the same lane flight, after the acts |

### Which of those does the pre-call re-read catch?

The re-read runs in the same turn of the session's queue as the call, after the act's claim and seal (taken under the
serialiser and the queue). It reads the generation row and the claim rows again, nothing else, and holds the call when:
- the generation is no longer live (a retire, a rebind's old body, a failed or cancelled pending body);
- the generation is not the one the claim was made on: a different id, identity or session (a go-live's restamp moves the
  identity; the rule does not compare the term, which no target carries, and a restamp of an already-`overlord` row that
  raises only the term is not seen), or a state, episode or try that moved (the lane's own invariant, checked so a future
  second writer cannot slip past it);
- the claim row is not this try's, unanswered;
- the store cannot be read (unmeasured, never "unchanged").

It catches every generation change a door makes **before the call starts**. It does not catch one made **while the call
runs**: that is the after-call `reread`'s, which already refuses to feed an answer to a generation that moved on. Neither
read can see a process-level act by another holder: that is what the session queue and ccd's own re-measure at the act
(`cmd_hibernate`'s `session-busy` refusal) are for.

### What does the claim row already make idempotent?

The claim (`continuity_renew_calls`, keyed `(generation, episode, try)`, `INSERT OR IGNORE`) is taken before the call, so no
second pass and no restart makes the same try twice; a try whose answer was lost is never repeated (the next try reads the
receipt first). That is unchanged: the claim still precedes the call, now under the serialiser and the queue, and the
re-read checks it again in the call's own turn.

### The dead-coordinator sweep mid-call

A renewal is `ccd hibernate --roll --fresh`, the roll's verb in a mode. It journals one deliberate `hibernate` row before it
unsupervises, and `DEAD_COORDINATOR_DELIBERATE_ACTS` names `hibernate`, so the sweep reads a coordinator mid-renewal as a
deliberate sleep, never a crash, exactly as it reads one mid-roll since D-7541. Nothing new here.

### Where the argument holds, and where it does not

**It holds for every role but the Overlord.** For a coordinator (and any other renewed role), every holder that acts on its
process is either on the session queue, which the call keeps, or was never excluded (the stop and archive doors); no door
writes its generation; and the sweeps read the renewal as deliberate. Taking the call off the serialiser adds no
interleaving that today's serialiser prevents.

**It does not hold for the Overlord.** The designation doors act on the Overlord's body under the serialiser only. Today
they cannot run while the Overlord's renew call runs. After the change they can:
- **Retire** ends the body's generation and stops the body. If it lands during the call, the pre-call re-read has already
  passed, ccd's roll and ccd's stop race on one session, and the roll's wake can start a fresh conversation on a body the
  retire just stopped. The after-call re-read then sees the generation gone and feeds nothing, but nothing stops the body
  again: the owed-stop drain only carries stops that failed.
- **Rebind** stops the old body the same way.
- **Restart** runs `ensure` and `keep-awake` on the body while ccd rolls it.

This is the question put to the coordinator before any code (section 5). The ruling (call 4909): split by role. The
Overlord's call keeps the serialiser, because a race that can wake a retired body is not acceptable; every other role's call
comes off it. Moving the designation doors onto the body's queue is a lock-order change and a design call of its own, not
built here.

## 2. The change (T3)

`renewalActs.ts#renew` now takes two turns, built by the wiring (`renewalWiring.ts#renewalActsOf`, the `RenewTurns` port the
act declares) from the coordination serialiser and the session's queue:

1. **The claim and the seal**, on the serialiser and then the session's queue (`RenewTurns.locked`), the order every other
   holder takes them in (the sleep lanes, the deps-shed pass), so the split adds no lock-order inversion; the order is pinned
   (section 3). This is new: they ran on neither before (section 1). It is synchronous store work, no I/O.
2. **The pre-call re-read and the call**, in ONE turn of the session's queue (`RenewTurns.call`), behind the serialiser only
   when `renewCallHoldsSerialiser(role)` (L1, `renewalPreCall.ts`) answers true, which it does for the Overlord alone. In that
   turn, just before the call, the act reads its generation (`reread`) and this episode's claims (`renewCallsOf`) again, and
   `preCallVerdict` (L1) rules. It re-reads those two rows and nothing else: unlike the roll's re-ask, which reads the
   session's own state, a send queued between the turns is left to ccd's own `session-busy` refusal.

**A held call** (fix round 1, F1, by the coordinator's ruling (a)) makes no call and logs `try <n> not made: <why>`. Its claim
is answered `refused` (`heldCallAnswer`, L1, with the reason `held before the call: <why>`): `renew`'s own word for "nothing
was touched", so the claim row does not read as a call whose answer was lost. Since this wave the word also covers "held
before the call, no call made" (F5); both are fed the same way, and the schema's comment says so. A failed write of that
answer is logged and counted `failed` (F4): for a hold that is not fed (below), the claim then stays unanswered, and its
clearing deadline reads it as a lost answer, as it would any; for a fed hold whose feed steps the generation to the next
try, the lane reads only that next try's unanswered claim, so this one is never read as a lost answer (review 5732, F4). Then, when `heldCallFeeds` (L1) says so, the try is fed to the machine as a ccd refusal is
(`host-failed`, before the first half), keyed to the held try: the feed reads the generation again and steps only the same
live try (`clearing`, its episode, its try), the after-call feed's own test. So a hold costs the try no more than a ccd
refusal does: try 1 goes back, and try 2 on retries at once with the next try. Offered to the feed: a call held because the
generation or the claim could not be read, or because the row moved (a go-live restamp of the same body, F6, is retried this
way). The feed then decides on its own re-read, made a moment later in the same act (fix round 2, F2): a row that is still
the same live try takes the event; a row now on another try, in another episode or out of `clearing` takes nothing (logged
`the generation moved on`); and if the store is still unreadable at that second read, nothing is fed, the act logs `the
generation could not be read` and counts `failed`, and the try, its claim answered `refused` so no pass owes it again, waits
for the clearing deadline: back on try 1, degraded on try 2 and later (the half is taken). That is the same outcome a ccd
refusal gets when the store goes away during its feed. Never offered: a generation gone from the live rows (retired, ended),
and a claim that is not this try's unanswered one. The act counts one per held call: `failed` when a read or a write failed
on the way (the pre-call read, the claim answer, the feed's re-read or its step), else `skipped`. That is what the lane
sees, and it differs from the pre-wave act only for a call that would otherwise have been made on a moved or unreadable row.

**What the claim turn does not re-read (F8).** The claim turn reads nothing again before it writes, so a generation a door
ended while the act waited for the serialiser still gets its claim row and its checkpoint, written onto the ended row; the
pre-call re-read then holds the call, and nothing is fed. Before this wave the seal ran before any wait, so this is a change
of order, not new data. The claim's `at` is now stamped after the wait for the serialiser: a lost answer's stamp can fall
later than before, and once it falls past the clearing deadline the feed's `beforeDeadline` filter drops that lost-answer
event, so on try 1 the deadline then reads the half as not taken and goes back, where an earlier stamp would have degraded
(from try 2 on the half is already taken, and the deadline degrades either way).

Unchanged: the receipt read (try 2 on) and the Overlord's `beforeRenew` stay where they were, before the claim. The receipt
read runs under neither lock (F10), as before: the brief's "reads under the serialiser and the queue" holds for the claim's
turn and the pre-call re-read, not for it. `beforeRenew` keeps its own turn of the serialiser: it writes the body's route
fields (class, set, account order), which the designation's Settings doors and rebind write too, under the serialiser, so it
needs the mutex to stay one writer at a time with them. The after-call `reread` stays. Local mode's call is still unbounded.
No schema, store, wire or `FLEET_PROTO` change; the store's members are the act's `Pick` plus `renewCallsOf`, which the store
already had.

`renewalHostOf` no longer takes the serialiser and no longer passes `ccdSessionHost` an `around`: the act calls `renew` inside
its own turn, and the session's queue is not re-entrant. Its one other caller, `server.ts`'s designation host, passed `null`
and never calls `renew`. `ccdSessionHost`'s optional `around` stays, unused by the server: it is kept for its own test
(`continuity-ccd-session-host.test.ts`) and the consolidation census's pin of the call line, and its comment says so (F10).

**What a door now waits on while a renew call hangs (F7):** for a coordinator whose queue is free, and for doors that do not
act on the same session, nothing of the renewal's: only its claim and seal, a synchronous turn taken before the call. The
claim's turn holds the serialiser while it waits for the session's queue, which a swap's or the roll's ccd call can hold for
up to 300 s; and a holder that takes the serialiser and then the same session's queue (the sleep lanes, deps-shed) holds the
serialiser while it waits for the renewal's call turn. Neither is worse than before the change, when the call waited the
same way. For the Overlord's renewal a door waits on the call, as before.

## 3. The tests

`server/test/continuity-renewal-call-off-serialiser.test.ts`: the real wiring (`renewalActsOf` over `ccdSessionHost`), the
real coordination serialiser (`registerCoordRoutes`' handle, the mutex the runs doors take), a real `KeyedQueue`, a real
coord.db and the fake time ports. The ccd call is a promise held open until the test answers it, so a hang involves no
timer.

| Case | What it pins | Today's code |
|---|---|---|
| a runs door that takes the coordination mutex completes while a coordinator's renew call hangs | the motivating case: `POST /api/runs` answers while ccd runs | red: the door waits behind the call |
| the coordinator's call is made on the session's queue and off the serialiser | where the call runs | red: on both |
| the coordinator's claim and seal run on the serialiser and the session's queue, the serialiser taken first | step 1, and its lock order (F3: the world records the order the locks were taken in) | red: on neither |
| control (the ruling on T1): the Overlord's renew call still holds the serialiser, so a runs door waits for it | the split, and the Overlord call turn's lock order (F3) | green |
| control (F9): a designated Overlord's generation keeps the serialiser by its stored role | the split read off the stored row's role through the lane's `targetOf`, not an overridden target | (fix round 1) |
| a coordinator / an overlord generation retired while the act waited for the serialiser is not renewed, and its claim records refused | the pre-call re-read against a door on the serialiser (retire's own writer, `endOverlordGeneration`); nothing fed to the ended row (F1); its checkpoint written onto the ended row (F8) | red, both: the call is made |
| a coordinator generation moved by a task queued on its session between the claim's turn and the call's is not renewed | the re-read is in the call's own turn (F2: the task is queued after the claim's turn ends, just before the call's turn is queued) | red: the call is made (as first written, queued during the claim) |
| a generation that cannot be read in the call's turn is not renewed, and the act counts it failed | unread is never "unchanged"; and (fix round 2, F2) with the feed's re-read unreadable too, nothing is fed: the generation stays on try 1, no try is owed, and its deadline goes back | (added with the change) |
| F1: a one-off unreadable store on try 2 holds the call and the try is retried at once, not degraded | ruling (a): the held try is fed as a ccd refusal; try 3 owed | (fix round 1) |
| F1 and F6: a go-live restamp of the same body between the turns holds try 2, and the try is retried at once | an identity-only restamp costs no try | (fix round 1) |
| F4: a held call whose claim answer cannot be written is counted failed and logged | the answer write's result is read | (fix round 1) |
| F1 (round 2): a held try 2 whose generation moved to another try / to a new episode / to a state other than clearing between the turns is not fed (three cases) | the held feed's three keys, each alone: no step written, the generation as the task left it, `skipped`, and the log line `the generation moved on`. Another try is a real machine step (another try's failure); no writer moves only the episode or only the state today, so a direct update stands in for one | (fix round 2) |
| F1 (round 2): a held try whose feed cannot write its step is counted failed and logged | the feed's `unwritten` arm in the held count | (fix round 2) |
| F1 (round 2): a held `moved` try whose feed re-read cannot read the generation is counted failed, nothing fed | the feed's `unread` arm in the held count | (fix round 2) |
| control: an unmoved generation is renewed, its claim answered started | the go path | green |
| the call's rules (L1): one row per role, one per verdict, which held calls are fed, the held answer | `renewCallHoldsSerialiser`, `preCallVerdict`, `heldCallFeeds`, `heldCallAnswer` | (added with the change and in fix round 1) |

Measured on the pre-wave code (the tests committed before the change): 6 red, 2 green, each red on the assertion its row names.
The Overlord cases override the planned target's role, except the F9 control, which designates the session first so the
lane mints its generation as the Overlord's. The coordinator cases end the generation with `endOverlordGeneration`, which no
production code runs on a coordinator: it stands in for a second writer.

One existing case changed, in its own commit: `continuity-renewal-acts.test.ts`'s wave 358 case "an unreadable store at
the renew answer's feed …" blinded the generations read for the whole act and expected the call to be made. A store
unreadable just before the call now makes no call, so the case blinds the store only once the call is made, and still pins
what it was written for, the feed after the call.

Wave 359's suite (`continuity-renewal-hung-act.test.ts`) drives `runRenewalActs` with no turns and stays green unedited: the
lane's hold does not change.

## 4. The mutants (T4)

Each made by hand in the source, the new suite run against it, then put back (the suite green again after each). The first
two rows were measured again in fix round 2, on its 33 cases (they read 2 and 4 when first measured, on the first round's
cases), and review 5732 measured fix round 1's F2 and F1 rows again on the same 33 cases (they read 3 and 2 on fix round 1's
28 cases, whose names the rows keep; fix round 2's new cases reach the held path too):

| Mutant | Where | Red |
|---|---|---|
| The call back under the serialiser (`call` always takes both) | `renewalWiring.ts#renewalActsOf` | 3: the runs door while a coordinator's call hangs; the coordinator's call off the serialiser; the claim and seal case, which also checks the call held the queue alone |
| The pre-call re-read dropped (its refusal never taken) | `renewalActs.ts#renew` | 12: every held case (both retired-generation cases, the task queued between the turns, the unreadable generation, the unreadable store on try 2, the restamp, the F4 case, and fix round 2's five) |
| The Overlord's call off the serialiser too (the ruling's mutant for the Overlord arm) | `renewalPreCall.ts#renewCallHoldsSerialiser` | 2 before fix round 1: the Overlord control, the per-role table; 3 after it, with the F9 control |
| Fix round 1, F2: the verdict computed before `turns.call`, outside the call's turn | `renewalActs.ts#renew` | 8 of the final 33 (review 5732); on fix round 1's 28, 3: the task queued between the turns, the restamp between the turns, the F4 case |
| Fix round 1, F3: both turns' locks inverted, the queue taken before the serialiser | `renewalWiring.ts#renewalActsOf` | 3: the claim turn's order, the Overlord control, the F9 control |
| Fix round 1, F1: a held try never fed (the act as first built) | `renewalActs.ts#renew` | 8 of the final 33 (review 5732); on fix round 1's 28, 2: the one-off unreadable store on try 2, the restamp between the turns |
| Fix round 1, F4: the held answer write's result not counted | `renewalActs.ts#renew` | 1: the F4 case |
| Fix round 2, F1: the feed's try key dropped | `renewalActs.ts#feedAnswer` | 1: the generation moved to another try (it is fed, and steps to try 4) |
| Fix round 2, F1: the feed's episode key dropped | `renewalActs.ts#feedAnswer` | 1: the generation moved to a new episode (it is fed, and steps to try 3) |
| Fix round 2, F1: the feed's state key dropped | `renewalActs.ts#feedAnswer` | 1: the generation moved out of clearing, on its log line only. Outside `clearing` the machine takes no step on any event `renewAnswerEvent` gives, so without the key nothing is written either: the key is a second guard, and its one observable difference is the line `the generation moved on` |
| Fix round 2, F1: the feed's `unread` not counted on the held path | `renewalActs.ts#renew` | 1: the held `moved` try whose feed re-read cannot read the generation |
| Fix round 2, F1: the feed's `unwritten` not counted on the held path | `renewalActs.ts#renew` | 1: the held try whose feed cannot write its step |
| Review 5732, F3: the act-level gate forced true (`heldCallFeeds(turn.held) \|\| true`) | `renewalActs.ts#renew` | 0 of the 141 renewal tests: it survives. The rule is pinned by the L1 table (`heldCallFeeds`), not by its call site; for a `gone` hold it is an equivalent mutant (the feed's re-read finds no live row), and no case reaches a `claim` hold. A known limit (section 5) |

## 5. Departures and rulings

- **The Overlord's call keeps the serialiser** (D-9560). The brief says the renew
  call runs on the session's queue only. T1 found the argument does not hold for the Overlord, and the coordinator ruled the
  split by role (sections 1 and 2; call 4909). The wave could not write its number: an issued number above the plans'
  defined high-water reds `deviation-refs.test.ts`, and a placeholder reds `dtbd.test.ts`. The coordinator's ledger pull
  request defines it in `docs/superpowers/plans/2026-12-11-overlord-renewal-call-departures.md` (call 4910).
- **One census entry:** `preCallVerdict` compares the re-read generation row's session with the one the act read, which the
  run/session census (`runSessionCensus.ts`) counts as a site; it gets a `NOT_BINDING_SITES` entry with its reason, as the
  other continuity generation sites have. No run is read.
- **A correction to the brief:** it says the act's reads and claim run under the serialiser and the queue "as today". They
  ran under neither; only the call did. This wave adds that turn (section 2, step 1), as the brief's T3 asks. The try-2
  receipt read still runs under neither (F10).
- **Fix round 1's ruling on F1 (call 4913), option (a):** a held call is fed as a ccd refusal is, keyed to the held try,
  never to a generation gone from the live rows. Not (b), leaving the claim for a retry: an unanswered claim is exactly
  what the deadline reads as a lost answer. Not (c), accepting the deadline: a one-off read blip would degrade a generation
  and raise an operator item. A claim that is not this try's unanswered one is not fed either: that try's answer is not this
  act's to give (my reading of the ruling, which names the unread and moved cases).
- **The word `refused` (F5)** now also answers a try held before the call; both are fed alike, so no new word. The schema's
  comment on `continuity_renew_calls` (a comment beside migration 79, its SQL unchanged) and `heldCallAnswer` say so, and the
  word is chosen in L1.
- **Known limits, accepted at review** (review 5732, round 3 of 3; the coordinator's call 4921, big). F1: the claim's
  `at` is now stamped after the wait for the serialiser (section 2, F8), so on try 1 a lost answer whose stamp falls past
  the clearing deadline is read as the half not taken, and the generation goes back where it would have degraded. That is
  the safe direction, and it needs a serialiser wait that spans the deadline; no case sets a stamp past the deadline. F3:
  the act-level `heldCallFeeds` call site is pinned by no case (section 4); the L1 table pins the rule. One case for each
  is owed (ticket `renewal-call-off-serialiser-cases`). F2's counts (section 4) and F4's clause (section 2) were
  corrected on the coordinator's ledger pull request.
- **A slip:** one edit to the new test file (the `retireGeneration` helper) was made with a script rather than the file
  tools. Every other edit used the file tools.

## 6. What it leaves for A and B

- **The lane's hold is unchanged.** The flight still awaits the call (300 s usually, 305 s at worst over the agent link,
  unbounded locally), so every deadline judged after it is as late as wave 359 measured. Options A (judge deadlines apart
  from the acts) and B (a tighter bound for the call) still address that, once the live renew durations are read.
- **The serialiser wait moves, it does not vanish.** The act still queues on the serialiser for its claim-and-seal turn, behind
  whatever chain holds it (a dispatch, the Overlord's Start doors), so the call can still start late; but nothing waits on
  the call itself. The session's queue still serialises the call with that session's sends, swap and roll.
- **Known limit: the Overlord's renewal still stalls the mutex doors** for its call, up to the runner's 300 s (305 s at worst),
  so a coordinator's runs or landing write queued behind it can still time out at the 30 s client cap. It stays because of
  the race section 1 found: with the Overlord's call off the serialiser, a Retire that lands mid-call ends the generation
  and stops the body while ccd rolls it, the roll's wake can start a fresh conversation on that retired body, and no owed
  stop undoes it (the drain carries only stops that failed). Rebind's stop of the old body and Restart's `ensure` race the
  same way.
- **Proposed follow-up, for the coordinator's ledger PR** (a design call of its own, as the ruling says): the designation's
  acts on a body (`overlordBody.ts`: stop, ensure, keep-awake, route writes) take that body's session queue inside the
  serialiser, the order the stop-done lane takes them in, so the queue, not the serialiser, keeps them out of the body's
  renew call. Then `renewCallHoldsSerialiser` answers false for the Overlord too, and this suite's Overlord control flips.

## 7. For the ledger and the spec

- Ledger: wave 360 built option D, split by role by the coordinator's ruling: the renewal's call runs on the session's queue
  only, except the Overlord's, which keeps the serialiser; the claim and seal take one turn of both; a pre-call re-read in the
  call's own turn holds a generation gone, moved, or unreadable, and a claim not this try's; a held try moved or unreadable
  is fed as a ccd refusal, keyed to that try (fix round 1, ruling (a)). D-9560, the Overlord split (section 5).
  Follow-up: the designation's body acts take the body's queue, then the Overlord comes off too.
- Spec (§3.3.11, the renewal act): "The renewal's `ccd hibernate --roll --fresh` call holds the session's queue and, for the
  Overlord only, the coordination serialiser. Its claim and seal run on both, serialiser first, before the call; just before
  the call, in the same turn of the queue, the act reads its generation and its claim again and makes no call when either
  has changed or cannot be read. It answers the claim `refused` and, unless the generation is gone or the claim is not
  this try's, feeds that try the event a ccd refusal gives, so the try is retried as after a refusal."

## 8. Tests run

Fix round 2 (tests and this note only; no source change: every new case was green on the code as it stood, and each mutant
of section 4's fix round 2 rows red), all through `ccrc test --`:
- The new suite: 33 of 33 green; the seven mutants measured this round, each red as its row says and the suite green again
  after it.
- 159 files in one run, 4676 tests green (4 skipped): every `continuity-*` file (wave 359's suite unedited among them),
  `sim/generation-day`, every `single-definition` and `rings` file, `run-session-census`, `consolidation-census`, `dtbd`,
  `deviation-refs` (after `git fetch origin main`), `anchors`, `citations`, `growth-check`, `growth-caps` and `ownership`.
  Two `single-definition` cases (`advance-switches`, `relay-callers`) timed out at 20 s in that run, which fell back to
  this box under load; both files are whole-tree scans this round does not touch, and both ran green alone (64 of 64).
- The tests' typecheck: clean for every server file; its only errors are the agent package's eight, as before.

Fix round 1, all through `ccrc test --`:
- The new suite: 28 of 28 green; the mutants of section 4, each red as its row says and the suite green again after it.
- 158 files in one run, 4671 tests green (4 skipped): every `continuity-*` file (wave 359's `continuity-renewal-hung-act`
  unedited among them), `sim/generation-day`, every `single-definition` and `rings` file, `run-session-census`,
  `consolidation-census`, `dtbd`, `deviation-refs` (after `git fetch origin main`), `anchors`, `citations`, `growth-check`,
  `growth-caps` and `ownership`.
- The server typecheck: clean. The tests' typecheck: clean for every server file; its only errors are the agent package's
  eight (`ws` not installed in this checkout).

The first round, all through `ccrc test --`:
- The new suite: 22 of 22 green (6 red and 2 green on today's code, measured before the change).
- 96 files in one run: every suite that imports the renewal acts, its wiring or the ccd host (among them wave 359's
  `continuity-renewal-hung-act`, unedited, and `continuity-renewal-acts`), `sim/generation-day`, every `single-definition`
  file and every `rings` file. 95 green; the one red was the wave 358 case described in section 3, green after its change.
- `anchors`, `citations` and `deviation-refs`: green.
- The server typecheck (`tsc --noEmit -p tsconfig.json`): clean. The tests' typecheck (`tsc --noEmit -p
  test/tsconfig.tests.json`): clean for every server file; its only errors are eight in the agent package's sources, which
  cannot find `ws` because the agent's dependencies are not installed in this checkout. `typecheck-tests.test.ts` itself could not run here: neither the test box's checkout nor this
  one has the pwa package's compiler installed. CI runs it.
