# Collaboration 6.1 A: the produced clock (overlord wave 338, run 5069)

Task note for the ledger. Plan: `docs/superpowers/plans/2026-12-05-overlord-collab-produced-clock.md`. Spec:
`docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` §6.1, §6.4, the §6.5 A rows and §8.1's X2 and X6.

## What shipped

The stall watch's quiet clock for a run worker restarts on what the worker produced: its assignment, a move of its branch
tip, a main turn that did work, an interrupted or failed turn, or mail it sent that is not a stall-check reply. A nudge, a
brief, other inbound mail, and a turn that only ran the mail client restart nothing. The row `stall-produced` on the Shadow
lanes card is seeded `shadow`. In shadow the verdict is today's, and the feed records where the new clock would have rung
sooner, and where such a ring would have been false. Live moves r1's due time and the start r1's body names, and nothing
else: the timer hold, r2, r3 and the delegate holds keep today's inputs (C6).

## X2, settled as a table

The plumbing grammar (`turn_tools` in `ccd/lib/transcript.jq`) is pinned by `server/test/fixtures/plumbing-grammar/cases.json`,
119 rows, each plumbing form beside a work twin, run against every jq the machine has (`ccd-plumbing-grammar.test.ts`).
Settled as plumbing: a heredoc or here-string body to a client call (quoted, unquoted, `<<-`), a `printf` or `echo` piped
into the client, one level of `NAME=$(<client call>)`, and the redirections `>&1`, `>&2` and `>/dev/null`. Settled as work:
a single `&`, an unquoted `#`, every other substitution, a backtick, `$'…'`, a parameter expansion that can run code, a
backslash-newline in a heredoc delimiter or an unquoted body, a client variable reassigned, a quoted name before `=`, a prefix
assignment of `BASH_ENV`, `ENV`, `PATH`, `LD_PRELOAD`, `LD_LIBRARY_PATH`, `SHELLOPTS`, `PS4` or `IFS`, any other redirection,
and a command longer than `tt_max` (8192). The forms the grammar still counts as work keep their cases in
`ccd-transcript-turn-reply.test.ts`. An adversarial review found eight holes in the first round; the fix round closed all eight.

## X6, two writers and the word `none`

- **The turn marker** (`_hook_turn_mark`'s `TURN_MARK_PROGRAM`, its one writer) states `producedAt` on a child's line only:
  a time (a done with work, a done whose count is unmeasured, any failed turn), or the word `none` on a child's first line
  (measured, no work yet). A done with no tools whose turn-end word is `nothing` carries the last value, as does every other
  kind. A plain row's line never carries it. Absence means an older hook, and the reader answers it `unmeasured`
  (`server/src/turnmark.ts`, C12: three conditions, never an overloaded null).
- **The tip row** `run_tip_seen` in `coord.db` (migration 164, provisional slot: it moves to 165 at the land-sync after #4357) holds a run's last measured branch tip and
  when it was first seen. One door, `runTipStore.ts#noteRunTip`, reached by the produced lane alone through `CoordStore`'s
  delegate of the same name; it answers the time it holds, so no reader of its own exists.

## Departures (issued 2026-12-05)

D-9384 `unmeasured-turn-restarts-the-clock`, D-9385 `interrupted-turn-restarts-the-clock`, D-9386
`first-tip-sighting-counts`, D-9387 `tip-seen-is-its-own-table`, D-9388 `produced-at-carries-across-sessions`, D-9389
`failed-turn-restarts-the-clock`, D-9390 `plumbing-grammar-jq-only`, D-9391 `produced-clock-moves-r1-only`, D-9392
`x2-forms-settled-as-table`. Each is defined in the plan's `## Deviations found`.

## Cost (§6.4)

- **The lane:** no tip read and no registry read unless the clock is consulted (a quiet run worker with the ball, a
  readable marker). A consulted run costs up to three ref reads (`readBranchTip`: the loose ref file, one read, else
  `packed-refs`) and one `coord.db` row; the branch comes from the tick's own registry rows (`doneBranchFrom`), never a
  read of its own. Pinned by the counting IO in `stall-produced-lane.test.ts`.
- **The hook:** one builtin file test (`$REG/<id>.child`) and some jq text, no new fork. 40 Stops, `CCRC_PERF=1`, same box,
  load 15 to 20: main's hook a child row at median 169 to 286 ms, a plain row 80 to 119 ms; this branch's a child row at
  111 to 283 ms, a plain row 75 to 139 ms. The spread is the load; no run shows this branch slower than main's.
- **The grammar on the turn budget:** the longest form it reads is a command at `tt_max`; a heredoc of 8182 characters
  counts as plumbing at a median of 116 to 301 ms a call, against 31 to 96 ms for the short form (process start included).
  `tt_budget` (32768) admits four such calls in a turn, so a turn's worst case is about four times the long median. Main's
  grammar counts this form as work early, so it has no like-for-like number.
- **`stall.ts`:** 1503 code lines against its cap of 1513 (1501 at base). `watch.ts`: 6785 (6782 at base).

## What shadow measures (§9), and its two denominators (C8)

- **Numerators, from the feed:** `stall-produced:<run>:<episode>` lines (would have rung sooner; the body names the lead
  time) and `stall-produced-false:<run>:<episode>` lines (that ring would have been false: the worker produced before today's
  r1). One line per episode each, deduplicated against the feed archive.
- **Denominator one, runs with a measured produced start:** bounded above by the week's `run_tip_seen` rows, one per run the
  lane consulted and whose tip it read. A start also needs `producedAt` on the marker and a `dispatchedAt`, so the true count
  is at most that.
- **Denominator two, child turns with unmeasured counts** (where D-9384 restarts the clock): this PR records no count of
  its own. The turn-end report of the sibling wave (#4359) carries `tools` absent or `toolsCut: true` for those turns, and is
  the place to count them once it lands. Until then this denominator is unrecorded, and a week with no false ring says
  nothing about those turns. Mailed to the coordinator as a residual.

## Mutation rows (each by hand with Edit, seen red, reverted)

`mutation-run.py` mutates Python only, so every row here was made by hand.

- **Task 1, first round** (13): unquoted body inert, `<<-` strip ignored, body opened early, second heredoc accepted, lines
  after the delimiter unread, unquoted `#` as text, feeder with a redirection, feeder with `|&`, only the first assignment
  judged, inner call blind to client variables, substitution naming a client variable, single `&` as a separator: killed.
  **Assignment rule recursing past one level: survived.** Two guards (the open's nest check and the marker check) each stop
  nesting, so no single edit reaches it; removing both is two edits.
- **Task 1, fix round** (8): backslash-newline test removed, dash past the first character, `tt_pe` always false, `$'` test
  removed, reassignment keeping the name, write flag ignored, quoted-name flag off, prefix check removed: killed.
- **Task 2** (9): set on zero tools, carry only for the same session, write on a non-child, drop on clear, `none` over an
  older hook's line, no `none` on a fresh child, an absent count not setting, the failed arm's child check, and the
  `tet_word` seam (a `nothing` Stop setting): killed.
- **Tasks 3 and 4** (12): a junk value condemning the line, the bound check, `none` as absent, a stall reply as produced,
  the watch-notice exclusion, an unmeasured tip as 0, absent as `none`, inbound mail added back, the interrupted term, the
  `dispatchedAt` term, the ball gate, a false ring without `r1Sent`: killed.
- **Task 5** (3): the same tip rewriting `seenAt`, the seed row `live`, a rewind fixture without its drop: killed.
- **Tasks 6 and 7** (9): shadow answering with `producedFrom`, the tip read before the gate, the gate ignoring `mark.ok`,
  a feed line without its dedupe, would-ring when both are due (the lane and `producedWouldRing`), the false ring with
  `r1Sent` forced false, the timer hold reading `producedFrom`, `stallCheckMail` ignoring it: killed.

## Harness dependence

None added.
