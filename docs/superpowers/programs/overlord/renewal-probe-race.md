# The renewal start probe race: task note

Wave 350 of the Overlord programme, run 5264. The programme's coordinator folds what the ledger should learn from this
note into the ledger. No deviation number was allocated or used.

## What happened

Across the fleet, coordinators' renewals ended in `degraded` with "its probes were not passed before the deadline",
each one raising an operator item. One measured timeline: the first prompt was typed at T, the session read its card,
ran `ccrc-api probe` at about T+20 s and got "probe: no probe round of yours is open" (exit 0), went on with its work,
and degraded at about T+3m53s (the `carded` and `probing` deadlines plus lane passes).

## Which shape it was

Both shapes the brief named are real, and both are fixed.

1. **The race.** The start round opens on the generations lane's pass that feeds the card read (THE CARD READ, then
   THE PROBES, in one pass), up to a lane period (30 s) after the read. A session that obeys its first prompt asks
   before that pass. The door answered `probe-none-open`, the client printed one line and exited 0, nothing told the
   session later (only a spot round was announced, and `renewalHoldsMail` held every delivery in `probing` but the
   handover ask), so `probing` ran to its deadline. Reproduced by the new route, client and lane cases, each measured
   red on main 4a436664f4.
2. **The empty start round.** A start round whose composition has no question (no programme with one open run of the
   session's, no claim with decoys, fewer than three timed rows, no unruled item, fewer than three note threads) was
   not opened and was remembered in `emptyTries`, so `probing` had no exit but its deadline. Reproduced by the new lane
   case, measured red on main.

The degraded generations' probe rows could not be read through the API, so which shape each live degradation was is
not measured.

## The fix

- **The probe door** answers `probe-not-yet-open` (409, a new `PROBE_REFUSALS` word, with its row in Table 11.6)
  while the caller's generation, by its `state` column (never `shadowState`), is `probing`, or `carded` with a full
  read of the session's current card recorded before the `carded` deadline, and the round for its step has not
  opened: no start round past the failed ones it counts. Decided by `noRoundAnswer` (`probeDoor.ts`, L1); a failed read
  of the generation, its rounds or its card read answers `unmeasured`, never either word.
- **The carded window** (fix round 1, review 5311, the residue of its dropped finding A). The card read is the same
  fact the lane feeds as a matching `card-read` (`cardReadOfStart`, judged as `cardReadFeed` judges it). Before that
  read, the lane will not open a round, and the session is owed the card re-nudge, so the door answers
  `probe-none-open` as main did. Answering not-yet there would hold a session that probes before reading its whole
  card in a 75 s client wait, past the 45 s `carded` deadline, where it could not take the re-nudge.
- **The client** (`ccrc-api probe`) asks again every 5 s for up to 75 s, saying so once on stderr, then prints the
  round as any page; past the bound it prints one line naming the call to make again, exit 0. Through the door process
  (`--door`) the bound is 20 s, under the door's 35 s call timeout, and the line names the probe door. The Overlord's
  first prompt and its probe door keep working unchanged.
- **The notice.** A start round still unanswered a lane period after it opened (`startNoticeOf`, `probeSchedule.ts`)
  plans a `start-probe` act while live, before the state's deadline; the renewal act mails the role's probe notice
  once a round (its memo), and the mail store queues none while one is outstanding. The renewing gate now lets the
  operator's `probe` notice through in `probing` only. Not on the pass that opens the round (review 2149 F16 holds),
  so a session already waiting at the door is not sent a notice it would read only after answering.
- **The empty start round** (`emptyRoundFeed`, `probeSchedule.ts`): over a carded snapshot that was read and measured
  empty, it is fed as a passed round, the matching card read standing as the proof; one that failed reads made empty
  waits, as an unmeasured round does. The pass result carries the two counts apart (`emptyStarts.passed`,
  `emptyStarts.waiting`) and each has its own log line.

## A departure to record

The coordinator's ruling on ask 1019 (call 3970) changes the probes piece's rule `an-empty-round-is-not-opened` for
start rounds: that rule assumed every coordinator has an open run to be asked about, and an empty start round now
passes on a measured snapshot. An unmeasured, unreadable or short snapshot is never folded into empty: it keeps
waiting under `unmeasured-round-waits`.

## Pins moved

- `continuity-probe-route.test.ts`: review 2063 F7's case was moved to `probe-not-yet-open` in the first round. Fix
  round 1 moved it back to main's `probe-none-open`, because its newer `carded` generation has no card read. The older
  generation's round is still not served.
- `continuity-generations-lane.test.ts`: the empty-snapshot and the empty-try memo cases use a snapshot whose reads
  failed, which is still remembered; a measured empty one is fed instead.
- `sim/renewalActSets.ts`: the `renewalHoldsMail` mutants re-anchored on the new body, two added (H6, H7) for the
  probe notice; every mutant is killed.
- Table 11.6 gains the `probe-not-yet-open` row (the spec's holder answered yes to the peer packet).
- `shared/injected-prompts.mjs` is unchanged: the first prompts keep their exact text.

The brief asked for the injected-prompts rows and the start-doors and overlord-gate-doors pins to move. They did not
need to: the client now waits, so the first prompts' order (read the card, then ask for the probes) stays accurate, and
those suites ask with no live continuity generation, where `probe-none-open` and its detail are still the answer.

## Left for the ledger

- Review 5311 F2: the start notice can reach a session that was already served its round and is still answering it, as
  one stale line ("A probe round is open for you"). It has no grading or state effect. The coordinator ruled it a
  programme follow-up, not part of this wave.
