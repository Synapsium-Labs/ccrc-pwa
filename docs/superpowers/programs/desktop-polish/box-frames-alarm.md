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
  prints `1e927e9e1f7e0592`; no shape was ever stored, so the move costs nothing.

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
  check refused (a check word the store cannot read counts as refused), `overCap` one over the cap. An unsettled frame is in
  neither and is not compared; the frames read shows it.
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
  read with text, for comparison, took 86 ms.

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
| T10-over-cap | `shared/framesStanding.ts` | `server/test/frames-standing.test.ts` | none, refused, over-cap, both |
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
