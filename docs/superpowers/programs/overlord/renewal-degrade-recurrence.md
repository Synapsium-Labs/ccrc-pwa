# Renewal degrade recurrence (overlord wave 356)

**Task note** · 2026-12-08 · for the coordinator to fold into the programme ledger. Spec: `2026-11-09-overlord-design.md`
§3.3.11, Table 3.3.11a (updated in this PR).

## In short

Renewals kept degrading on a build that already carried #4533 and #4546. Three degraded generations were read back from
the fleet box's records. Two had the same cause: a start nobody renewed was minted at `carded` with no first prompt, so
the only line that sent the session to its card was the re-nudge, a lane period before the 45 s deadline. The third was a
renewal whose `renew` answer was lost while the fleet box updated itself: the machine counts a lost answer as "after the
first half", so the clearing deadline degraded a generation whose conversation never ended. A fourth item was a re-raise
that #4533 already prevents.

This PR fixes both causes and adds the late-proof edge the coordinator asked for: a degraded generation that reads its
current card and passes a start round leaves `degraded` through one edge, and the lane settles its open renewal item with
the proof in the item's note.

## 1. What the records showed

Times are UTC. The sessions are named here by role only.

| Generation | Trigger | States | Renew answer | Degrade reason | Cause | Record |
|---|---|---|---|---|---|---|
| coordinator A, n=69 | a start nobody renewed: ccd's automatic swap home resumed the conversation (06:24:57) | minted `carded` at the resume (06:25:03); `degraded` 06:27:36 | none, no renewal ran | the card was not read before the `carded` deadline | no first prompt for a start that was not a renewal; the re-nudge is offered only in the last lane period, and no line reached the pane before the deadline | the transcript (resume, no line until 06:52), the registry's last end and swap |
| coordinator A, its second item | the standing act | the first item ticked and closed; a second raised 4 s after it closed | none | "its renewal did not complete" | the rule before #4533 (an item stands only while open); #4533's rule (an item closed during the stay stands) refuses it | the two items' raise, tick and close times |
| coordinator B, n=145 | soft (the route field moved refuse, then allow, as a soft due was fed) | `draining`, `checkpointed` (its note not fresh, so the full 60 s), `clearing` from about 17:29:1x, `degraded` about 17:30:4x | an unknown half, by elimination: the generation was proven, no hibernate row was written, and the conversation never changed | no fresh conversation was proven before the clearing deadline | the `renew` call fell into the fleet box's update (started 17:29:03, the agent restarted 17:29:23, installed 17:29:45); its answer was lost, which the machine counts as after the first half | the update record, the agent's journal, the lifecycle journal (no hibernate row), the transcript (one conversation, compacted at 17:30:53 and working on) |
| coordinator C, n=33 | a start nobody renewed: ccd's automatic swap home (18:53:54 to 18:53:58) | minted `carded` at the resume (18:54:00); the re-nudge typed 18:55:11; card page 1 at 18:55:16, page 2 refused (the card changed), the full read about 18:55:32; `degraded` at the deadline | none, no renewal ran | the fresh conversation did not read its card before the deadline | the same as n=69: the only prompt came at the nudge point, leaving at most one lane period for a read that took 21 s | the transcript and the lifecycle journal |
| coordinator C, n=34 (added to the wave's scope) | a start nobody renewed: ccd's automatic swap home again (swap 20:04:36, spawn 20:04:40; the same conversation, moved to another account) | the start's anchor at 20:04:39 still names n=33; minted `carded` from that resume; the one typed line at 20:05:45, 65 s after the spawn (the re-nudge: a start that was not a renewal got no first prompt on the build then running); the full three-page read finished 20:05:56; `degraded` at the `carded` deadline; the anchor at 20:07:59 names n=34 and one open item, where the 20:04:39 anchor counted none | none, no renewal ran | the fresh conversation did not read its card before the deadline | the same as n=33: the re-nudge is offered in `carded`'s last lane period (from 15 s to 45 s after entry), so the read had at most 30 s and finished at the deadline's edge. The automatic compaction refused at 20:05:53 and the compactions at 20:07:00 and 20:37:05 came after; a renewal of n=34 was under way by 20:37:48 (that anchor reads "generation 35 starting"), which is not this item's cause | the lifecycle journal (swap, ensure, claim, spawn), the registry's last end (the automatic swap home), the transcript (the SessionStart resume, the typed line, the read, the three anchors) |

Not read from the fleet box: coordinator B's renew-call rows and the lane's log lines for that episode (the server box's
`coord.db` and the server unit's journal). The cause stands by elimination without them. For coordinator C's n=34, the
generation row's entry time and its card read's recorded time (the same `coord.db`) would place the read against the
deadline to the second; the path it took is fix A's, and the case "a start nobody renewed (a swap's resume of the same
conversation) is sent to its card at the mint" is that path.

Two findings beside the causes:

- The lead that coordinator C was moved by the renewal's fresh pick does not hold: no renewal ran; ccd's automatic swap
  moved it, and the launch profile followed.
- A generation that renews again after going back can never hand over a fresh note (the store keeps one handover per
  generation and answers `fresh: false`), so each later renewal waits out `checkpointed`'s 60 s. It degrades nothing; it is
  left for the ledger.

## 2. The fixes

| Cause | Fix | Where |
|---|---|---|
| A: a start nobody renewed has no first prompt | every live mint plans the first prompt at the mint, the batch's and a coordinator's first mint alike; the re-nudge still comes once at its nudge point | `generationsLane.ts` (the mint loops) |
| B: a lost answer degrades a conversation that never ended | at the clearing deadline the lane feeds `host-kept` when the session's process started at least one lane period before the `clearing` episode began (`ccd hibernate --roll --fresh` always replaces the process), so the deadline is a failure before the first half: `active` with a hold-off if proven, `degraded` with its item if not. An unmeasured process start proves nothing | `renewalFeed.ts#processKept` (L1), the `clearing` edge in `generationMachine.ts`, the gather reads a clearing generation's process start |
| item re-raise | already fixed by #4533; pinned by the wave 352 cases of `continuity-renewal-acts.test.ts` | none |

No deadline changed: none of the three shows a deadline too short for a session that was prompted in time.

## 3. The late-proof edge

`degraded` + `late-proof` goes to `active` (proven) with the action `settle-item`. It is the one way out of `degraded`
that is not a renewal or a start, and the only new edge.

- **When it fires.** The probe schedule's `degraded` branch opens a start round once the session's conversation has read
  its current card in the stay (at or after the generation entered `degraded`) and no round is open. The round is drawn
  from that read's snapshot, since a generation that degraded at `carded` never recorded the card it was carded with. It
  is announced a lane period after it opens, as a `probing` round is. When the round passes, the lane feeds `late-proof`
  with the read and the pass times. A failed round feeds nothing; another opens only after the card is read again. A round
  graded unmeasured waits. Rounds asked before the stay count for nothing.
- **What it settles.** The lane's server act is `settle` (ccrc, open to done): the item machine gives the server no
  `withdraw`, which is the coordinator's act, so the coordinator's "withdraws" is carried by the server's settle. Only an
  item with the stay's degraded prefix in state `open` moves, once, with a note naming the read and the pass.
- **What it never settles.** An item the operator ticked (`checking`), an item answered, dismissed or withdrawn, and exit
  6's "stopped its unit" item (its prefix differs). A generation that never proves itself keeps its item.
- **Standing.** `renewalItemStanding` stays the one decider of standing. A settled item is `done` and was raised in the
  stay, so it still stands for that stay, and the lane raises nothing for it again.

## 4. The cases and the mutants

The lane cases are in `server/test/continuity-renewal-acts.test.ts` (wave 356 blocks), each built from its generation's
recorded order; the deciders' cases are in the simulator's sets (`renewalDeciderSets.ts`, `renewalActSets.ts`,
`probeDoorSets.ts`), where the mutation floor runs them against each mutant. The named mutants and what kills them are in
the PR's wave-done mail.

One existing case changed, on purpose: the exit 7 case of review 2149 F2 pinned "no first prompt" for the resume it mints.
Its core (the put-back is not the renewal's start, so nothing is `renewed`) stands; the prompt is now sent, which is
cause A's fix.
