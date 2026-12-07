# The assistant's prose at a desk, and the foot follow while the column settles (desktop polish wave 237)

The task note for wave 237 (Task 6i, D-9445), written by its worker for the coordinator to fold into the ledger. The wave
had no note before its second fix round; this one starts there. What the wave and its first fix round changed is in
their commit messages and in the pull request text.

- The measure (the first commit): from 900 px the assistant's prose takes its skin's measure again (90ch Refined, 100ch
  Instrument, yielding to a narrower pane), through one declaration in `pwa/src/session/chat.css`.
- Fix round 1: a reader at the foot stays there while the column settles. The decider is `footFollow.ts#footLeft`, which
  takes the list's own word on whether the reader was at the foot, and `footFollow.ts#pageTook`. The list
  (`ChatList.tsx`) asks it at an older page's settle end (A) and in the frame after a height report that
  `heightMove` does not answer `foot`, writing only once the page has the reported height (B).

## Fix round 2

A review of the branch after fix round 1 found one behaviour defect (F1) and five rules with no case (F3).

### 1. F1: a reader who left the foot was taken back

The foot write at an older page's settle end decided on the list's mark of the reader taken when the page came, not
the live one. Order: a reader at the foot; a page lands; the reader wheels up and the list reports them off the foot;
then something starts the column's settle again (a skin switch, a width change) before the page's settle ends. The list
wrote to the foot. On `main` the reader stays where they went.

Fix: that arm reads both, `p.pinned && pinned.current`, as the other two callers read the live mark.

Case: "a reader who leaves the foot while the page settles is not taken back when the column settles again", in
`pwa/test/hold-wiring.test.tsx`. Measured red without the fix (1 failed, a foot write at the settle's end) and green with
it. The two files of the decider and the list: 67 of 67 then.

### 2. The same arm, a second order (measured, then ruled)

Order: a reader at the foot; a page lands (the mark says at the foot); the scroller moves up 200 px with no wheel, key,
touch or pointer, so the column's opening settle still runs; the page's settle ends. Foot writes counted with this
round's tree and with the A arm switched off (`main`'s behaviour), the file restored byte for byte afterwards:

| Variant | `main` | This round |
|---|---|---|
| The list reports the reader off the foot | 1 write, made by that report itself | 2 writes: the same, and one at the settle's end |
| The list has not reported a move | none | 1 write, at the settle's end |

Since wave 175, while the column settles, a move away from the foot with no input of the reader's is the list's doing:
the report of leaving the foot puts the reader back and keeps them marked at the foot. The settle end applies the same
rule to a reader the list still marks at the foot, which is what A is for: the reopen's clamp moves the scroller with
no input and with no report of leaving. Ruled: no second condition. Both variants are pinned:

- "during the column's settle, a reader still marked at the foot who is moved with no input is taken back at the page's
  settle end": one foot write.
- "during the column's settle, a reader moved with no input whom the list reports off the foot is put back at once, as
  on main": two foot writes. The report puts the reader back and keeps them marked at the foot, so the settle end writes
  again; the second write repeats the first and changes nothing on the page.

Whether this arm can produce the older-chat paging red the review saw once (the first rows not seen at the top, Refined
390, in a whole-file run under load): by reading, not measured, no. A page is asked for only while the list marks the
reader off the foot (the near-top check refuses a reader marked at it), so a page whose mark says at the foot needs the
mark to return between the request and the landing, which paging to the start of a long transcript does not do. The
whole-file runs are in section 5.

### 3. F3: five rules pinned

One case each, in `pwa/test/hold-wiring.test.tsx`. Each was measured red with its rule removed, alone, the rest of the
file unchanged (`ChatList.tsx` restored byte for byte after each, hash checked):

| Rule removed | Case | Red |
|---|---|---|
| A later report supersedes the wait (the wait's frame stands down) | "a later report while the list waits for the page: one write to the foot, from the later report's frame" | 1 of 73 |
| A later report supersedes an earlier report's frame | "two reports before their frame: one write to the foot, from the later report's frame" | 1 of 73 |
| The wait stands down while an older page settles | "a page landing while the list waits for the page's height: no write to the foot until the page has settled" | 1 of 73 |
| A wait that ends without a write reads the reader's place | "a wait that ends without a write reads the reader's place: a later change is held from there" | 1 of 73 |
| Touch and pointer end the wait | "the reader's own touch while the list waits for the page ends the wait" and "... own pointer ..." | 2 of 73 (touch alone out: 1; pointer alone out: 1) |

The two later-report cases assert exactly one foot write (`toEqual`), and that the scroller is not written, where the
earlier B cases accept a duplicate (`toContainEqual`).

### 4. Text

- A case title in `pwa/test/hold-wiring.test.tsx` named a ruling by its mail number. It now says the behaviour only. No
  mail, run or ruling number is in any added test title or comment (checked over the branch's added lines).
- The pull request text describes the whole change and its known limits.

### 5. A red in the foot browser file, and its correction

Before the correction below, whole runs of `pwa/browser/chat-foot.browser.test.ts` (22 cases) were red on this round's
build, and green with `main`'s behaviour. Each run was alone, one at a time, with two workers, the 1-minute load average
read at its start.

| Tree | Run | Load at start | Result |
|---|---|---|---|
| This round's build | 1 | 13.1 | 21 of 22 |
| | 2 | 8.9 | 22 of 22 |
| | 3 | 8.1 | 20 of 22 |
| | 4 (with a recorder) | 15.3 | 21 of 22 |
| | 5 (with a recorder) | 17.8 | 21 of 22 |
| `main`'s behaviour: the prose declaration out, both new foot arms (A and B) off | 1 to 4 | 8.1, 8.6, 18.5, 9.0 | 22 of 22 each |

The reds, word for word:

- "a reader at the foot who closes the newest stretch still follows a live row", closed at the foot and a row 150ms later:
  "the reader at the foot was left 97px above it" (Refined 1280, run 1), "96px" (Refined 390, run 3), "97px"
  (Instrument 1280, runs 3 and 4).
- "the view shrinking by 300px and growing back, at the foot and scrolled up", Instrument 1280, run 5: "the view shrank:
  the reader at the foot was left 662px above it". The recorder printed only in the close case, so there is no record of
  this miss.

**The split did not tell the halves apart.** Four whole runs with both new arms on and the prose declaration out were 22
of 22 each, at loads 7.9, 7.0, 6.5 and 6.3. Four with the declaration in and both arms off were 22 of 22 each, at 4.3,
3.7, 4.5 and 7.0. Every red had come at a load of 8 to 18, and these runs came quieter than any of them. The load cannot
be steered, so neither half was shown to cause the red, and no more runs were spent on it.

**The recorder's order, in the miss** (Instrument 1280, run 4; times from the tap):

1. The tap closes the newest stretch.
2. 102 ms: the close's height report. The list shrank, the reader is at the foot, and the report is decided as the tap's.
3. 176 ms: the live row's height report, before the close's frame. The tap window is still open, so it is decided as
   the tap's too (`none`), and nothing follows it.
4. 202 ms: the close's frame, 100 ms after its report. The window was ended there, but only for a reader still at the
   foot, and the live row had already grown the list, so it stayed open. The reader was left 97 px above the foot.

Neither new arm took a frame from the tap on. In the 32 passing close cases of the split, the close's report came 21 to
74 ms after the tap, its frame 4 to 61 ms after that, and the live row's report 91 to 126 ms after the frame.

**The correction, at the one place where a height report is decided as the tap's doing or not.** The tap window of a
tap that shrank the list and left the reader at its foot now ends in the close's own height report, in `onHeight`,
instead of in that report's frame. The same condition, moved: the report itself is still decided as the tap's, and any
later report, whichever comes first of it and the close's frame, is decided with the window ended. There is no new
observer, timer or token, and no width or skin condition.

Case: "a reader at the foot who closes the newest stretch follows a live row whose report comes before the close's
frame", in `pwa/test/hold-wiring.test.tsx`, in the recorder's order (the tap, the close's report, the live row's
report, then the frames). On this round's build without the correction: 1 failed, 75 passed, of 76 in the two files.
With it: 76 of 76.

### 6. Measurements

Unit, at the corrected build:

- The decider's and the list's wiring files: 76 of 76.
- The 21 unit files that import the list or the decider: 724 of 724.
- pwa typecheck: exit 0, no diagnostics.

Chrome, at the corrected build, each run alone, in the foreground, one at a time, with two workers, the 1-minute load
average read at each start:

| File or case | Runs | Loads at start | Result |
|---|---|---|---|
| `pwa/browser/chat-foot.browser.test.ts`, whole | 6 | 4.3, 4.2, 4.5, 5.1, 4.4, 2.8 | 22 of 22 each |
| `pwa/browser/chat-history.browser.test.ts`, whole | 3 | 3.3, 2.9, 4.0 | 46 of 46 each |
| The reopen case ("reopening a chat whose older edge reads expired"), four views | 5 | 3.1, 4.3, 4.1, 3.3, 3.8 | 4 of 4 each |

No foot run started at a load of 8 or above. These runs are not proof that the reds above cannot come back at the loads
they came at.

The reopen case's distance from the foot at the end of the reopen, in every one of the five runs:

| View | Distance | Where it ends |
|---|---|---|
| Refined 390 | 1.0 px | scrollTop 3385 of 4051 |
| Refined 1280 | 0.0 px | 1687 of 2343 |
| Instrument 390 | 1.0 px | 3411 of 4050 |
| Instrument 1280 | 0.0 px | 1779 of 2403 |

Before leaving, every first open stood 0.0 px from the foot.

Before the correction, the same paging file whole was 46 of 46 three times (loads 6.1, 15.1, 15.2), and the reopen
case passed five times at the four views (loads 33.8, 9.3, 5.6, 25.5, 6.0), every distance 0 or 1 px.

### 7. Not changed, ruled

- F2: the foot answer inside a height report still writes inside the report, as on `main`; no failure is measured on it.
- A3 to A6: the plan's words and the ledger entry are the coordinator's.

## Fix round 3

The third review found the close-then-live-row case in `pwa/browser/chat-foot.browser.test.ts` still red after the tap
correction, at ordinary loads (B1), and named the in-report write to the foot as the likely mechanism (A1). This round
is that cause only.

### 1. The cause, measured

A recorder in the list (removed since) followed the case's height reports, their frames, every write to the foot and
virtuoso's reports of the reader at the foot or not. In six runs of the close cases, three were red, each "left 97px
above it", all at 1280. Each red came in this order:

1. The tap closes the newest stretch, and the close's height report is decided as the tap's; its tap window ends there.
2. The live row's height report comes before the close's frame and answers `foot`. The list writes to the foot inside
   the report, while the page stands about 100 px short of the height reported, so the browser clamps the write and
   the scroller does not move. A frame later the reader is 97 px above the new foot.
3. A row measures 5 px smaller, with a report of its own, and the list moves the scroller up 5 px to keep the rows in
   view.
4. Virtuoso reports the reader off the foot. The list asks `footLeft`, which answers `leave`: the scroller stands above
   where the foot last stood, and the column has settled. The reader stays 97 px up.

The in-report write was short in all 24 recorded cases. In the 21 greens, virtuoso's report off the foot came 61 to
189 ms after the live row's, with the scroller not moved up, and `footLeft` answered `foot`.

### 2. The fix, and why this one

The review offered two shapes: the report's `foot` answer surviving a superseding report, or the rescue (virtuoso's
report off the foot) measuring against the foot that answer chose. **The rescue is the one changed**, because it is
the smaller:

- It is one place that already decides this question, and every measured red and green ended there. Making the answer
  survive a later report needs the frame wait carried past the report that supersedes it, which a wait tried in the
  last measurement stood down for exactly in the red order (the 5 px report came about 1 ms after the close's frame),
  and the rescue still decided afterwards.
- It adds no frame, timer or observer, and no width or skin condition. The decider is not changed.

In `ChatList.tsx`: a height report that answers `foot` and writes while the page has not yet taken the height reported
(`pageTook`) notes when it did (`footOwed`). Virtuoso's next report, at the foot or not, reads the note and ends it.
If that report says the reader is off the foot, and the reader gave no input (wheel, touch, pointer or key) since the
write, the reader stands at the foot the list chose: `movedUp` is false, so `footLeft` answers `foot` and the list
writes again. A reader who gave input since is measured as before.

### 3. Unit cases

In `pwa/test/hold-wiring.test.tsx`:

- "a clamped write to the foot, a later report and the list's own 5px move: virtuoso's report off the foot takes the
  reader back": the recorder's order. The live row's report writes to the foot inside the report (asserted before any
  frame runs), the page stands 100 px short, a row above measures 5 px smaller with its own report, the list moves the
  scroller up 5 px, then virtuoso reports the reader off the foot. Two foot writes. With the rule removed (`movedUp`
  measured as before), it fails with one.
- "the reader's own wheel after that write: virtuoso's report off the foot leaves them where they went": one foot
  write, the report's own.
- The comment in the existing close case now says that the live row's report writes inside the report and queues no
  frame.

The decider's and the list's wiring files: 78 of 78. The 21 unit files that import the list or the decider: 726 of 726.

### 4. Chrome

The close-then-live-row case at all four views (Refined and Instrument, 390 and 1280), the describe alone, each run in
the foreground, one at a time, with two workers, the 1-minute load average read at each start. One build served both
arms: a temporary switch (removed since) turned the rule off for a run, and a counter marked each case where virtuoso's
report off the foot came with the foot chosen and the scroller above where it last stood (the B1 order, where the rule
decides). Three runs that died at start-up on the box's test memory cap are not counted.

| Arm | Runs | Loads at start | Cases | In the B1 order | Red |
|---|---|---|---|---|---|
| Rule on | 7 | 12.7, 27.9, 4.9, 9.4, 6.0, 5.6, 10.9 | 28 | 5 (Refined 1280: 3; Instrument 1280: 2) | 0 |
| Rule off | 3 | 20.1, 35.4, 26.7 | 12 | 3 (Refined 1280: 1; Instrument 1280: 2) | 3, each "97px", each in the B1 order |

Then with Chrome's CPU throttled four times from the close to the case's end, which brings the B1 order more often:

| Arm | Runs | Loads at start | In the B1 order | Red in the B1 order | Other reds |
|---|---|---|---|---|---|
| Rule off | 1 | 19.4 | 2 (both 1280 views) | 2, each "97px" | 0 |
| Rule on | 4 | 5.6, 5.3, 19.0, 15.3 | 5 | 0 | 5, below |

**The other reds under throttling are not this cause, and are not changed.** In none of them did the list choose a foot
before virtuoso's report: the rule did not take part.

- Three were "96px" at 1280 (Instrument twice, Refined once). The recorder's order in one (Instrument 1280): the close
  and the live row came in **one** height report, 195 ms after the tap, with the tap window still open, so the report
  was decided as the tap's (`none`) and nothing followed it; virtuoso's report off the foot then answered `leave`
  (`movedUp`, the column settled). The tap correction of fix round 2 ends the window in the close's own report, and here
  there was no report of the close alone.
- Two were "5px" at 390 (Refined and Instrument, in one run), with no record of their order.

Without throttling none of these came up, in 40 cases over both arms. Widening the fix to them is outside this round.

### 5. Known limits

- The view shrinking by 300 px and growing back, at Instrument 1280, was red once in an earlier round ("662px"), and its
  cause is not known. No recorder ran in that case.
- Runs after a fix are not proof that a red cannot come back at the loads it came at: the reds of this case came at loads
  of 4.5 to 27 (this round's rule-off runs included), and the load cannot be steered. The throttled runs above are the nearest to a forced order.
