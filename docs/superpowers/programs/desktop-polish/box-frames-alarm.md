# Wave 198: the box frames alarm, so a new build's input box in another form is said in one word

Task note for desktop-polish wave 198. The plan is `docs/superpowers/plans/2026-11-28-box-frames-alarm.md`, after section 7
of `docs/superpowers/plans/2026-11-26-box-frames-recipe.md`. The capture's owner, the Overlord coordinator, said yes to
packets 1 to 3 (call 1963, with its changes A and B), to packet 4 (call 1966) and to the box-side hold (call 1968). The
coordinator ruled step 1 (its mails "step 1 ruled" and "the hold ruled"). Claims are labelled **measured**, **read** (from
the code) or **inferred**. Nothing here ran Claude Code, started a capture or reached the real test box: every case drives
fakes over fixture homes.

## 1. In short

- **The shape** (`shared/framesShape.ts`, L0, pure). A reduced frame becomes one token per row: `R` a rule row with its label
  skeleton, `C` a chip with its skeleton, `G` a row that starts with the prompt glyph, `T` a row of our own text (the
  reducer's own rule 2 test, by its exported `oursSquashed` and `rowIsOurs`), `B` a blank row, `X` any other row as its
  indent and edge characters only. `~` marks dim on `C`, `G` and `T`, and `|` marks a `G` or `T` row that holds the
  vertical border; a rule label keeps its corners (both from fix round 1). Above the box's top rule, each run of `X` rows and
  each run of `B` rows collapses. One cursor token ends the list. The hash and the shape version are 16 hex, by the recipes'
  own FNV rule (`framesCapture.ts#fnv1a`, now exported, so the frames files keep one copy).
- **The standing** (`shared/framesStanding.ts`). The status read `GET /api/testbox` answers `frames` beside `delivery`, one
  of four kinds: `standing`, `no-trusted-build`, `held`, `unreadable`; absent reads `unknown`. A standing names the newest
  trusted build, the build it was compared against (`against`, or null), one of five form words (`same-form`, `new-form`,
  `first-form`, `not-compared`, `incomplete`), the differing frame ids, and a refusals word (`none`, `refused`,
  `over-cap`, `refused-and-over-cap`) with the refused and over-cap frame ids. Only fixed words, build names and frame ids
  leave the server.
- **Storage.** One added column, `claude_build_frames.shape`, by its own migration: the shape version, the hash and the
  row's `at`, never the tokens (change A). The status read's store read is text-free and bounded to five builds (change B).
- **The hold.** `FRAMES_RECIPE_COMPLETE`, a constant beside the recipe's cases, true on `main`. Section 4.
- **Carried from #3487's reviews.** The lane's version mismatch is now one warn line per attempt, and a case reads the
  `settings.json` the runner writes.
- **Nothing that exists moves.** The send, the trust recipe and the delivery recipe are untouched:
  `DELIVERY_RECIPE_VERSION` printed `da16fe2f55551e0b` before the first edit and after the last. This wave leaves the
  reducer's answers as they were: `FRAMES_RECIPE_VERSION` printed the same before and after its edits. Wave 197 (#3686)
  then moved it on `main`, and on this branch merged with that `main` it prints `497e2fd1732fcb5d`, as `main` does.
  `FRAME_SHAPE_VERSION` printed `63995109e58f3505` before and after that merge. With the border kept (fix round 1) it
  prints `1e927e9e1f7e0592`; no shape was ever stored, so the move costs nothing. Wave 202's probe rows move it once more,
  to `0c5ce52bcb608c17` (section 12; the branch's earlier values `b99d2d96ff79c72a` and `98742f3f5818492b` were never on
  `main`).

## 2. What the status read carries, and when

| Newest trusted build | `against` (newest older complete build, within the bound) | Compared | Differing | Word |
|---|---|---|---|---|
| any | any | any | one or more | `new-form` |
| not all 52 parts current | any | any | none | `incomplete` |
| complete | null | 0 | none | `first-form` |
| complete | a build | 0 | none | `not-compared` |
| complete | a build | 1 or more | none | `same-form` |

- `new-form` wins over `incomplete`, so the first differing part says so before the other 51 are framed.
- `first-form` means one thing: no earlier complete build within the read's bound. `not-compared` (the coordinator's ruling 4)
  means an earlier complete build exists but no frame compares: another shape version, or every frame of one side refused,
  over the cap, unsettled or unshaped. The reader can tell `first-form` from `not-compared` by `against`, and cannot tell
  `same-form` from `not-compared` by shape (only the decider knows whether any frame compared), and does not try.
- A frame compares when, in both builds, its part is current, its outcome is `drawn`, the receiver's check was `clear`, and
  its stored shape is at this side's shape version.
- The refusals word reads the newest build's current parts only: `refused` holds a frame the box's reducer or the server's
  check refused (a check word the store cannot read counts as refused), `overCap` one over the cap. An unsettled frame is not
  compared; with a clear check it is in neither list, and the frames read shows it, and with a check that refused it is in
  `refused` (wave 202, section 12).
- **Measured on 2026-11-28 by the capture owner:** no frame is on record yet, so the read meets `no-trusted-build`,
  `incomplete` and `first-form` long before two full sets. Each has its own cases: no row at all, attempts only, another
  recipe version, rows of an untrusted build, a complete newest build alone, one whose older complete build is past the
  bound, one whose older complete build compares nothing.
- **Size, measured by a case:** at 64-digit build names and every frame listed, under 4 KiB.

## 3. Storage and its cost

- **The migration** adds `shape TEXT` to `claude_build_frames` and nothing else, at the first slot `main` leaves free:
  139. It was cut at 136 on `main` at ee21bf76ce (135 entries). The act rows (#3664) then landed at 136 as 1a2471681e, my
  merge probe exited 1 on the schema and the two count suites, and I absorbed `main` once and renumbered to 137, the first
  slot `main` left free (the coordinator's notice). The label queue (#3641) then landed at 137 as 1ca7c235e1, the probe
  exited 1 on the same three files, and I absorbed `main` again and renumbered to 138, re-deriving the two count pins and
  the two undo lists. After this PR was accepted at 138, the request ids (#3656) went first, by the coordinator's choice,
  and landed at 138 as 34a9b44e33. I absorbed `main` a third time at that commit and renumbered to 139, behind main's 138,
  which stays as `main` wrote it; the coordinator gives 139 to this PR by agreement with that programme. The same lines
  moved again: the entry's banner and its must-print line, both count pins, the two undo lists and the limit samples
  store's figure. An older build opening the file takes rule 3 and never names the column.
- **The binding.** The store writes `{version, hash, at}` with the row's own `at`, and reads a shape whose `at` is not the
  row's as none. An older build's upsert does not name the column, so a part it re-records reads unshaped, never as the old
  shape (a case drives that upsert).
- **No tokens** (change A). The tokens keep a rule label's and a chip's words, which would outlive the four-build text
  bound. A later surface that wants a row-by-row difference computes them again from the kept text. A case plants a marker
  in a rule label and finds it in no stored shape.
- **The bounded read** (change B), `claudeBuildFrameShapes(builds)`: the rows of the newest trusted build and of up to
  `FRAMES_STANDING_OLDER` (4) older trusted builds, never `text`. A complete build older than that is not read: the word is
  then `first-form`, `against` null. **Its cost, measured** (2026-11-28, the fleet box at load 6.5, a fixture store of 20
  framed builds of 52 parts, each frame 20 KiB): the read and the decider together took a median of 2.2 ms, 2.9 ms at the
  90th percentile and 3.2 ms at most over 30 runs, reading 260 of 1,040 rows; the answer was 144 bytes. The whole-table
  read with text, for comparison, took 86 ms: **indicative only** (wave 202, review 4267 F8), because no script for it was
  committed and review 4267 measured about 19 ms on a like fixture. The design rests on the bound, not on this figure.

## 4. The recipe's hold

**What held the unfinished recipe last time.** Between the frames recipe's release and its width follow-up, the server and
the test box held the same unfinished recipe version, so no version check could see it; only the build's absence on the box
kept it from running.

**What holds the next one** (three lines, the capture owner's call 1968):
- the server's hold stops the send: `framesLane.ts#nextFramesJob` names no frames job while `FRAMES_RECIPE_COMPLETE` is false;
- the box's hold stops the run: the test box's own service process reads its own tree's constant
  (`agent/src/testbox/captureDesk.ts#frames`, which `service.ts` asks before it queues a frames submission) and refuses the
  submission at the frame with the existing words, which the lane records as not run; the fleet agent's forwarding arm
  (`agent/src/testboxOp.ts`) never consults it, because its tree can stand at a third release;
- the version check stops a result of another recipe from being stored.

**Who moves it.** A change to the recipe that its own review or its coordinator ruled must not meet a real capture yet lands
with the constant false; the follow-up that lifts that ruling sets it true. It is a fact about the code, not a switch on a
box, and not part of the recipe's version (a case pins that the version function never names it). **The coordinator's
standing request:** when the coordinator rules that a recipe change lands with a limit that must not meet a real capture,
its ruling says "with the hold down", and a review of that pull request checks the constant.

**A held recipe is never silent.** The status read answers `{kind: 'held'}`, before either store read is made, so a held
recipe costs no read and never answers `unreadable` (the capture owner's condition 1). The frames read does not carry it,
and no log line is written: the lane passes every minute.

## 5. The warn line

Where the lane returned silently on a result at another recipe version, it now writes one line per attempt:
`ccrc-server: frames capture: <build> part <part>: the test box ran frames recipe version <box>, this server's is <server>;
no row is stored, asked again after the spacing`. Both versions are 16 hex by the one reader's own check. **Measured by the
capture owner:** the server box and the test box's tree stand at different releases for hours during a rollout, so this
line is the normal state then, not news, and it is no louder than one line per attempt.

## 6. What the alarm cannot see

It says "changed", never "fine".
- **Words of other rows**: the banner, hints, notices, an earlier turn's text. A rule label's and a chip's words are kept,
  with each digit run as `9` (the coordinator's ruling 2: the send parses that label, and a change of its words is what
  broke the send). **A stated limit:** a rule label whose words varied from run to run of the same build would read as a
  new form. **Measured:** none of the recorded panes has one. Over the 160 pane fixtures (`server/test/fixtures/panes/`),
  280 of their 300 rule rows have no label at all; the other 20 are an ask dialog's table borders and option rows, all
  fixed text.
- **What a wrong anchor costs.** The box's top rule is the rule row above the lowest one (the coordinator's ruling 1). If a
  build draws a separator inside the box, the separator is the anchor, and `X` and `B` runs between the box's first rule
  and the separator lose their counts; `R`, `C`, `G` and `T` rows never do (pinned).
- **A short other row whose text, spaces removed, is a run of one of our texts reads as `T`**, by the reducer's own rule 2
  (measured: a lone `a` is a run of the drafts' filler). Two builds that draw such a row alike still agree.
- Behaviour a settled frame does not show: when an Enter submits, paste detection's timing, key handling, what the send does
  next. The delivery recipe measures the send.
- Anything outside the 52 frames: other sizes and drafts, macOS, a real model or account.
- Colour, except dim on chip, glyph and our-text rows.
- A change inside a row the reducer replaced: it keeps its class.
- An unsettled, refused or over-cap frame is not compared. The refusals word reports the last two for the newest build
  only; on the `against` side no word reports them.
- Two builds wrong in the same way.
- Three exposures that can only read as a change, never as fine (review 4238's F4):
  - a right-aligned or centred row from the top rule down keeps its indent, and its indent carries its text's length;
  - a rule row's whole remaining text is its label, so a banner row with a separator drawn as a rule keeps its left
    column's words;
  - a null cursor on a drawn frame is part of the shape (`@-`), so a build that drops the cursor reads as a new form.
- **The border is seen** (fix round 1): a rounded box and an open box of plain rules differ even with no cursor, because
  a rule label keeps its corners and a glyph or text row that holds `│` is marked `|`.
- **Across a recipe version change**, older builds are never framed again (no back-fill), so the first build framed at a new
  recipe version reads `first-form`. Wave 197 (#3686) changed the reducer and its version, so the first build framed at
  the new version reads `first-form`. **Across a shape version change**, a stored shape at another shape version compares nothing
  (`not-compared`), and rows recorded before this migration have no shape.
- `against` is the newest older COMPLETE build within the bound: a build superseded before its 52 parts finished, or one
  past the four older builds read, is never compared.

## 7. Departures (legitimately different, for the ledger)

- **frames-shape-chip-label**: the paste label in `framesShape.ts` beside the send's `PASTE_CHIP`, because an L0 file cannot
  import `server/src`; a text case holds the two equal.
- **frames-shape-dim-walker**: the shape reads one row's dim attribute by walking its SGR state, a different question from
  the send's `undim` (which removes dim runs from a draft), on the other side of the ring boundary.
- **frames-shape-text-free-read**: a second read of `claude_build_frames`, text-free and bounded by builds, because the status
  read runs every 30 seconds and the table holds up to 14 MiB of text; the same owner and the same parsing helpers
  (`wholeOf`, shared by both reads).
- **frames-shape-anchor**: the box's top rule as the collapse anchor instead of section 7's "last R-over-G pair" (the
  coordinator's ruling 1).
- **frames-recipe-hold**: one constant read in three places (the server's job decider, the status read's decider, the test
  box's own desk), one fact about the code, never a runtime switch.

## 8. The packets and the shared hunks

- **The reducer's two exports** (`oursSquashed`, `spans` exported, `reduceOnce` calling `oursSquashed`): one hunk against
  `main` ee21bf76ce, carried byte for byte on this branch and on wave 197's (its commit a6087621f2, not pushed when I
  measured). Whichever lands second keeps one copy. The reducer's answers do not move (`FRAMES_RECIPE_VERSION` unchanged on
  both branches).
- **The five files the request ids worker holds** (`schema.ts`, `store.ts`, `routes.ts`, `coord-db.test.ts`,
  `limit-samples-store.test.ts`): one diff packet, its yes, applied as one commit. Its own branch carries a migration at 136
  too and moves the same count pins, so those lines conflict textually; the second to land re-derives them. After the
  packet, the route's two added lines moved once more on this branch for packet 4 (the read wrapper), inside the hunk I
  added and touching none of its lines.
- **`framesLane.ts#isCurrentFrames`** takes a narrower type (the four fields it reads), so the standing's text-free rows are
  judged by the same rule; no behaviour change.
- **Packet 5, the capture owner's yes to four hunks** (its mail of fix round 1, call 2086), which packets 1 to 4 had not
  spelled out, as review 4238 found:
  - `framesCapture.ts#fnv1a` exported, its body unchanged; the recipe version's pin stays;
  - `isCurrentFrames`'s narrower parameter type, above;
  - the existing `claudeBuildFrames` read moved onto `wholeOf`: the same values, the row's key order changed, accepted;
  - the frames read wrapper in `routes.ts`.
- **What can reach the wrapper's log line** (the owner's one condition on the fourth): the build records read (SQL only,
  no JSON parse), the frames shapes read (SQL, and two parses, the record's and the stored shape's, each swallowing its
  error) and the decider (pure, over fields the store already parsed). So a thrown message names SQL or a field, never a
  stored value, and the line keeps its message.

## 9. The mutation round

Run by hand, as the recipe note's was: each mutant applied to its file, its named test file run once through the supported
runner, the file restored byte for byte by a scratch script (not in the tree; this table is the record).

**60 mutants, 60 killed, measured** on this branch at a99c4f75b4 plus two cases added in the round (the colon form followed
by dim, S16; a row with a stored shape that is not drawn or not cleared, T07, which no case reached before). A02 reds five
cases of its file; A02b runs it against the settings case alone, which reds. Each row: the mutant's id names what it
breaks, its file, the test file run, and the first case named red.

**Fix round 1 (review 4238), measured on the round's tree:**
- five new mutants, 5 killed: S22 to S25 (each half of the border, and the side mark on each of its two classes) and T10
  (an unreadable check word not counted as refused, the review's M2, which no case reached before);
- the shape file's 21 earlier mutants, run again on the new rule: 20 killed, and S03 retired, because the rule now does
  what S03 did; S22 is its inverse.

So the table now holds 64 live mutants, 64 killed.

**Wave 202 (section 12), measured on a scratch clone:** ten new mutants, 10 killed; the table now holds 74 live mutants, 74
killed. R05, R06, H05, T22 and T23 were each run against the file's suite as it stood before the wave too, and stayed green
there. S26 to S29 take back the four rules the probe table left out: on the old probe table each kept the version
(a scratch case pinning `1e927e9e1f7e0592` stayed green), and on the wave's first table each moved it; the class cases
named here red them too. S30 drops those four probe rows and reds the version case that holds them. T08 (compare at any
version) was run again and reds the old-version case as well as its own.

**Wave 202 fix round 1 (review 4340), measured on a scratch clone:** four more rows here, G01, T24, T25 and T26, 4 killed,
so this table holds 78 live mutants, 78 killed. Besides them, every rule-part of the shape file has its own take-back,
P01 to P60, in section 12's rule-part table: 60 killed, each by the version pin and in the shape suite, and three controls
(N01 to N03) that change no token and stay green, as they must. Some P rows repeat an S row above under their own id.

| Mutant | File | Test file | Red case (first named) |
|---|---|---|---|
| S01-rule-class | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a rule row is R with its label skeleton |
| S02-label-digits | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a rule row is R with its label skeleton |
| S03-label-corners | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | retired at fix round 1: the label keeps the corners now, so its mutant is the rule; S22 is its inverse |
| S04-chip-class | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a chip row is C with its skeleton, g when it is on the glyph row |
| S05-chip-glyph-mark | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a chip row is C with its skeleton, g when it is on the glyph row |
| S06-glyph-before-ours | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a glyph row is G, the older glyph too |
| S07-ours-class | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a row of our own text is T, by the reducer's own rule 2 test |
| S08-blank-border | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a blank row is B, and B\| when it holds a border character |
| S09-other-indent | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | any other row is X with its indent and edge characters |
| S10-other-edges | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | any other row is X with its indent and edge characters |
| S11-anchor-lowest | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a blank row is B (and the anchor cases) |
| S12-no-collapse | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a longer banner or scrollback above the box is the same shape |
| S13-runs-merged | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a longer banner or scrollback above the box is the same shape |
| S14-dim-on-decoration | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | dim on decoration only is not dim |
| S15-colour-index | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a colour index of 2 is not dim |
| S16-colon-form | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a colour index of 2 is not dim (the colon form followed by dim) |
| S17-dim-off-22 | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | dim on decoration only is not dim |
| S18-cursor-from-top | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | its row is counted from the box's top rule |
| S19-trailing-line | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a trailing empty line, as a pane read ends, is not a row |
| S20-version-fixed | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | the version is computed from the rule's answers on its probes |
| S21-chip-label | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | the send's PASTE_CHIP is the escaped label followed by a digit run |
| S22-corners-dropped | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a rule row is R with its label skeleton: rule characters gone, corners kept (and example 1, the border cases) |
| S23-side-mark-dropped | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a glyph row is G … and a border, which marks it \| (and our text's T\|, the border cases) |
| S24-side-mark-glyph-only | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a row of our own text is T … and T\| inside a border |
| S25-side-mark-text-only | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a glyph row is G … and a border, which marks it \| |
| T01-shape-checked | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | an unsettled, over-cap or refused frame, or one the server's check refused, is not shaped |
| T02-shape-drawn | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | an unsettled, over-cap or refused frame is not shaped |
| T03-bound | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | the newest trusted build, then the four newest trusted ones older than it |
| T04-against-complete | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | against is the newest COMPLETE older build |
| T05-fifth-word-folded | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | an older complete build that compares nothing: not-compared |
| T06-new-form-waits | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | new-form wins over incomplete |
| T07-compare-unchecked | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | a row that carries a shape but is not drawn, or was not cleared, is not compared |
| T08-compare-any-version | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | an older complete build that compares nothing: not-compared |
| T09-refused-by-check | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | a refusal by the server's check counts as refused |
| T10-unreadable-check-not-refused | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | a refusal by the server's check counts as refused (the `checked: null` row) |
| T21-over-cap (named T10 until wave 202, review 4267 F3) | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | none, refused, over-cap, both |
| T11-stale-news | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | only the newest build's current parts count |
| T12-reader-against-older | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | refuses a standing whose keys, builds, words or lists are wrong |
| T13-reader-new-form-iff | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | refuses a standing whose keys, builds, words or lists are wrong |
| T14-reader-against-words | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | incomplete stands with or without an against build; first-form only without |
| T15-reader-refusals-agree | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | refuses a standing whose keys, builds, words or lists are wrong |
| T16-reader-disjoint | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | refuses a standing whose keys, builds, words or lists are wrong |
| T17-reader-order | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | refuses a standing whose keys, builds, words or lists are wrong |
| T18-reader-held | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | absent is unknown; the plain kinds read with exactly their key |
| T19-held-after-reads | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | held: neither read is asked |
| T20-stored-shape-keys | `shared/framesStanding.ts` | `server/test/frames-lane-store.test.ts` | a shape that does not read whole is none, never an error |
| H01-decider-hold | `shared/framesLane.ts` | `server/test/frames-lane-decider.test.ts` | held, the decider names no job in any state where it would |
| H02-lane-hold | `shared/framesLane.ts` | `server/test/frames-lane-capture.test.ts` | every trust and delivery job goes out as with the hold up, and no frames job does |
| H03-hold-in-version | `shared/framesCapture.ts` | `server/test/frames-capture.test.ts` | the version function never names the hold |
| H04-route-held-reads | `shared/framesStanding.ts` | `server/test/frames-standing-route.test.ts` | the recipe held: held, and neither store read is made |
| L01-warn-line | `server/src/buildCaptureLane.ts` | `server/test/frames-lane-capture.test.ts` | another recipe's version is one warn line |
| L02-lane-shape | `server/src/buildCaptureLane.ts` | `server/test/frames-lane-capture.test.ts` | a drawn frame the check cleared is stored with the shape |
| D01-at-binding | `server/src/coord/claudeBuildFramesStore.ts` | `server/test/frames-lane-store.test.ts` | an upsert that does not name the column leaves the shape unbound |
| D02-tokens-stored | `server/src/coord/claudeBuildFramesStore.ts` | `server/test/frames-lane-store.test.ts` | recordFrames stores exactly those three |
| D03-upsert-keeps-shape | `server/src/coord/claudeBuildFramesStore.ts` | `server/test/frames-lane-store.test.ts` | a re-record with none clears the old one |
| D04-read-unbounded | `server/src/coord/claudeBuildFramesStore.ts` | `server/test/frames-lane-store.test.ts` | only the named builds' rows |
| D05-read-carries-text | `server/src/coord/claudeBuildFramesStore.ts` | `server/test/frames-lane-store.test.ts` | recordFrames stores exactly those three (and the text-free case) |
| D06-shape-on-unread-row | `server/src/coord/claudeBuildFramesStore.ts` | `server/test/frames-lane-store.test.ts` | a row the reader does not accept has no shape either |
| R01-route-no-frames | `server/src/coord/routes.ts` | `server/test/frames-standing-route.test.ts` | with a session: the standing for the build the lanes name |
| R02-route-throw-fails-block | `server/src/coord/routes.ts` | `server/test/frames-standing-route.test.ts` | a shapes read that throws: unreadable, the block and delivery still answered |
| R03-route-no-log | `server/src/coord/routes.ts` | `server/test/frames-standing-route.test.ts` | a shapes read that throws: one log line |
| R04-route-error-on-wire | `server/src/coord/routes.ts` | `server/test/frames-standing-route.test.ts` | a shapes read that throws: the error not on the wire |
| A01-box-hold | `agent/src/testbox/captureDesk.ts` | `agent/test/testbox-capture-desk-frames.test.ts` | a box at a held tree refuses the submission at the frame, and runs nothing |
| A02-settings-status-line | `agent/src/testbox/captureRunner.ts` | `agent/test/testbox-capture-runner.test.ts` | a capture of a good build passes (five cases) |
| A02b-settings-case-alone | `agent/src/testbox/captureRunner.ts` | `agent/test/testbox-capture-runner.test.ts` | the settings.json the runner writes names the recorder for every event and the status line |
| R05-route-newest-only (wave 202) | `server/src/coord/routes.ts` | `server/test/frames-standing-route.test.ts` | two complete builds recorded through the store: same-form against the older, and new-form naming the one frame drawn otherwise |
| R06-route-rows-dropped (wave 202) | `server/src/coord/routes.ts` | `server/test/frames-standing-route.test.ts` | two complete builds recorded through the store: same-form against the older, and new-form naming the one frame drawn otherwise |
| H05-held-after-records (wave 202) | `shared/framesStanding.ts` | `server/test/frames-standing-route.test.ts` | the recipe held: held, and the frames standing asks neither store read |
| S26-x-edges-taken-back (wave 202) | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | any other row is X with its indent and edge characters, and none of its words |
| S27-old-glyph-taken-back (wave 202) | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a glyph row is G, the older glyph too |
| S28-label-whitespace-taken-back (wave 202) | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a rule row is R with its label skeleton |
| S29-open-chip-taken-back (wave 202) | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | a chip row is C with its skeleton, g when it is on the glyph row |
| S30-probe-rows-dropped (wave 202) | `shared/framesShape.ts` | `server/test/frames-shape.test.ts` | the four rules the probe table once left out each move the version when taken back |
| T22-unsettled-check-in-neither (wave 202) | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | an unsettled frame whose check refused is listed refused, and is not compared |
| T23-old-version-compared (wave 202; exercises the decider, and its answer through the one reader, not the route) | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | a stored shape at the shape version before wave 202 compares nothing |
| G01-literal-glyph-back (wave 202 FR1) | `shared/framesShape.ts` | `server/test/census-w7/pwa.test.ts`, `server/test/rings/pwa-one-owner.test.ts` | REAL promptGlyphSpellings(): 1; promptGlyphSpellings() 2 -> 1 |
| T24-stored-hash-unchecked (wave 202 FR1) | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | a hash or a version off the pattern, a missing or extra key, or another type is refused |
| T25-compare-unchecked (wave 202 FR1) | `shared/framesStanding.ts` | `server/test/frames-standing-route.test.ts` | a frame of the newest build whose check refused: … and the frame not compared |
| T26-compare-undrawn (wave 202 FR1) | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | a row that carries a shape but is not drawn … (and the unsettled case, now with a stored shape) |

## 10. Evidence

Every run here went through the test slice, one file at a time, on a box at load 7 to 11, whose slice killed workers for
memory on most of the longer files. By the coordinator's ruling, the evidence is three lists: what ran here, the timeouts
`main` shares (with both figures), and what is left to the quiet runners.

**What ran here.**

- At the build's head before the merge of `main` (`8dd06a47b0`), 121 test files: the suites of the files this wave wrote
  or changed, every test that reads one of them as text, and the guard suites the earlier loop reached.
  - 114 green: every frames suite (shape, standing, standing route, lane store, lane capture, lane decider, capture,
    reduce), the test box pins, the agent's three capture suites (desk frames, op frames, runner), the limit samples store,
    `routes`, the box token census, the auth gate, the anchors, citations, deviation-refs, docs-grammar, growth and
    file-split guards, the delivery and landing suites, the mail and ledger suites, `history-recall`, `secret-mask`,
    `run-cap-derived` and `review-cap`. Two of them, `mail-routes` and `stall-settings-route`, were green on a second
    run after one flake each (a worker killed for memory, and one timeout).
  - The other seven are the rows below.
- At the merge head (`d88281917c`, `main` at `1a2471681e` absorbed once and the column renumbered to 137): the server's
  typecheck (exit 0), then alone, the limit samples store (8 of 8), the frames lane store (35 of 35), the frames standing
  route (7 of 7), the frames lane capture (32 of 32), `sqlite-file` (18 of 18), `run-close-switch` (21 of 21),
  and `coord-db` with its count pin at 137 (155 of 155 on the second run; the first is the timeouts below), all green;
  `delegation-recovery` is in the last list.
- At the second merge head (`7e75fdb0b9`, `main` at `37648b312f` absorbed: wave 197's reducer and its recipe version, a
  clean merge): the server's and the agent's typechecks (exit 0), then alone, 18 of 18 files green: the reducer suite
  (157 of 157), the two single-definition files that read the shared reducer as text (`docs-l0` and `late-census`), the
  box frame fixtures, the frames transport and the test box frames route, every frames suite, the delivery lane capture,
  the test box pins and the agent's three capture suites.
- At the third merge head (`86715b41ba`: `main` at `1ca7c235e1` absorbed, the label queue at 137, the column renumbered to
  138), alone: migration-slots, the limit samples store (8 of 8), the frames lane store, the frames standing route,
  `run-close-switch` (21 of 21), ledgers-migration, the seven single-definition files that read the schema file as text,
  and the other readers of it the run reached, all green.
- At fix round 1 (`7365de3266`, on that merge):
  - the server's typecheck and the agent's tests-inclusive one exit 0 (the server's tests-inclusive one was killed by the
    slice's 6G memory cap twice, as review 4238's was, so CI's `typecheck (server)` is its reading);
  - the public-repo guards with one worker (`topology-clean` 62 of 62, `public-text` 20 of 20);
  - alone, 72 of 73 files green: every frames suite (shape 38 of 38), the limit samples store, `run-close-switch`,
    migration-slots, `ci-pipeline` (it reads the shape file as text), `sqlite-file` (18 of 18; it had timed out on three
    cases at load 12 on the merge head), `secret-mask` (green on its second run after a worker was killed for memory), and
    all 62 files under `rings` and `single-definition`;
  - `coord-db`: its count pins at 138 green; the slow delegation-tables cases timed out, two on the first run, then one
    (the failure-at-any-statement case, 129.9 s on `main` against the same 120 s bound), as below.

**Timeouts `main` shares** (each a vitest `Test timed out`, no assertion failed; no third attempt, by the ruling):

- `coord-db`, two cases, on this head's first run: the released-identity-reuse table at 22.6 s against its 20 s bound
  (20.0 s on `main` at `cc113350`, the same bound), and the failure-at-any-statement migration case at 135 s against its
  120 s bound (129.9 s on `main`). Both passed on this head's second run.
- `collect-lane-route`: 5, then 4, then 8 of 35 cases timed out at 20 s on this head; 4 of 35 on `main` at `cc113350`
  (370 s for the file), every one a timeout. This wave changes nothing the collector reads.

**Left to the quiet runners** (the full run on the pushed head):

- `approvals-routes`: 2, then 4 of 55 cases timed out on this head (411 s and 478 s, the slice killing workers); its run
  on `main` was killed six times for memory and measured nothing, so there is no figure to set beside it.
- `question-doors` (reads the routes file): one timeout with 20 of 72 cases run, then two with 41 of 72 run, a different
  case each time, the slice killing workers both times.
- `run-routes`: one timeout of 288 (2269 s), then a run stopped at 93 of 288 for memory.
- `coord-store`: 270 of 271 twice, a different single timeout each time (1533 s and 1884 s).
- `delegation-recovery` (opens the coordination database through the store this wave changes; it pins no schema version),
  at the merge head: 10 of 465 failed with 6 timeouts (1917 s), then 3 of 465, all three timeouts (1344 s), every one in
  its crash-injection matrix, the slice killing workers both times. Not measured on `main` here.
- `single-definition` and the other guard suites the earlier loop did not reach, which the coordinator's ruling stopped
  where it stood.

## 11. Process notes

- Two slips of the brief's file-tools rule: one test fix made with an interpreter rather than the edit tool, and one scratch
  scanner (the rule-label count of section 6) written with a heredoc. Neither touched a tracked file other than the test,
  which I re-read and kept.
- **The fast run on the first push was red, on two guard files I had not run** (the coordinator's ruling stopped the
  evidence loop before them):
  - the type gate over the agent's tests (`typecheck-tests`): the settings case cast a variable its closure assigned with
    `typeof`, which the narrowing had made `null`, so its fields read as `never`; the case now names its type;
  - the rings file on literal unions (`rings/wire-totality`): `FrameRowClass` was an exported union with no runtime list.
    It is now private to `shared/framesShape.ts`.
- **Who reads a row class outside `shared/framesShape.ts`: no one.** The class lives only inside the token, and the
  tokens leave the file only in a `FrameShape`. The one source caller (`shared/framesStanding.ts`) keeps only its
  `hash`, and the store keeps the version, the hash and the `at`, never the tokens. So no server or agent code parses the
  token's letters. The frames shape and standing suites read the tokens as strings only.
- **Lesson:** a worker who adds a test under `agent/test`, or exports a type from `shared`, runs those two guard files
  before the first push.

## 12. Wave 202: the carried findings of reviews 4267 and 4298

Desktop polish wave 202 closes the two test gaps and seven small points that #3709's second review (4267) and third review
(4298) left to a wave of their own. Nothing here is new behaviour: the five words, what the store writes, the status read's
key, the migration and the capture are as #3709 landed them. No route, wire field, migration, agent file, capture lane or
frames store file changed, and `shared/framesReduce.ts` was not touched. Every case below was run red first against its
mutant, on a scratch clone, never the tree.

**Item 1, the route's read of the stored rows (4267 F1, F7, F6).** Three route cases record two complete builds through
the store (`recordFrames`, all 52 parts each, the newest trusted build and the one before it), so the wiring's rows reach
the decider:
- "two complete builds recorded through the store: same-form against the older, and new-form naming the one frame drawn
  otherwise" asserts `same-form` with `against` at the wire, then re-records one part in another form and asserts
  `new-form` naming it;
- "a frame of the newest build whose check refused: the refusals word and its frame id at the wire, and the frame not
  compared" asserts `refusals: refused` and the frame's id;
- "a marker in a rule label of a COMPARED frame: the frame is named new-form, and the marker, the tokens and the hash
  reach no answer" (F7) proves the frame was compared (it is the one `differing` id) and that neither the marker, a token
  nor either build's hash is on the wire.

The two mutants review 4267 found green, R05 (the wiring reads only the newest build) and R06 (it makes the store call and
passes no rows), each red three of the ten cases and stay green on the suite as it was (seven of seven). F6: the held case
now counts both store reads through a store wrapper. Held, the trust records are read once, by delivery's own standing, and
the shapes never; with the hold up, the same route reads the records twice and the shapes once. It is renamed "the recipe
held: held, and the frames standing asks neither store read (the records only by delivery's own), so a throwing shapes
read answers held". H05 (the hold answered after the records read) reds it and is green on the old case.

**Item 2, a probe for every shape rule (4267 F2, the coordinator's design-level ruling).** The rule: every rule of the shape
grammar whose take-back changes a token has a probe row, and a mutant that takes the rule back moves the version. Four rows
join `frameShapeVersionOf`'s table: an other row with edge characters from the top rule down (`  ⎿  some words here`), a
glyph row in the older glyph (`>`), a rule label with whitespace runs inside it (`12   of<tab>345`) and a chip with no
closing bracket.
- **The version moves once: `1e927e9e1f7e0592` on `main` before, `0c5ce52bcb608c17` after** (fix rounds 1 and 2 below
  widened the table to the whole grammar before anything landed). The wave's first push printed `b99d2d96ff79c72a`, and
  fix round 1's push `98742f3f5818492b`; neither value was ever on `main`, and no shape was ever stored at either. The two import swaps of item 4 move nothing: with the four rows
  dropped, the version still prints `1e927e9e1f7e0592` (measured on the scratch clone).
- Measured on the scratch clone, before the rows: each of the four take-backs (S26 edges, S27 the older glyph, S28 whitespace
  in a label, S29 an open chip) left the version at `1e927e9e1f7e0592`; a control (dim taken back) moved it. After the
  rows, each of the four moves it (P33, P16, P07 and P12 in the rule-part table below).
- In the suite, "the four rules the probe table once left out each move the version when taken back: edges, the older
  glyph, whitespace in a label, an open chip" holds four mutants of the rules, each shown to act where its rule applies
  and nowhere else, and each must move the version; S30 (the four rows dropped) reds it.
- **A shape stored at the old version.** `comparable` takes a stored shape only at this side's `FRAME_SHAPE_VERSION`, so a
  shape stored at `1e927e9e1f7e0592` compares nothing. The case "a stored shape at the shape version before wave 202
  compares nothing: not-compared, never same-form" stores the old version on the older build, on the newest, and on both,
  with hashes that would agree, and the decider answers `not-compared` with `against` naming the older build in all three,
  never `same-form`, read back through the status read's one reader (with a newest build that is not complete it would be
  `incomplete`, as for any build). The case exercises the decider and the one reader, not the route. T23 (a comparison
  that also took the old version) reds it and is green on the old suite. **As of 2026-11-28 no frame was on record**
  (section 2). #3709 merged at 2026-11-29 00:10:20Z with the recipe's hold on; the lane never shapes a row again. So a build
  framed between #3709 and this wave keeps its shapes at `1e927e9e1f7e0592`, and as the older side it compares nothing
  (`not-compared`) until a newer complete build replaces it as `against` (review 4340 F4). That errs toward "could not
  compare", never toward `same-form`.

**Item 3, an unsettled frame whose check refuses (4267 F4).** The behaviour stays: the decider lists it `refused` (it errs
toward a refusal) and does not compare it. The case "an unsettled frame whose check refused is listed refused, and is not
compared" pins it for a refused, a masked and an unreadable check word. T22 (an unsettled frame kept out of both lists, the
plan's old wording) reds it and is green on the old suite. The plan's sentence was in section 3.3, not section 7 as the
brief had it, and section 2 of this note had the same sentence; both are corrected.

**Item 4, one spelling (4267 F5 and F9 c).** `FRAME_SHAPE_HEX`, the second spelling of the 16 hex pattern, is gone: the
standing's reader (`isFramesStoredShape`) and the shape suite use `framesResult.ts#FRAMES_VERSION_SHAPE`. The glyph pair is
`[PROMPT_GLYPH, '>']`, with `PROMPT_GLYPH` from `shared/pane-glyph.ts`, whose header now names every importer. No
rings or single-definition rule forbids either import (both directories green below). `shared/framesReduce.ts` still spells
the pair; it belongs to the parallel wave and is not touched.

**Item 5, words (4267 F3, F8, F9 a and b; 4298 A1).** The second T10 row is now T21-over-cap. The 86 ms figure of section 3
is labelled indicative (no script was committed; review 4267 measured about 19 ms on a like fixture); the bounded read's own
figures were not measured again. Plan section 7 gains three lines: `same-form` does not say how many frames were compared;
an unshaped drawn or unsettled newest frame is named in no list; the glyph row's own text is never seen by the shape. The
evidence line for slot 139 is below.

**Departures.** The five departures from the plan (4267 F9 d) are the coordinator's to number, and this wave numbers
nothing.

### 12.1 Fix round 1 (review 4340, round 1 of 3)

The review found nothing unsafe and no must-fix. The coordinator ruled its one important finding (F1) as option (ii): the
rule stays as written, and this wave's probe table meets it for the whole grammar, so the version moves once.

**F1, the whole grammar.** Below is every rule-part of `shared/framesShape.ts`, worked from the code rather than from the
review's list. For each: the probe row that shows it, and the take-back mutant that moves the version, or why no take-back
of it can change a token. Every P mutant was applied on a scratch clone and run twice: against a scratch case pinning the
version, where each reds it, and against `frames-shape.test.ts`, where each reds the literal pin below and often a class
case too, named in the last column. Round 1 ran P01 to P60 against `98742f3f5818492b`; fix round 2 (section 12.2) added
P61 to P68, made P17 to P21 narrow, and re-ran all 68 against `0c5ce52bcb608c17`. P45 throws when the module loads, so the whole suite reds. The
rows come from the table's probes, not from the class cases; every probe row named here is in `frameShapeVersionOf`.

| Rule-part | Probe row that shows it | Take-back (mutant) | First red case in the shape suite |
|---|---|---|---|
| skeleton: whitespace runs as one space | label `12   of<tab>345` | P01 no collapse | a rule row is R with its label skeleton |
| skeleton: trimmed | label ` ↑ 156 more ` (plan 2.6 example 2) | P02 no trim | a rule row is R with its label skeleton |
| skeleton: a digit outside ASCII is a digit | label `١٢ more` (new) | P03 ASCII digits only | the literal pin |
| skeleton: a run of digits is one `9` | label `156` | P04 each digit a `9` | a rule row is R with its label skeleton |
| rule label: `─` removed | every rule row | P05 dashes kept | a rule row is R with its label skeleton |
| rule label: corners kept | the rounded box rows | P06 corners dropped (S22) | a rule row is R with its label skeleton |
| rule label: its whitespace collapsed | label `12   of<tab>345` | P07 (S28) | a rule row is R with its label skeleton |
| chip: the paste label needs a digit after it | `  [Pasted text #x more` (new) | P08 no digit needed | the literal pin |
| chip label: from the paste label | `❯ [Pasted text #1 +0 lines]` | P09 from the row's start | a chip row is C with its skeleton |
| chip label: cut at its bracket | `  [Pasted text #5] chip words` (new) | P10 to the row's end | a chip row is C with its skeleton |
| chip label: the bracket kept | every closed chip | P11 bracket dropped | a chip row is C with its skeleton |
| chip label: no bracket, to the row's end | `❯ [Pasted text #2 +5 lines` | P12 empty label (S29) | a chip row is C with its skeleton |
| glyph: after leading spaces and `│` | `│ ❯ frames row 001 …` (rounded box) | P13 nothing stripped | a glyph row is G, the older glyph too |
| glyph: spaces stripped | the same row (a space after `│`) | P14 spaces only stripped | a glyph row is G, the older glyph too |
| glyph: `│` stripped | the same row | P15 `│` only stripped | a glyph row is G, the older glyph too |
| glyph: the older `>` | `> frames row 001 …` | P16 (S27) | a glyph row is G, the older glyph too |
| class order: rule before chip | a rule row holding `[Pasted text #3` (new) | P17 a rule that is a chip is not a rule (round 2: narrow) | the literal pin |
| class order: rule before glyph | `❯ ────…` (new) | P18 a rule that starts with the glyph is not a rule (round 2: narrow) | the literal pin |
| class order: rule before our text | `────────── rule words`, whose own `ours` is that row (round 2; round 1's rule row holding our text could not show it) | P19 a rule that is our text is not a rule (round 2: narrow) | the literal pin |
| class order: chip before our text | a chip whose words are the part's own text, with its own `ours` (new) | P20 a chip that is our text is not a chip (round 2: narrow) | the literal pin |
| class order: glyph before our text | `❯ frames row 001 …` (every probe) | P21 a glyph row that is our text is not a glyph row (round 2: narrow) | a glyph row is G (and eight more) |
| dim mark on a chip | `\e[2m  [Pasted text #6 +1 lines]` (new) | P22 dropped | a row with a content character drawn dim is marked ~ |
| dim mark on a glyph row | `❯ \e[2mTry "write a test"` | P23 dropped | a row with a content character drawn dim is marked ~ |
| dim mark on our text | `\e[1;2m  frames row 001 …` | P24 dropped | a row with a content character drawn dim is marked ~ |
| no dim mark on an other row | `\e[2mhint words` (new) | P25 kept | an X row's dim is not kept |
| side mark `\|` | the rounded box rows | P26 dropped (S23) | a glyph row is G … which marks it \| |
| chip's glyph mark `g` | `❯ [Pasted text #1 +0 lines]` | P27 dropped | a chip row is C with its skeleton, g … |
| blank: `B\|` only with a border | a plain blank row from the top rule down (new) | P28 `B\|` always | a blank row is B, and B\| … |
| blank: a lone corner is a border | `   ╰   ` (new) | P29 only `│` a border | the literal pin |
| blank: any whitespace, a tab too | `<tab> ` (new) | P30 spaces only | the literal pin |
| other: the indent counts spaces only | `<tab>hint words` (new) | P31 any whitespace | the literal pin |
| other: the indent kept | the status row `  ccrc capture` | P32 dropped | any other row is X with its indent and edge characters |
| other: the edges kept | `  ⎿  some words here` | P33 dropped (S26) | any other row is X … |
| other: the edge at the row's end | `  some words ●` (new) | P34 lead only | any other row is X … |
| other: whitespace out of the edges | `  ⎿  some words here` | P35 kept | any other row is X … |
| the frame: one trailing empty row popped | a frame ending in `\n` (new) | P36 no pop | a trailing empty line, as a pane read ends, is not a row |
| the pop's guard: never the only row | the empty frame `''` (new) | P37 no guard | the literal pin |
| the pop: an empty row only | a frame ending in a row of spaces (new) | P38 a blank row too | the literal pin |
| the pop: once | a frame ending in `\n\n` (new) | P39 every trailing empty row | the literal pin |
| anchor: no rule row, row 0 | a frame with no rule row and a cursor (new) | P40 row -1 | the literal pin |
| anchor: the rule above the lowest | the three-rule probe | P41 the lowest (S11) | a blank row is B (and the anchor cases) |
| collapse: only above the top rule | the frame with no rule row (new) | P42 the top row too | the literal pin |
| collapse: only other and blank rows | `earlier turn ZQX` above the top rule | P43 our text too | an earlier turn's rows of our text above the box keep one token each |
| collapse: a run is one token | the banner probes | P44 (S13) | a longer banner or scrollback above the box is the same shape |
| collapse: row 0 has no row before it | the banner probes | P45 guard dropped | throws when the module loads |
| cursor: its row from the top rule | `[30, 9]` under a banner | P46 absolute (S18) | its row is counted from the box's top rule |
| cursor: none is `@-` | every null cursor | P47 `@0,0` | the anchor is the rule above the lowest rule … |
| dim off at `0` | `\e[2m\e[0m  frames row 002 …` (new) | P48 not off | dim combined with another attribute is dim; 22, 0 … |
| dim off at `22` | `\e[2m❯\e[22m frames row 001 …` | P49 (S17) | dim on decoration only is not dim |
| dim on at `2` | `❯ \e[2mTry …` | P50 never on | a row with a content character drawn dim is marked ~ |
| colour codes 48 and 58 take their arguments | `\e[48;5;2m…`, `\e[58;5;2m…` (new) | P51 38 only | a colour index of 2 is not dim … |
| colour code 58 | `\e[58;5;2m…` (new) | P52 38 and 48 only | a colour index of 2 is not dim … |
| `;5;n` skips two | `\e[38;5;2m…` | P53 skips one (S15) | a colour index of 2 is not dim … |
| `;2;r;g;b` skips four | `\e[38;2;2;2;2m…` (new) | P54 not skipped | a colour index of 2 is not dim … |
| nothing skipped after neither 5 nor 2 | `\e[38;9;2m…` (new) | P55 always skips two | the literal pin |
| the colon form holds its own arguments | `\e[38:5:2;2m…` (new) | P56 (S16) | a colour index of 2 is not dim … |
| a sub-parameter's head | `\e[2:1m…` (new) | P57 whole parameter | the literal pin |
| decoration is not content | `\e[2m❯\e[22m …` | P58 (S14) | dim on decoration only is not dim |
| whitespace is not content | `\e[2m<tab>\e[22mframes row 002 …` (new; a space is decoration, so a tab shows it) | P59 counted | the literal pin |
| the SGR read | every dim probe | P60 not read | a row with a content character drawn dim is marked ~ |
| chip label: its bracket searched for from the label (round 2) | `❯ [Image #1] [Pasted text #2 +3 lines]` | P61 searched from the row's start | the literal pin |
| blank: `╭` is a border (round 2) | `   ╭   ` | P62 `╭` taken out | the literal pin |
| blank: `╮` is a border (round 2) | `   ╮   ` | P63 `╮` taken out | the literal pin |
| blank: `╰` is a border (round 2) | `   ╰   ` (round 1's row) | P64 `╰` taken out | the literal pin |
| blank: `╯` is a border (round 2) | `   ╯   ` | P65 `╯` taken out | the literal pin |
| blank: `│` is a border (round 2) | `│          │` and the welcome box's blank row | P66 `│` taken out | a blank row is B, and B\| … |
| glyph: any whitespace before it, not only a space (round 2) | a no-break space, then `❯ frames row 001 …` | P67 a space only | the literal pin |
| chip: a digit of any script (round 2) | `❯ [Pasted text #١ +3 lines]` | P68 ASCII digits only | the literal pin |

No take-back of these can change a token, and their controls stay green against the pin:
- **N01**, `dimAfter`'s early return on an empty sequence: without it, the loop reads the one empty parameter as `0`, which
  turns dim off just the same.
- **N02**, an empty head read as `0`: `Number('')` is `0`.
- **N03**, the anchor's `>= 2`: with exactly two rule rows, the rule above the lowest is the first one either way.
- **N04** (round 2, review 4353 F5), the dim reader's escape handling: the sticky match at the ESC (N04a, the match not
  sticky), the fall-through when an ESC starts no SGR sequence (N04b, such an ESC skipped instead), and an ESC counted as a
  content character (N04c, not counted). The shape never meets such an ESC. Its only production caller,
  `framesShapeToStore` (`shared/framesStanding.ts`), shapes a frame only when its check is `clear` and it was drawn. Such a
  frame passed `frameTextFits` (`shared/framesResult.ts`) on that very text: the server's check, `checkReducedFrame`,
  runs it first, and so does the result's reader, `readFramesFrame`. That check strips every SGR
  sequence and refuses any control character left, ESC among them. So every ESC in a shaped frame starts an SGR sequence,
  which the sticky match reads at that ESC, and no ESC reaches the content test.
- The order of our text, blank and other rows: a row of our text has content, a blank row has none, and an other row is
  what is left, so no row meets two of them.
- The hash: the version is the hash of the shapes, so any change to the hash rule moves it, but it changes no token.
- What the shape takes from `shared/framesReduce.ts` (`isRuleRow`, `spans`, `rowIsOurs`, `oursSquashed` and the
  decoration list) is the reducer's own rule, which the parallel wave owns. A change there that alters a probe's tokens
  reds the literal pin (review 4340 F6). That is the dependency's only mechanism here; its prose is above.

**F9 (1) and F6, the pin.** "the shape version is held at its literal: a rule change needs a probe row that shows it, and
a new literal here" holds `FRAME_SHAPE_VERSION` at its literal (`98742f3f5818492b` in round 1, `0c5ce52bcb608c17` since
fix round 2), with a message that says what to do. It does not pin
the frames recipe version, which the parallel wave moves. F9 (4), the tab in the label probe: a skeleton that collapsed
spaces but not tabs now reds the pin.

**F2 and F8, guards with teeth.**
- The W7 census reads `shared/framesShape.ts` (`census-w7/pwa.ts#PROMPT_GLYPH_FILES`). G01, the literal glyph put back,
  reds "REAL promptGlyphSpellings(): 1" there and "promptGlyphSpellings() 2 -> 1" in the rings file.
- "a hash or a version off the pattern, a missing or extra key, or another type is refused" reads `isFramesStoredShape`
  directly. T24, the hash no longer checked against the pattern (the review's O3), reds it.
- The unsettled case and the route's refused case now give the frame a stored shape of another form, as a writer other
  than the lane's would. The comparison's own guards are then what keep it out:
  - T25, the check-word guard dropped (the review's O4), reds the route's refused case;
  - T26, the outcome guard dropped, reds the unsettled case, which also gained an unsettled frame with a clear check (in
    neither list) beside the older case.

**F3.** Plan section 7 gains the line, and the case "a side mixed across a shape version move: only the frames at this
version are compared" holds an older build with every other part at `1e927e9e1f7e0592` in another form. It answers
`same-form`, then `new-form` for the one current frame drawn otherwise. T08 reds it.

**F4, F5, F7.**
- F4: the old-version paragraph of item 2 is now dated and says what a build framed between #3709 and this wave does.
- F5: `shared/pane-glyph.ts`'s header names all four importers, the sender's among them.
- F7: T23's row says what it exercises, and plan section 3.3's clause names the over-cap exception.

**Evidence (fix round 1).** Every run went through the test slice, one file at a time, at this round's head, on a box at load
8 to 11.
- The three alarm suites: shape 40 of 40, standing 32 of 32, standing route 10 of 10. The route suite's first run, and
  the frames lane capture suite's first two, timed out in their 20 s template-database hook under load; each was green
  alone after that.
- The frames lane (capture 32 of 32, decider 10 of 10), store (35 of 35), capture (14 of 14), capture frames (24 of 24)
  and reduce (157 of 157) suites; `pane-glyph` 4 of 4; the W7 census, now reading the shape file, 55 of 55.
- `rings`, 12 files (135 cases); `single-definition`, 54 files (1,732 cases).
- The same 86 guard suites as in section 12, which read `docs/` or `shared/`: 83 green. The other three are the reds
  `main` shares, measured in section 12:
  - `feed-writers-pin`: the same 10 of 61;
  - `mail-revive`: the dead-lifecycle case at 20.1 s against its 20 s bound;
  - `secret-mask`: one timing case of "the drawer echoes at once".

  `delegation-wave3.integration` was green this time (36 of 36).
- The public-repo guards, one worker: `topology-clean` 62 of 62, `public-text` 20 of 20.
- The mutants of this round: P01 to P60, G01 and T24 to T26 all red as listed above; N01 to N03 green, as they must be.

**Evidence (wave 202).** Every run went through the test slice, one file at a time, at the wave's head (`main` at
`a67a0f3ab7` plus this wave), on a box at load 10 to 15 whose slice killed workers for memory several times.
`FRAMES_RECIPE_VERSION` still prints `497e2fd1732fcb5d` and `DELIVERY_RECIPE_VERSION` `da16fe2f55551e0b` (a scratch case
pinning both, with the new shape version beside them).
- The three alarm suites: shape 39 of 39, standing 30 of 30, standing route 10 of 10.
- The frames lane (capture 32 of 32, decider 10 of 10), store (35 of 35), capture (14 of 14), capture frames (24 of 24) and
  reduce (157 of 157) suites; `pane-glyph` (4 of 4) and the W7 census of the PWA (55 of 55).
- **Slot 139 (review 4298 A1):** `coord-db`, alone, 154 of 155: its count pins at 139 (`COORD_SCHEMA_VERSION` and
  `MIGRATIONS.length` both 139, and the third pin in the user_version 10 case) green. The one red is the timeout `main`
  shares, the delegation tables' failure-at-any-statement case, at 137.8 s against its 120 s bound (section 10 records
  129.9 s for it on `main`), no assertion failed.
- `rings`, all 12 files (135 cases, `wire-totality` among them), and `single-definition`, all 54 files (1,732 cases).
- The type gate over the tests: its agent and PWA arms green; its four server cases failed because the slice's 6 GB cap
  killed the tests-inclusive compile (exit -1, no output), as in wave 198. In its place, on a scratch clone at the same
  files: the server's own project and a narrow project of the six frames suites and `pane-glyph` over `shared/`, both exit 0.
  CI's `typecheck (server)` is the reading for the whole directory.
- The public-repo guards, one worker: `topology-clean` 62 of 62, `public-text` 20 of 20.
- Every guard suite a fast run carries that reads `docs/` or `shared/` (86 files, chosen from `fast-plan.mjs#guardTests`
  by their source; `anchors`, `citations`, `deviation-refs`, `docs-grammar`, `crossrepo-prose`, `ci-ledger-guard`,
  `growth-check`, `file-split-pin`, `ownership` and `source-bytes` among them): 82 green. The other four:
  - `feed-writers-pin`, 10 of 61 red, the same ten red on plain `main` at `a67a0f3ab7` (measured here, by their two
    describe blocks): `main`'s, as review 4267 found;
  - `mail-revive`, one case ("every dead lifecycle word is a lifecycle park") over its 20 s bound twice (23.4 s, 23.2 s),
    25.2 s on `main`;
  - `secret-mask`, killed for memory twice, then 96 of 99 with two timing cases of "the drawer echoes at once" over 20 s,
    the same two timing out on `main`;
  - `delegation-wave3.integration`, killed for memory once, then 35 of 36, one case at 21.2 s against 20 s; not measured
    on `main`.
- Left to the pull request's fast run and the merge queue: the other 127 guard suites a fast run carries, outside `rings`
  and `single-definition`. Their source names neither `docs/` nor `shared/` as a tree, except `run-routes`,
  `push-outbox-characterization`, `history-replay` and `expire-archived`, which name a `docs/` path only in a comment.

**Process.** One hook refusal, reported word for word: a search of the test tree was refused with "PreToolUse:Bash hook
error: graphify gate: this tree has a knowledge graph (101933 nodes, fresh) and this session has no answer from it yet.
Search tools open after one graph query that answers — run: `PATH="$HOME/.local/bin:$PATH" graphify query "<your
question in plain words>"` … Denial 1 of 3; after 3 the gate opens anyway." I ran the one graph query it names (clause 12
of the worker skill asks the same), and the search after it ran.

### 12.2 Fix round 2 (review 4353, round 2 of 3)

The review found nothing unsafe: both wrong directions hold, and `98742f3f5818492b` reproduced. It named seven gaps in
section 12.1's table, F1 to F7, and the coordinator asked for all seven closed in this pull request. The version is on no
`main` yet, so one more move costs nothing. **The version moves once more: `98742f3f5818492b` to `0c5ce52bcb608c17`.**
Neither earlier value of this branch (`b99d2d96ff79c72a`, `98742f3f5818492b`) was ever on `main`. `main` still prints
`1e927e9e1f7e0592`, so this pull request moves it once. Five probe rows join the table, and the rule-part table in section
12.1 gains P61 to P68 and N04.
- **F1, the chip label's bracket search starts at the label.** Row `❯ [Image #1] [Pasted text #2 +3 lines]`. P61, the
  search from the row's start, moves the version through that row alone: its label goes empty, `Cg:`.
- **F2, every member of the border set.** Blank rows `   ╭   `, `   ╮   ` and `   ╯   ` join round 1's `   ╰   `. P62 to
  P65 each take one corner out, and each moves the version through its own row. P66 takes out `│`; it moves the version
  through the class probe's `│          │` and the welcome box's blank row, and reds "a blank row is B, and B| …" too.
- **F3, the glyph after any whitespace.** Row: a no-break space, then `❯ frames row 001 …`. P67, a space only, moves the
  version through that row: the row turns from G to T.
- **F4, a chip's digit of any script.** Row `❯ [Pasted text #١ +3 lines]`. P68, ASCII digits only, moves the version
  through that row: the row turns from C to G.
- **F5, the dim reader's escape handling** is N04 in section 12.1, with the argument the review's refuter checked
  (`framesShapeToStore`, `frameTextFits`). Its three controls (N04a to N04c) leave the version at `0c5ce52bcb608c17` and
  the shape suite green.
- **F6, the class order, each part through its own row.** Round 1's P19 probe, a rule row holding our text, could not show
  its part. `rowIsOurs` keeps the run of `─` as content, and no `ours` in the table held one, so that row was never our
  text. Round 1's broad mutant moved the version only through the glyph rows. The new row is `────────── rule words`, with
  its own `ours` holding that row. Its ten `─` stay under the bottom rule's twelve, so the bottom rule is not our text. I
  checked every row of the group the same way. Each part's NARROW take-back (the earlier class no longer wins when the
  later one also matches) was applied on the scratch clone, and a scratch case printed each probe's tokens, to see which
  probes it changes:
  - P17 (rule over chip): only the rule row holding `[Pasted text #3`;
  - P18 (rule over glyph): only `❯ ────…`;
  - P19 (rule over our text): only the new row (round 1's row is unchanged, as the review found);
  - P20 (chip over our text): only the chip with its own `ours`;
  - P21 (glyph over our text): the 21 probes holding a glyph row of our text, its named row among them.

  P17 to P21 in section 12.1 now name these narrow take-backs.
- **F7.** Item 2's old-version paragraph now gives #3709's merge time, 2026-11-29 00:10:20Z.

**Evidence (fix round 2).** Every run went through the test slice, one file at a time, at this round's code commit, on a box
at load 5 to 10.
- Mutants on the scratch clone, against a scratch case pinning `0c5ce52bcb608c17`: P01 to P68 all red, with P17 to P21 as
  their narrow take-backs; P45 throws when the module loads. N01 to N04 (N04a to N04c) all green, as they must be.
  Against `frames-shape.test.ts`, P61 to P68 and the narrow P17 to P21 each red: P66 first through "a blank row is B,
  and B| …", P21 through "a glyph row is G" and eight more, the rest through the literal pin. N04a to N04c leave it
  40 of 40.
- `FRAMES_RECIPE_VERSION` still prints `497e2fd1732fcb5d`, and `DELIVERY_RECIPE_VERSION` `da16fe2f55551e0b`. A scratch case
  pins both, with the new shape version beside them.
- The three alarm suites: shape 40 of 40, standing 32 of 32, standing route 10 of 10.
- The frames lane (capture 32 of 32, decider 10 of 10), store (35 of 35), capture (14 of 14), capture frames (24 of 24),
  reduce (157 of 157) and result (54 of 54) suites; `pane-glyph` 4 of 4; the W7 census 55 of 55.
- `rings`, 12 files (135 cases); `single-definition`, 54 files (1,732 cases).
- The same 86 guard suites as in sections 12 and 12.1: 85 green. The other is `feed-writers-pin`, the same 10 of 61 that
  `main` fails (section 12). `mail-revive`, `secret-mask` and `delegation-wave3.integration` were green this time.
- The public-repo guards, one worker: `topology-clean` 62 of 62, `public-text` 20 of 20.
