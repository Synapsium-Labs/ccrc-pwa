# Wave 358, the stored entry into `checkpointed`

Wave 357 (#4625) let the renewal seal open its window after the generation's newest earlier renew episode, because no
column kept a walk's own entry into `checkpointed` (`renewal-follow-ups.md` section 8, departure 4). That left a
residual, accepted at its measured width by calls 4627 and 4671: a walk that claims no renew call writes no episode, so a
later walk that writes no note sealed an older walk's note, with no age cap. This wave stores the entry and closes every
shape of it, and closes review 5622's F2 and F3. The tasks were the brief's T1 to T7; there was no plan file.

## 1. The fixes

| Task | What changed | Where |
|---|---|---|
| T1 | Characterization first: the residual's two unpinned shapes, pinned at wave 357's answer through the lane and the acts, green on the old code and committed alone (be5fde85da). An unclaimed walk after an older claimed one (the episode is not null, but older than the note), and repeated unclaimed walks (walk 1 notes and claims nothing, walk 2 neither, walk 3 sealed walk 1's note). The no-episode shape was pinned already. The shadow-written note (the brief's amendment, mail 59256) arrived after T3 was committed; see the paragraph after this table. | `continuity-renewal-acts.test.ts` |
| T2 | Migration **170** adds `continuity_generations.checkpointedAt`, nullable, no default: the wall time the generation last stepped into `checkpointed`. Its one writer is `stepGeneration`'s own UPDATE (`checkpointedAt = COALESCE(?, checkpointedAt)`, bound to `now` only on a step that enters `checkpointed`), so the entry is written with the state change, kept by every other step (a stay, `clearing`, a retry, the way back), and overwritten by the next walk's entry. The read is `checkpointedEntryOf`: `{ok: true, at: null}` when no entry is stored, and a failed read, never null, for a missing row, a value that is not an integer, or a failed statement. It is declared on the acts' own `Pick<CoordStore, …>` port and in the watcher's member list. | `schema.ts`, `continuityStore.ts`, `store.ts`, `ports.ts` |
| T3 | The seal's window opens at the stored entry: a note is sealable only when written at or after it (`handoverInRenewal(handoverAt, {kind: 'entry', at})`). When the column is NULL (the walk entered `checkpointed` before migration 170), the seal reads the episode and keeps wave 357's form (`{kind: 'episode', earlier}`), so an in-flight walk is judged as before. The three residual cases flip from "seals the earlier note" to "seals none", in the commit with the code (ceaeeca6dd). The F2 case (a note of this walk is never dropped however late the deadline beat comes) stays green: the window has no end. | `renewalFeed.ts#handoverInRenewal`, `renewalActs.ts` (`sealWindow`, `seal`) |
| T4 | Review 5622 F2: one case per `unread` arm. At the hold-off act, an unreadable store is logged as the read with its detail and counted failed, never "no longer live". At the renew answer's feed, it is logged as the read and counted failed, never folded into "moved on". | `continuity-renewal-acts.test.ts` |
| T5 | Review 5622 F3: the seal answers `stored`, `window-unread` (with the read's detail) or `not-stored`. Both callers log a window read failure as itself: "the checkpoint was not sealed: its window could not be read (…)" at the step into `checkpointed` (counted failed), and "… not sealed before the renewal: …" in a renew (the renewal goes on, as before). A store case pins `renewEpisodeBefore`'s "does not read" branch. The store's section comment now names every read of `continuity_renew_calls` and the stored entry. | `renewalActs.ts`, `continuityStore.ts`, `continuity-checkpoint.test.ts` |
| T6 | Every new guard has a mutant that goes red (section 3). The decider set's window case takes both forms, and two rows join the feed set (F25, F26). No ratchet row or exact pin count was raised. | `sim/renewalActSets.ts` |

**The shadow-written note (amendment 59256).** A shadow walk reaches `checkpointed` in `shadowState`, no handover ask is
sent, and the notes door, which reads the effective state, accepts a note. The lane then goes live, the shadow walk's
residue is cleared with no renew call claimed, and a live walk writes no note and leaves `checkpointed` at its deadline.
The amendment came after T1 to T3 were committed, so the old answer was measured on the T1 commit's own tree (be5fde85da,
main's code plus T1) in a scratch worktree: the case, asserting that the live walk seals the shadow walk's note, passed
there. On this branch the column closes it: the live walk's own step into `checkpointed` writes the entry, the note is
older, and the seal takes none. The closed form is the case "wave 358 (amendment 59256), the residual closed" in its own
commit (not T3's, which was already made), and it is red under T3a, the stored entry ignored, which is wave 357's seal.
**Does a shadow step into `checkpointed` write the column?** Yes: `stepGeneration` writes it in either walk (its
comment says so), pinned by the store case "a shadow walk's step into checkpointed writes it too" and its mutant T2e. It
does not matter for this shape: a live walk that seals has written its own entry first, which is newer.

**The migration slot.** 170. It was 169 at this branch's base (`origin/main` d1863592f4 printed 168, measured again after
the amendment's note that 168 was the ledger's figure). Then #4683 landed its own 169 (`project_linking.ticketDone`), and
the branch conflicted with main. Fix round 1 merged `origin/main` at 4d9e8f888e, which printed 169, so this entry moved to
170. The slot is positional: a pull request that lands first with its own migration moves this one to the next free slot.
The renumber touches more than the counts:
- the entry, its header line and its re-measure comment (`schema.ts`);
- the count pins (`coord-db`, two places, and their `MIGRATIONS[n]` comment lines);
- the positional pin `MIGRATIONS[169]` in `continuity-generations-store`, which merges without a conflict and goes red;
- the three rewind chains (`limit-samples-store`, `overlord-autostart-store`, `overlord-consent-store`), which undo this
  entry first and then main's newer ones;
- the "migration 170" prose in `continuityStore.ts` (two places), `renewalActs.ts`, `renewalFeed.ts` (two) and three test
  titles (`continuity-generations-store`, `continuity-renewal-acts`, `single-definition/writers-map`);
- this note.

**Why the fallback cannot narrow the window.** An older build opening a file at 170 takes `db.ts` rule 3 and boots; its
steps name their columns and never `checkpointedAt`, so a walk it walks leaves an older entry standing. A newer build's
seal then opens the window at that older entry, which is wider than the walk, so it can seal an earlier walk's note
(the residual, back only across a rollback) and never drops a note of the walk. NULL keeps the episode form, which also
never drops a note of the walk.

## 2. Departures

None. No deviation number was defined, and none of the wave's issued block was used (its numbers are not written here:
a written number above the ledger's high-water would raise the project's floor for good).

Two choices the brief left open, stated so the ledger has them:

- **The column is written by a step into `checkpointed` in either walk, live or shadow.** The brief says "the step into
  `checkpointed` writes it". Only a live walk seals, and every live walk that reaches `clearing` through `checkpointed`
  writes its own entry before its seal, so a shadow entry is overwritten before any seal reads it. A live hard walk skips
  `checkpointed` and may read an older entry, but a hard trigger's checkpoint drops the handover note
  (`checkpoint.ts#assembleCheckpoint`).
- **The window is inclusive at the entry** (`>=`), as the brief's "at or after it" says and as the notes door's `since`
  and `handoverSince` read the same entry.

## 3. Mutants

Each was applied to the source alone, the named test file run, and the file restored. "Killed" means that file went red.

| Row | Mutant | Red in |
|---|---|---|
| T2a | the step never writes the entry | `continuity-generations-store`: the walk case and the shadow case |
| T2b | every step into a state that is `checkpointed`, staying included, rewrites the entry | `continuity-generations-store`: the walk case (a stay moves it) |
| T2c | every entering step writes the entry, whatever the state | `continuity-generations-store`: the walk case |
| T2d | a step that does not enter `checkpointed` clears the entry (no `COALESCE`) | `continuity-generations-store`: the walk case |
| T2e | only a live walk writes it | `continuity-generations-store`: the shadow case |
| T2f | a text value read as no entry | `continuity-generations-store`: the failed-reads case (`'soon'`) |
| T2f' | a REAL taken as the entry time (the integer check dropped; fix round 1, review 5665 A2) | `continuity-generations-store`: the failed-reads case (`1.5`) |
| T2g | a missing row read as no entry | `continuity-generations-store`: the failed-reads case |
| T2h | a second writer (the hold-off's UPDATE sets the column) | `single-definition/writers-map`: the column's one-writer case |
| T3a | the stored entry ignored, the episode form always | `continuity-renewal-acts`: the three residual cases, the shadow-written note's case, and fix round 1's edge case ("the stored entry's edge": its note 1 ms before the entry is sealed by the episode form when no walk claimed a call; review 5673's A-1) |
| T3b | no stored entry read as "any note" | `continuity-renewal-acts`: the fallback's window case (walk B) |
| T3c | no stored entry read as "no note" | `continuity-renewal-acts`: both fallback cases |
| T3d | the entry window takes any note | `continuity-renewal-acts`, six cases: the three residual cases, the shadow-written note's case, wave 357's fix F and G case, and the stored entry's edge case (fix round 1's re-measure; the reviewer measured the first five) |
| T3e | the entry window opens 1 s after the entry, in the decider | survives `continuity-renewal-acts`' walk cases (their notes come 5 s in); killed by `sim/mutation-floors` through F25's boundary case, and, since fix round 1, by the stored entry's edge case |
| T3f | the acts' wiring opens the window 1 s late (`entry.at + 1000` at `renewalActs.ts#sealWindow`; review 5665 A1, which measured it surviving) | `continuity-renewal-acts`: the stored entry's edge case (the note at the entry) |
| T3g | the acts' wiring opens the window 1 ms early (`entry.at - 1`) | `continuity-renewal-acts`: the stored entry's edge case (the note 1 ms before) |
| F25 | a note at the stored entry itself refused | `sim/mutation-floors` (`renewalFeed`), the decider set's window case |
| F26 | the entry form takes any note | `sim/mutation-floors` (`renewalFeed`), the decider set's window case |
| F10, F11, F24 | wave 357's episode-form mutants, re-pointed at the episode line | `sim/mutation-floors` (`renewalFeed`), as before |
| T4a | the hold-off's `unread` arm counts nothing | `continuity-renewal-acts`: the hold-off case |
| T4b | the hold-off's `unread` arm logs "no longer live" | `continuity-renewal-acts`: the hold-off case |
| T4c | the feed's `unread` arm folded into "moved on", with no count | `continuity-renewal-acts`: the feed case |
| T4d | the feed's `unread` arm counts nothing | `continuity-renewal-acts`: the feed case |
| T5a | a window read failure folded into `not-stored` | `continuity-renewal-acts`: the seal read-failure case |
| T5b | the read's detail dropped from the line | `continuity-renewal-acts`: the seal read-failure case |
| T5c | the step-into-`checkpointed` seal's failure counts nothing | `continuity-renewal-acts`: the seal read-failure case |
| T5d | a failed entry read taken as "no earlier episode" | `continuity-renewal-acts`: the seal read-failure case |
| T5e | a failed episode read taken as "no earlier episode" | `continuity-renewal-acts`: the seal read-failure case |
| T5f | `renewEpisodeBefore`'s "does not read" arm answers the value | `continuity-checkpoint`: the "does not read" case |

## 4. Carries

- **The seal's three older reads keep their inherited collapse** (review 5622 F3, not widened, as the brief said). A
  failed read of the live notes, the handover note or the rulings still answers `not-stored` and is logged as "the
  checkpoint could not be stored", the words of a failed write.
- **`renewEpisodeBefore`'s "does not read" branch is reachable only through the statement's answer.** SQLite orders every
  TEXT value above every number, so a stored text episode never passes `episode < ?`. The store case answers the read
  from a stub database; the branch stays as a guard.

## 5. For the ledger and the spec (the coordinator's pull request)

- The residual of wave 357's departure 4 (calls 4627 and 4671; `renewal-follow-ups.md` section 8, "What stands (F2)" and
  "The residual's measured width") is closed for every walk that entered `checkpointed` after migration 170: a later
  walk that writes no note seals none of an earlier walk's note, claimed or not, live or shadow. Only a walk that
  entered `checkpointed` before the migration still reads the episode form; one walked by an older build after a
  rollback reads an earlier walk's stored entry where one stands (section 1, "Why the fallback cannot narrow the
  window"), and the episode form where none does.
- §3.3.11 and Table 3.3.11a's `checkpointed` row: the checkpoint takes the handover note only when it was written at or
  after the walk's stored entry into `checkpointed` (`continuity_generations.checkpointedAt`, migration 170); with no
  stored entry, after the generation's newest earlier renew episode.
- Migration slot 170 is this pull request's, as measured against `origin/main` 4d9e8f888e at fix round 1's merge. Other
  open pull requests add a migration too; whoever lands second renumbers.

## 6. Fix round 1 (review 5665)

| Finding | What changed |
|---|---|
| F1 | `origin/main` moved to 4d9e8f888e, where #4683 holds migration 169, and the branch conflicted in `schema.ts` and the four count and rewind files. The coordinator named the conflict, so the branch merged `origin/main` once (a merge, no rebase). The entry is now 170, and everything listed under "The migration slot" moved with it. In the rewind chains, this entry is undone first, then main's 169. |
| A1 | A new acts case, "the stored entry's edge": in one generation a note is planted at exactly the stored entry and is sealed; in another, a note 1 ms before the entry is not. The wiring mutants at `renewalActs.ts#sealWindow` (T3f, T3g) now go red there, and so does the decider's T3e. |
| A2 | `checkpointedEntryOf` takes only a safe integer, as its comment and section 1 say; a stored REAL such as 1.5 is a failed read. The failed-reads case plants `1.5` beside `'soon'` (T2f'). The red was seen first: the case answered `{ok: true, at: 1.5}`. |
| A3 | T3d's row names all six cases it turns red. |
| A4 | The NULL fallback case's comment now describes its two walks. |
| A5 | No change (an existing citation re-punctuated in `coord-db`'s comment). |
