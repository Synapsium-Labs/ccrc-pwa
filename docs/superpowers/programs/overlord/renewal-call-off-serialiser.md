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

This is the question put to the coordinator before any code (section 5).
