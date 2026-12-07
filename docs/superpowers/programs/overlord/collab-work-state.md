# Collaboration section 3, a typed work state per session: task note

The task note of plan [`2026-12-05-overlord-collab-work-state.md`](../../plans/2026-12-05-overlord-collab-work-state.md),
Tasks 1 to 12. They build section 3 of the collaboration design
([`2026-12-01-overlord-collaboration-design.md`](../../specs/2026-12-01-overlord-collaboration-design.md)). Programme
overlord, wave 337, run 5068, pull request #4357. The coordinator folds this note into the programme ledger. This pull
request edits no ledger. The plan is a file this pull request adds, so its Deviations section needs no trailer.

**Harness dependence: none added.** The hook slot reads SessionStart's `source` and prints context, as it already did.

**What changes for a session or the operator while the row is shadow: nothing a session sees.** The `work-state`
Shadow lanes row is seeded `shadow`.

- **The hook:** the slot prints nothing (`work-state-no-print-in-shadow.test.ts` holds the output byte-identical).
- **The continuity card:** it draws no section, and its facts, snapshot id and text stay `main`'s. The pinned card shas
  are unchanged.
- **The operator:** the console's Work state card shows a stored state in shadow too (D-9398).
- **Sessions:** they may write their state through `ccrc-api work-state set`. Worker clause 21 and the coordinator's
  section in `wave-steps.md` ask them to.

## 1. What is stored, and where

| What | Where | Kept | Read by |
|---|---|---|---|
| One entry per call: only the fields that call set (goal, phase with its reason, tried items, artifacts), masked at write | `work_state_entries` in `coord.db`, keyed by session, registry incarnation and run (NULL when it has none) | not pruned in this wave (D-9399) | the GET door (the console view and the hook text), the continuity card while Live, `phaseOf` (exported for the turn report's follow-up) |
| The switch | `lane_arm_settings`, row `work-state`, seeded `shadow` | as every row | the GET door's hook form, the card's gatherer |
| The shadow size line | the server log: `ccrc-server: work-state shadow: the work state for <id> is N characters, M bytes (text <hash>); not served` | once per session and distinct text, bounded memo | read by hand (D-9405) |

One writer: `appendWorkStateEntry`, called only by the POST door. One fold: `workStateOf` (L1). One render:
`renderWorkState` (L1), with everything a session wrote inside one untrusted block whose fences are counted in its cap.

## 2. The doors, the client and the hook

- **`POST /api/sessions/:id/work-state`** is a box-token lane with attribution. The path's session must be the caller
  (`not-owner`). Refusals: `bad-request`, `bad-phase`, `too-large`, `phase-needs-reason`, `run-closed`, `unmeasured`.
- **`GET`** is exempt but authenticated. The console reads any session's view with a session. The token arm reads only
  its own. `form=hook` answers `dark` while the row is not Live.
- **The word:** `work-state-v1`, on the `continuity-v1` line (D-9401).
- **The client:** `ccrc-api work-state set` and `work-state show [--hook]`. The pane's pair is appended last, a bodyless
  `set` is refused, and both rows refuse `capability-missing` without the word.
- **The hook:** the slot runs after the roster read (F2), on `compact`, `resume` and `clear`.
  - The slot or the card (D-9404, corrected in fix round 1): the slot is skipped only when this start served the anchor,
    whose card carries the state. Otherwise it is asked on all three sources, plain rows on `compact` included.
  - Size (D-9402): the slot takes the room left under the 10,000-character spill, never more than 2048 characters. A
    text longer than the room prints the cut line alone (fix round 1, F2). Under 256 characters of room it prints
    nothing. The narrowest room a start can meet is 1548 characters at the emitter's ceiling for the roster card, and
    1612 through the roster builder (section 11), so no real start prints nothing for want of room.

## 3. Departures

Defined in the plan's Deviations section under their issued numbers:

- D-9393: the shadow size is logged by the door, not the hook.
- D-9394: the key adds the registry incarnation.
- D-9395: the run is the open binding.
- D-9396: artifacts replace by label.
- D-9397: a worker's note on its run is `thread` only.
- D-9398: the console card.
- D-9399: entries are not pruned.
- D-9400: the doors are in their own routes file.
- D-9401: the cap word rides an existing line.
- D-9402: the hook slot stays under the spill bound.
- D-9403: the read shares the net budget.
- D-9404: the slot is decided by role and source.
- D-9405: the shadow is measured by hand.
- D-9406: a reason needs a phase.
- D-9407: the refusal statuses.
- D-9408: the client rows are not paired.
- D-9409: the phase line is a follow-up.
- D-9410: no plan path.
- D-9432: the coordinator's rule is a section of its steps, not a clause (ruling A).

## 4. Rollback

**An older server.** It opens a `coord.db` at this `user_version` under `db.ts` rule 3: it boots, never reads
`work_state_entries`, and reads the `work-state` row as no lane it knows. The doors answer 404. Its `/health` stops
listing `work-state-v1`, so within 180 s the hook's cap file drops the word and the slot is never asked again. The
client rows refuse `capability-missing` unsent.

**A newer hook against an older server.** If the server is asked through a stale cap file, its 404 carries no `part`,
so nothing prints.

## 5. Shadow measures (§9), read by hand (D-9405)

- **Sessions keeping a state:** the distinct `sessionId` count in `work_state_entries`.
- **What the slot would print:** the size line above.
- **Re-attempted approaches:** read from the turn reports once section 2 lands.

## 6. Cost

`CCRC_PERF=1`, the cost case in `work-state-no-print-in-shadow.test.ts`. It runs the real hook and client against the
real door, 15 interleaved rounds after a warm-up, medians in ms. Measured on the fleet box at load about 7:

| Row | `compact`, word unlisted (main's path) | `compact`, shadow | `compact`, Live | `startup`, unlisted / listed |
|---|---|---|---|---|
| `.child` | 98.6 | 201.6 | 217.9 | 163.6 / 123.1 |
| plain | 180.1 | 198.5 | 179.4 | 163.9 / 165.6 |

**`.child` row:** listing the word costs one client round trip to the door on `compact`, `resume` and `clear`, about
100 ms. It is paid in shadow too, because the door answers `dark` there and logs the size. The cost is per session start
of those three sources, never per tool call.

**Plain row:** these medians were measured before fix round 1, when `compact` did not ask on a plain row, so they moved
only within noise. Since the round a plain row with no anchor served asks on `compact` too, so it pays the same round
trip as the `.child` row. Not measured again.

**`startup`:** it never asks, and its two medians differ only by noise. That spread was about 40 ms in either
direction on this box.

## 7. The migration slot

The migration is entry 165. It was written as 162, moved to 163 when #4364 landed with page memory's two tables at
162, moved to 164 when #4276 landed with the research seed at 163, and moved to 165 when #4435 landed with the stale
arm's four partial indexes at 164. The coordinator ruled that #4276 keeps 163 and this branch takes the next free slot.
Each move came from one absorption of main (the first because the probe conflicted, the second on the coordinator's
conflict-sync, the third on its land-sync before landing) and renumbered the entry, its comment and the counts by
position. The rewind hunks were re-packeted to their holders for the first two moves (the kit-flows and
linear-hierarchy waves asked for this); the coordinator's ruling covers the third over the linear-hierarchy files. The
produced clock (run 5069) takes 166 after this branch lands.

The second absorption also took #4359's `turn-report` row on the Shadow lanes card. The card lists the rows in the
order they landed: `turn-report` (unseeded, `absent`), `overlord-research` (seeded `shadow`), then `work-state`
(seeded `shadow`).

## 8. Follow-ups

- **`collab-turn-end-phase-line` (D-9409):** the turn report names the phase through `phaseOf`, after this wave and the
  turn-end wave both land.
- **A prune sweep for `work_state_entries` (D-9399).**
- **Lane-count words:** these were shared with #4276 and with the page-memory doors' wave. Both have landed, and this
  branch recounted from both trees: 406 HTTP routes and 409 in all, 142 exempt and 264 gated, 48 files that register
  routes, 127 box-token machine lanes and 130 in all.

## 9. Fix round 1 (review 5129)

All fifteen findings are fixed. The plan's "Fix round 1" section lists each finding with its test and its red. What the
ledger should learn:

- **The slot or the card (F1, D-9404 corrected).** The coordinator's wording said "role": every role but the long-lived
  ones, on compact too. The hook keys on whether the anchor was served instead, for two reasons:
  - The hook cannot tell a plain row from a coordinator. Both are rows with no child mark.
  - The card draws the work state for plain rows too.

  So the slot is skipped exactly when this start served the anchor. That closes both of the review's cases: a plain row
  on compact while `anchor-slot` is still shadow, and a coordinator on resume or clear once both rows are Live. A child is
  never an anchor's reader, so it always gets the slot.
- **The spill arithmetic (F2).** ~~The door caps its text at 2048 bytes. The worst reachable room is a child on compact:
  10000 - 1 - 1501 - 6401 - 1 = 2096, which is at least 2048. So the hook's own cut never fired on real output.~~ That
  was false (review 5147 F1, corrected in section 11): a child is never served the anchor and draws no roster card, so
  the worst room is a non-child row's, 1548 characters at the emitter's ceiling and 1612 through the roster builder. The
  hook's bash cut is removed anyway: an over-long text prints
  the cut line alone.
- **The clause-5 rewording (F8b).** The worker skill's note on clause 5 now reads "quiet session, and reaches no parent
  or operator". This saves 11 bytes, so the size cap's rise of 328 bytes (35559 to 35887) equals clause 21 exactly.
  Without the rewording the file would grow by 336 bytes and the ratchet would fail. The cap is not raised to cover
  that; the meaning of the note is unchanged.
- **D-9395 stands.** A plain session whose run has closed waits for a new run. It keeps no state in between.
- **No await window (F11).** Each door reads the incarnation right after attribution and before its first measure.
- **The read in shadow (F7).** The cap word is advertised from landing, so the door is read in shadow and answers
  `dark`. The optional tighter bound is not taken: this read carries the same exposure the anchor and roster reads
  already carry.
- **Cost.** Since this round, a plain row with no anchor served asks on `compact` (section 6). This was not measured
  again.

## 10. The merge-queue fix round

The merge queue's run took #4357 out of the line: the browser suite, which a pull request's fast run does not run, was
red in two files that open the session page:
- the timers file's four "no pending timers, no section and no height" cases (86.75 px at refined, 72.25 at instrument);
- six inline-ask cases at desk widths ("nothing in the card scrolls").

**The cause was the browser harness, not the section.** The harness answers any path its fixture does not name with
`{}`. The session page's quiet Work state section reads `{}` as a failed read, and a failed read says so, as the timers
section's does. So every session page in the browser suite drew a "could not read" card under the transcript. That card
took the strips' height, and on a desk it pushed the inline ask's surface past its window.

**The fix takes the timers precedent.** The harness now answers a session's work-state read with the server's own
answer for a session that keeps no state (`noWorkStateAnswer` in `pwa/browser/app.ts`), as it answers the timers read
with `NO_TIMERS_ANSWER`. The section is unchanged: a failed read still says so on the session page. A new browser file,
`session-work-state.browser.test.ts`, pins three things:
- the harness answer reads as an empty view of that session;
- the page with no state draws no section and no height;
- a stored goal draws the section as text, and a 503 says the read failed.

Both red files were reproduced locally before the fix, with the queue's ten failures and the same assertions, and pass
after it.

## 11. The review carries (wave 347)

After #4357 merged, the open findings of reviews 5147, 5181 and 5172 went into one pull request.
- **The worst room (5147 F1, F2).** The worst room is a non-child row on compact with no anchor served. Its standing,
  compact and roster cards are at their ceilings. At the emitter's ceiling for the roster card (2048) that is
  10000 - 1 - (6401 + 1 + 2048) - 1 = 1548 characters. 1548 is a bound: the hook asks the roster builder for at most
  2048 - 64 = 1984 characters, so the room a real start meets is at least 10000 - 1 - (6401 + 1 + 1984) - 1 = 1612
  (review 5239 A6). Either is under the door's 2048, so a full state on such a row prints the cut line, which is
  fence-safe. Both are above the 256-character floor, so the slot never goes silent for want of room. No room is reserved (ruled, call 3844). Reaching
  it needs a held coordinator with many claimed runs and a full compact card. The hook suite now builds the room from
  the hook's own constants and pins three things: a state of that length prints whole and one more character prints
  the cut line; the room stays at or above the floor, and at 1548, the number this note and D-9404 cite; and a child
  has room for the door's whole text.
- **The Overlord's second copy (5147 F3).** The door's hook form answers `carded` when the caller is the designated
  Overlord, live or with its start pending on it, so its slot prints nothing; its card carries the state. For the
  Overlord this holds in either order of arming, and after a renewal too, where no slot runs. A designation that cannot
  be read prints the slot. D-9404 records it.
- **A coordinator's two copies (5239 F1, fix round 1, call 3914).** The one-copy rule above is the Overlord's, not every
  role's. A coordinator with a printable work state can be shown it twice on a resume or a clear while the `work-state`
  and `continuity` rows are Live and `anchor-slot` is shadow: the start mints a generation, the continuity walk nudges it
  to read its card, which draws the state, and the hook slot prints too, because no anchor was served. This predates
  wave 347 and stays as a residual: both rows seed shadow, so on the shipped defaults a coordinator gets one copy, and
  on compact, at startup and after a renewal it gets one. `carded` is not widened to coordinators, because with
  `continuity` in shadow no card read follows and the coordinator would get no copy. The row's Live note names the case,
  and D-9404 records it.
- **A closed run's words (5147 F4).** The view's `run` carries `closed`. The run page says "This session's latest run,
  run M (…), has closed" and never "now works" for a closed run. An answer without the flag (an older server) names it
  the latest run.
- **The clause-5 note (5147 F5).** `worker-skill.test.ts` pins it verbatim, D-9484.
- **The dead attribute (5147 F6).** `data-work-reason` is gone, and the reason's quote is pinned to carry no data
  attribute.
- **The doors' order (5147 F7).** `continuity-notes-order.test.ts` logs every registry read and every measure of the
  three note doors, and goes red on a registry read after the first measure. Each door's mutant (the await moved under a
  measure) was measured red.
- **The run page's mode (5147 F8).** A mount fixture with no goal pins the empty line on the run page.
- **The stampless read (5181 F1).** A row with no generation file holds no key, so the GET answers the empty view (the
  run it works and its thread note included), as the card already rules. A stamp that could not be read, or that changed
  between its reads, stays 502 `unmeasured`. The POST stays 502 for all three, because a write needs a key.
- **The harness tie (5181 F3).** `noWorkStateAnswer` `satisfies { ok: true } & WorkStateView`, so a new view field is a
  compile error in the harness.
- **The slot number (5172 N1).** The plan records 165.
