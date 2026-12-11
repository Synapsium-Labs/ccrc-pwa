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

The re-read runs in the same turn of the session's queue as the call, after the act's reads and claim (taken under the
serialiser and the queue). It reads the generation and the claim again, and refuses the call when:
- the generation is no longer live (a retire, a rebind's old body, a failed or cancelled pending body);
- the generation is not the one the claim was made on: a different identity or term (a go-live's restamp), or a state,
  episode or try that moved (the lane's own invariant, checked so a future second writer cannot slip past it);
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
   holder takes them in, so the split adds no lock-order inversion. This is new: they ran on neither before (section 1). It
   is synchronous store work, no I/O.
2. **The pre-call re-read and the call**, in ONE turn of the session's queue (`RenewTurns.call`), behind the serialiser only
   when `renewCallHoldsSerialiser(role)` (L1, `renewalPreCall.ts`) answers true, which it does for the Overlord alone. In that
   turn, just before the call, the act reads its generation (`reread`) and this episode's claims (`renewCallsOf`) again, and
   `preCallVerdict` (L1) rules. A refusal makes no call, answers the claim `refused` (`renew`'s own word for "nothing was
   touched", so the claim row never reads as a call whose answer was lost), feeds nothing to the machine, logs `try <n> not
   made: <why>`, and counts `skipped` (the generation gone or moved, or the claim not this try's) or `failed` (a read that
   could not be made), as the act's other refusals count.

Unchanged: the receipt read (try 2 on) and the Overlord's `beforeRenew` stay where they were, before the claim. `beforeRenew`
keeps its own turn of the serialiser: it writes the body's route fields (class, set, account order), which the designation's
Settings doors and rebind write too, under the serialiser, so it needs the mutex to stay one writer at a time with them.
The after-call `reread` stays. The act's answers to the lane are as before, apart from the refusal above. Local mode's call is
still unbounded. No schema, store, wire or `FLEET_PROTO` change; the store's members are the act's `Pick` plus `renewCallsOf`,
which the store already had.

`renewalHostOf` no longer takes the serialiser and no longer passes `ccdSessionHost` an `around`: the act calls `renew` inside
its own turn, and the session's queue is not re-entrant. Its one other caller, `server.ts`'s designation host, passed `null`
and never calls `renew`. `ccdSessionHost`'s optional `around` stays, unused by the server, its comment saying so
(`consolidationCensus.ts` pins that call line).

**What a door now waits on while a renew call hangs:** for a coordinator's renewal, nothing of the renewal's (only its claim
and seal, a synchronous turn taken before the call); for the Overlord's, the call, as before.

## 3. The tests

`server/test/continuity-renewal-call-off-serialiser.test.ts`: the real wiring (`renewalActsOf` over `ccdSessionHost`), the
real coordination serialiser (`registerCoordRoutes`' handle, the mutex the runs doors take), a real `KeyedQueue`, a real
coord.db and the fake time ports. The ccd call is a promise held open until the test answers it, so a hang involves no
timer.

| Case | What it pins | Today's code |
|---|---|---|
| a runs door that takes the coordination mutex completes while a coordinator's renew call hangs | the motivating case: `POST /api/runs` answers while ccd runs | red: the door waits behind the call |
| the coordinator's call is made on the session's queue and off the serialiser | where the call runs | red: on both |
| the coordinator's claim and seal run on the serialiser and the session's queue | step 1 | red: on neither |
| control (the ruling on T1): the Overlord's renew call still holds the serialiser, so a runs door waits for it | the split | green |
| a coordinator / an overlord generation retired while the act waited for the serialiser is not renewed, and its claim records refused | the pre-call re-read against a door on the serialiser (retire's own writer, `endOverlordGeneration`) | red, both: the call is made |
| a coordinator generation moved by a task queued on its session during the act's claim is not renewed | the re-read sees what ran on the queue between the claim and the call | red: the call is made |
| a generation that cannot be read in the call's turn is not renewed, and the act counts it failed | unread is never "unchanged" | (added with the change) |
| control: an unmoved generation is renewed, its claim answered started | the go path | green |
| the call's two rules (L1): one row per role, one per verdict | `renewCallHoldsSerialiser`, `preCallVerdict` | (added with the change) |

Measured on today's code (the tests committed before the change): 6 red, 2 green, each red on the assertion its row names.

One existing case changed, in its own commit: `continuity-renewal-acts.test.ts`'s wave 358 case "an unreadable store at
the renew answer's feed …" blinded the generations read for the whole act and expected the call to be made. A store
unreadable just before the call now makes no call, so the case blinds the store only once the call is made, and still pins
what it was written for, the feed after the call.

Wave 359's suite (`continuity-renewal-hung-act.test.ts`) drives `runRenewalActs` with no turns and stays green unedited: the
lane's hold does not change.

## 4. The mutants (T4)

Each made by hand in the source, the new suite run against it, then put back (the suite green again after each):

| Mutant | Where | Red |
|---|---|---|
| The call back under the serialiser (`call` always takes both) | `renewalWiring.ts#renewalActsOf` | 2: the runs door while a coordinator's call hangs; the coordinator's call off the serialiser |
| The pre-call re-read dropped (its refusal never taken) | `renewalActs.ts#renew` | 4: both retired-generation cases, the task queued during the claim, the unreadable generation |
| The Overlord's call off the serialiser too (the ruling's mutant for the Overlord arm) | `renewalPreCall.ts#renewCallHoldsSerialiser` | 2: the Overlord control, the per-role table |

## 5. Departures and rulings

- **The Overlord's call keeps the serialiser** (one deviation entry, for the ledger PR to define). The brief says the renew
  call runs on the session's queue only. T1 found the argument does not hold for the Overlord, and the coordinator ruled the
  split by role (sections 1 and 2). The wave-done mail names the issued number for this entry. It is not written here: an
  issued number above the plans' defined high-water reds `deviation-refs.test.ts`, and a placeholder reds `dtbd.test.ts`.
- **One census entry:** `preCallVerdict` compares the re-read generation row's session with the one the act read, which the
  run/session census (`runSessionCensus.ts`) counts as a site; it gets a `NOT_BINDING_SITES` entry with its reason, as the
  other continuity generation sites have. No run is read.
- **A correction to the brief:** it says the act's reads and claim run under the serialiser and the queue "as today". They
  ran under neither; only the call did. This wave adds that turn (section 2, step 1), as the brief's T3 asks.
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
  call's own turn refuses a generation gone, moved, or unreadable, and a claim not this try's. One deviation entry, the
  Overlord split (section 5). Follow-up: the designation's body acts take the body's queue, then the Overlord comes off too.
- Spec (§3.3.11, the renewal act): "The renewal's `ccd hibernate --roll --fresh` call holds the session's queue and, for the
  Overlord only, the coordination serialiser. Its claim and seal run on both, before the call; just before the call, in the
  same turn of the queue, the act reads its generation and its claim again and makes no call, answering the claim `refused`,
  when either has changed or cannot be read."

## 8. Tests run

All through `ccrc test --`:
- The new suite: 22 of 22 green (6 red and 2 green on today's code, measured before the change).
- 96 files in one run: every suite that imports the renewal acts, its wiring or the ccd host (among them wave 359's
  `continuity-renewal-hung-act`, unedited, and `continuity-renewal-acts`), `sim/generation-day`, every `single-definition`
  file and every `rings` file. 95 green; the one red was the wave 358 case described in section 3, green after its change.
- `anchors`, `citations` and `deviation-refs`: green.
- The server typecheck (`tsc --noEmit -p tsconfig.json`): clean. The tests' typecheck (`tsc --noEmit -p
  test/tsconfig.tests.json`): clean for every server file; its only errors are eight in the agent package's sources, which
  cannot find `ws` because the agent's dependencies are not installed in this checkout. `typecheck-tests.test.ts` itself could not run here: neither the test box's checkout nor this
  one has the pwa package's compiler installed. CI runs it.
