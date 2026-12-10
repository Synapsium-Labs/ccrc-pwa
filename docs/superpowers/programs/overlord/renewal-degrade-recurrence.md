# Renewal degrade recurrence (overlord wave 356)

**Task note** · 2026-12-08 · for the coordinator to fold into the programme ledger. Spec: `2026-11-09-overlord-design.md`
§3.3.11, Table 3.3.11a (updated in this PR).

## In short

Renewals kept degrading on a build that already carried #4533 and #4546. Four degraded generations were read back from
the fleet box's records (coordinator A's n=69, coordinator B's n=145, and coordinator C's n=33 and n=34, the last added to
the wave's scope), and one more item was a re-raise. Three of the four had the same cause (cause A): a start nobody
renewed was minted at `carded` with no first prompt, so the only line that sent the session to its card was the re-nudge,
offered in the last lane period before the 45 s deadline. The fourth, n=145 (cause B), was a renewal whose `renew` answer
was lost while the fleet box updated itself: the machine counts a lost answer as "after the first half", so the clearing
deadline degraded a generation whose conversation never ended. The re-raise item is one #4533 already prevents.

This PR fixes both causes and adds the late-proof edge the coordinator asked for: a degraded generation that reads its
current card and passes a start round leaves `degraded` through one edge, and the lane settles its open renewal item with
the proof in the item's note.

## 1. What the records showed

Times are UTC. The sessions are named here by role only.

The times read are the resume and spawn times from the transcripts and the lifecycle journal, not mint times. No
generation's entry into `carded` was read: it is the generation row's `enteredAt` in the server box's `coord.db`, which
this wave could not read, and the minting pass comes up to a lane period after the start is reported. Where a re-nudge was
typed, its time bounds the entry, because the re-nudge is offered only in `carded`'s last lane period (from 15 s to 45 s
after entry): the entry lies between 45 s and 15 s before the typed line.

| Generation | Trigger | States | Renew answer | Degrade reason | Cause | Record |
|---|---|---|---|---|---|---|
| coordinator A, n=69 | a start nobody renewed: ccd's automatic swap home resumed the conversation (06:24:57) | resumed 06:25:03; minted `carded` on a later pass (entry not read); `degraded` 06:27:36, 153 s after the resume | none, no renewal ran | the card was not read before the `carded` deadline | no first prompt for a start that was not a renewal. No line reached the pane before the deadline, not even the re-nudge, and why is unexplained: the lane's log lines for those passes (the server unit's journal on the server box, not read) would say whether the re-nudge was planned and its delivery refused, or never planned. Cause A's first prompt goes through the same delivery call, so a delivery failure like that would miss it too; the fix is still one more, earlier attempt, never a worse one | the transcript (resume, no line until 06:52), the registry's last end and swap |
| coordinator A, its second item | the standing act | the first item ticked and closed; a second raised 4 s after it closed | none | "its renewal did not complete" | the rule before #4533 (an item stands only while open); #4533's rule (an item closed during the stay stands) refuses it | the two items' raise, tick and close times |
| coordinator B, n=145 | soft (the route field moved refuse, then allow, as a soft due was fed) | `draining`, `checkpointed` (its note not fresh, so the full 60 s), `clearing` from about 17:29:1x, `degraded` about 17:30:4x | an unknown half, by elimination: the generation was proven, no hibernate row was written, and the conversation never changed | no fresh conversation was proven before the clearing deadline | the `renew` call fell into the fleet box's update (started 17:29:03, the agent restarted 17:29:23, installed 17:29:45); its answer was lost, which the machine counts as after the first half | the update record, the agent's journal, the lifecycle journal (no hibernate row), the transcript (one conversation, compacted at 17:30:53 and working on) |
| coordinator C, n=33 | a start nobody renewed: ccd's automatic swap home (18:53:54 to 18:53:58) | resumed 18:54:00; minted `carded` on a later pass (entry not read; the re-nudge's window puts it between about 18:54:26 and 18:54:56); the re-nudge typed 18:55:11; card page 1 at 18:55:16, page 2 refused (the card changed), the full read about 18:55:32; `degraded` at the deadline | none, no renewal ran | the fresh conversation did not read its card before the deadline | the same as n=69: the only prompt came at the nudge point, leaving at most one lane period for a read that took 21 s | the transcript and the lifecycle journal |
| coordinator C, n=34 (added to the wave's scope) | a start nobody renewed: ccd's automatic swap home again (swap 20:04:36, spawn 20:04:40; the same conversation, moved to another account) | the start's anchor at 20:04:39 still names n=33; minted `carded` from that resume on a later pass (entry not read; the re-nudge's window puts it between about 20:05:00 and 20:05:30); the one typed line at 20:05:45, 65 s after the spawn (the re-nudge: a start that was not a renewal got no first prompt on the build then running); the full three-page read finished 20:05:56; `degraded` at the `carded` deadline; the anchor at 20:07:59 names n=34 and one open item, where the 20:04:39 anchor counted none | none, no renewal ran | the fresh conversation did not read its card before the deadline | the same as n=33: the re-nudge is offered in `carded`'s last lane period (from 15 s to 45 s after entry), so the read had at most 30 s and finished at the deadline's edge. The automatic compaction refused at 20:05:53 and the compactions at 20:07:00 and 20:37:05 came after; a renewal of n=34 was under way by 20:37:48 (that anchor reads "generation 35 starting"), which is not this item's cause | the lifecycle journal (swap, ensure, claim, spawn), the registry's last end (the automatic swap home), the transcript (the SessionStart resume, the typed line, the read, the three anchors) |

Not read from the fleet box: coordinator B's renew-call rows and the lane's log lines for that episode (the server box's
`coord.db` and the server unit's journal). The cause stands by elimination without them. For every generation above, the
row's entry time and its card read's recorded time (the same `coord.db`) would place the read against the deadline to the
second. The path n=33, n=34 and n=69 took is fix A's, and the case "a start nobody renewed (a swap's resume of the same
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
| B: a lost answer degrades a conversation that never ended | at the clearing deadline the lane feeds `host-kept` when the session's process started at least one lane period before the `clearing` episode began (`ccd hibernate --roll --fresh` always replaces the process), so the deadline is a failure before the first half: `active` with a hold-off if proven, `degraded` with its item if not. An unmeasured process start proves nothing. Not when the registry's hibernated marker was written in the episode or within the lane period before it (fix round 1, review 5528 F1): ccd writes the marker before it stops the unit and kills the pane, so a ccd that died between them leaves the old process running after a roll that began, and that degrades with its item as before. An unmeasured marker proves nothing either (a row not listed; a stop stamp that did not read, since the marker's time can be borrowed from it; or, fix round 2, review 5550 F1, a listed field of the row that did not read, which is the record's only trace of a marker whose read failed with no stop stamp: broader than the marker, but only toward keeping the degrade). One corner stays open: a marker that read but whose body gives no time, with no stop stamp, also reads as none; ccd writes the marker by a temporary file and a rename, so only a writer of another format leaves such a body. A marker written after the tick's registry listing and before the process read (the old process still read, the marker not yet listed) read as none too, until wave 357's fix C: within one lane period of the clearing deadline, or past it, the gather reads the row again after the process start (`GatherPorts.hibernatedAtAgain`), and the deadline is judged from that second read (`renewal-follow-ups.md`). The clocks (m1): the process start and the marker are the fleet box's times, compared unconverted with the server's episode start; the 30 s margin assumes the two agree to well within it | `renewalFeed.ts#processKept` (L1), the `clearing` edge in `generationMachine.ts`, the gather reads a clearing generation's process start and hibernated marker (`GenReadings.hibernatedAt`, decided from the registry row by `renewalFeed.ts#hibernatedReadingOf` (L1), which the port in `watch.ts` calls) |
| item re-raise | already fixed by #4533; pinned by the wave 352 cases of `continuity-renewal-acts.test.ts` | none |

No deadline changed: none of the four shows a deadline too short for a session that was prompted in time.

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
- **A lost settle is not retried** (review 5528 F2, a residual). The step is written first and the act planned after it,
  so a crash between them, an unreadable read of the coordinator's runs, a claim moved to another programme since the
  raise, or a refused move leaves an `active` generation with its item open on the operator's list; one tap closes it.
  The settle looks the item up on the programme of the coordinator's newest claimed run, the raise's rule, and when it
  finds no open item there it logs the programme and the prefix (m2). Table 3.3.11a's `degraded` row says so.
- **What it does not cover** (F3). The late proof covers a degrade at `carded`'s deadline, the shape of every generation
  above. A generation that degraded at `probing`'s deadline with its start round unanswered keeps its item until that round
  is answered: no late round opens while a round is unanswered, and the stale round counts for nothing toward the proof.
  Table 3.3.11a's `degraded` row says so.
- **Legitimately different from the probe door** (F5). The late round opens by the schedule's own rule, which the probe
  door's "not yet" answer does not share, so a degraded session that reads its card and asks the door before the lane's
  next pass is told no round is open. They stay apart: nothing prompts a degraded session to ask the door before a round
  exists, and the start round notice announces the round a lane period after it opens, which recovers it. The door's header
  (`probeDoor.ts`) records this.

## 4. The cases and the mutants

The lane cases are in `server/test/continuity-renewal-acts.test.ts` (wave 356 blocks), each built from its generation's
recorded order; the deciders' cases are in the simulator's sets (`renewalDeciderSets.ts`, `renewalActSets.ts`,
`probeDoorSets.ts`), where the mutation floor runs them against each mutant.

The committed mutants, each killed by the floor (`mutation-floors.test.ts`): `generationStep` G20 to G22,
`probeSchedule` C36 to C42, `roundSnapshotOf` R6, `renewalFeed` F16 to F23 (F21 removes the hibernated-marker check, F22
reads an unmeasured marker as none, F23 drops the marker's margin; the fix round 1 feed case kills all three, and F23 also
fails the fix round 2 lane case with the marker at exactly one lane period before the episode),
`renewAnswerEvent` S5 to S7, `settleDegraded` D1 to D5 and M2 (the empty settle's log line removed, killed by the settle
case "a settle that finds no open item says so"), `raiseDegraded` R2, and `hibernatedReadingOf` H1 to H3 (fix round 2: no
registry row, an unreadable stop stamp and an unreadable listed field each read as a measured "no marker"; each fails its
own row of the five-case table).

The lane itself has no mutant set. Two lane mutants are named by the cases that kill them, each applied by hand to a
scratch copy of the tree:

| Mutant | Change in `generationsLane.ts` | Killed by |
|---|---|---|
| LI | the late empty round fed without its proof: `startPassedEvent(eff.state, undefined)` in the empty-round branch | "LI: a late card with nothing to ask over a measured snapshot proves the stay on the read's pass" |
| LJ | any card read taken as current: `cardReadCurrent: true` | "LJ: a read in the stay of a card that a newer one replaced opens no round" |

Earlier lane mutants run on a scratch copy and reported only by mail are not claimed here: the tree does not define them.

One existing case changed, on purpose: the exit 7 case of review 2149 F2 pinned "no first prompt" for the resume it mints.
Its core (the put-back is not the renewal's start, so nothing is `renewed`) stands; the prompt is now sent, which is
cause A's fix.

## 5. Left for the follow-up wave

- F4 (review 5528): cause A's first prompt can be typed twice, for the Overlord (its designation's Create and Restart already
  send it) and for two starts of one session in one batch; the line is idempotent and the harm low, so it was ruled out of this PR.
