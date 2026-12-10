# Wave 349, the shard budgets: the merge queue's browser shards and the macOS legs

Base: main `4a436664f4`. No deviation number was allocated for this wave; what the ledger should learn is below. Every
log was read once, from the job's own log.

## The browser shards

**What happened.** Queue run 47712128725 cancelled its fourth browser shard at the job's 30-minute limit with every
finished file green, and that dropped #4452 from the queue. In the green queue run before it, 47703837972, the same
shard took 1,515 s of tests in a 26-minute job, against 1,196 s, 987 s and 675 s for the other three.

**How the splitter deals.** `pwa/browser/slowFirst.ts`'s `balancedShard` already splits by measured time: longest file
first onto the least-loaded shard, by `FILE_MS`. A file the table does not name costs the table's median, which was
30 s (29,995 ms; review 5302 F2 corrected the 37 s this note first said, which is the new table's median). The table
named 117 of the tree's 165 files. Among the 48 it did not name were the Docs drawer (867 s),
reader-appearance (552 s), landing-line (390 s), chat-history (324 s), chat-foot (291 s) and session-polish (260 s).
Each was dealt as a 30 s file. Because the deal is one greedy pass over every file, any file that comes or goes moves
the others. When #4452 added `programme-docs-panel`, reader-appearance moved from shard 1 to shard 4, which already held
the Docs drawer and chat-history: about 1,743 s of real time dealt as about 90 s. Replaying the old table's deal over
each run's file list reproduces both runs' shard membership exactly.

**The fix.** `FILE_MS` is refreshed from the two runs: the slower of each file's two times. One file,
docs-mockup-worst-case, was in neither run and still costs the median. The leg runs as five shards; the limit stays 30.
The Docs drawer's file is split in two (fix round 1, below), and each half's entry is the sum of its own cases' times in
this change's full run 47793731294: 165 files, 13,269 s.

**Expected per shard.** These figures come from a simulation of the sequencer: the deal, then longest-first order over
three workers. Replayed over run 47703837972's own shards, it came within about 10% of each one: 1,071 s against
1,196 s, 934 s against 987 s, 625 s against 675 s, and 1,672 s against 1,515 s.

| Split | File time per shard (s) | Simulated tests per shard (s) | With setup (min) | At 1.7× (min) |
|---|---|---|---|---|
| 4 shards, old table, today's tree | 3,070 / 3,414 / 2,353 / 4,269 | 1,026 / 1,301 / 786 / 1,557 | up to 27 | up to 45 |
| 4 shards, new table, the drawer split | about 3,327 each | about 1,110 each | about 19.3 | about 32.3 |
| **5 shards, new table, the drawer split** | **about 2,661 each** | **about 888 each** | **about 15.7** | **about 26.0** |
| 6 shards, new table, the drawer split | about 2,218 each | about 741 each | about 13.2 | about 21.8 |
| 5 shards, the drawer whole at its measured 1,074 s | 2,663 / 2,662 / 2,663 / 2,663 / 2,663 | 1,074 for the drawer's shard, about 889 for the rest | about 18.7 | about 31.3 |

A file runs whole in one worker, because vitest runs one file's cases serially, so the heaviest file is the floor of
whichever shard holds it at any shard count. In the first round the table had the Docs drawer at 867 s, its one
finished reading, and five shards sat at that floor. This change's own full run measured it at 1,074 s, and at that
time its shard would reach about 31 minutes at 1.7x, past the limit. Split in two (531 s and 536 s), the heaviest file
is reader-appearance at 552 s, and the five shards balance at about 888 s. The 1.7 factor is D-9055's measured slow
runner; setup is about 50 s (run 47703837972).

**Measured on this change's own full run** (47793731294, the first round, before the split; Test steps): 1,120 s,
1,008 s, 817 s, 891 s and 885 s; the first was the drawer's shard, 1,074 s of it the drawer alone, on a runner about
1.12 times the table on the shard's other files.

**The proof is the first merge-queue run after this lands.** Each shard's Test step should take about 15 minutes on a
usual runner.

**The new guard** (`pwa/test/browser-leg.test.ts`). It reads the shard count and the limit from `ci.yml`'s `browser-pwa`
job, splits the tree's browser files by `FILE_MS`, and requires the heaviest shard to stay inside the limit on a slow
runner: the larger of its file time over three workers and its longest file, times 1.7, plus a minute of setup. It
reads the table, so it is as honest as the table: fed the drawer as one file at its measured 1,074 s (mutant M4), it
goes red, and the split is what keeps it green on a true reading.

## The macOS legs' fourth shard

**Which run.** Attempt 1 of the stable gate's run 47711271722, on 2026-12-06 (the commit was green on attempt 2). Its
`test-macos 4/16` was cut at the Test step's 45 minutes. Two cases in that shard failed on their own deadlines first:
the typecheck coverage case (`every .ts file in the package is in some typecheck project`, 312 s) and the staged-install
case (`a spine run while the update lock is held is a STAGED spine`, 56 s). As the brief asked, those two cases are left
alone in this wave.

**How it is dealt.** `planMacosShards` already packs by measured time: the macOS times the shards publish as
`testtimes-macos`, LPT, up to `macosFull.max` shards. The plan wants about 30 shards at its 15-minute target, so the cap
decides the count. Against the table it was packed with, the plan was balanced (24.8 to 28.7 minutes a shard; shard 4
at 28.6).

**Why shard 4 ran long.** Three measured ratios multiplied together:

- **A stale table (1.220).** The gate's select took `testtimes-macos` from the newest trusted `ci.yml` run on main.
  That was the daily run of 2026-12-06 at 03:20Z (47602745943), which was cancelled. Newer macOS times existed, but from
  `macos.yml` dispatches, which `main-artifact.mjs` does not take. Two of shard 4's heaviest files had about doubled
  since: install-units went from 332 s to 661 s and doctor-codex from 247 s to 524 s. By the next published times the
  shard held 34.9 minutes, not 28.6.
- **A slow runner (1.315).** The files that both this shard and macos.yml run 47699688962's shard 4 finished took
  5,248 s here against 3,990 s there.
- **The packing tail (1.045).** Run 47699688962's shard 4 took 2,102 s of Test step for 4,023 s of file time over two
  workers.

**The fix.** `macosFull.max` goes from 16 to 20. Today's suite is 888.6 macOS minutes, by the daily run 47741976767's
times. At 16 shards that is about 27.8 minutes a shard, and about 46.6 at all three ratios, past the 45-minute step. At
20 it is about 22.2 minutes a shard, and about 37.2 at all three ratios. Neither limit moved. Twenty jobs still run in
about four waves of the organisation's five macOS slots, as sixteen did.

**The new guard** (`server/test/ci-shards.test.ts`). At the three measured ratios, the profile's cap must fit the
45-minute step and 16 must not.

## Mutation rows

| Mutant | Result |
|---|---|
| M1: `ci.yml` browser matrix back to `[1, 2, 3, 4]` / `[4]` | killed: the ci-pipeline pin (`expected 4 to be 5`) and the browser-leg budget guard (`4 shards: expected 1917212 to be less than 1800000`) |
| M2: `macosFull.max` back to 16 | killed by three cases: the PROFILES literal, `plans 20 shards`, and the new ratio case (`16 shards: expected 2802329 to be less than 2700000`) |
| M3: the Docs drawer removed from `FILE_MS` | **survived**, and cannot be caught by this guard. It prices an unnamed file at the median, as the splitter does, so it is blind to a heavy file the table does not name. Only a table kept up to date covers that. |
| M4 (fix round 1): the two halves' entries replaced by the drawer as one file at its measured 1,074,123 ms | killed by the browser-leg budget guard (`5 shards: expected 1886009.1 to be less than 1800000`); restored, and the guard is green again (23 of 23) |

## Fix round 1 (review 5302, the coordinator's call 3982)

- **F1, the Docs drawer split.** `pwa/browser/docs-drawer.browser.test.ts` is two files at its top-level block boundary,
  the loop over `MAIN` that opens build wave 3's ways in. The shared setup (the fixture, the documents, the rig and the
  reads of the page) moved into `pwa/browser/docsDrawerRig.ts`, as D-9026 did for the project linking card. Each file
  starts Chrome and serves the build in its own `beforeAll` and hands both to the rig's `holdRig`.
  - `docs-drawer.browser.test.ts` keeps the opening and the stops, the session behind, the controls and the handle, the
    document, Escape and focus, and sign-in: 34 `it` calls, 76 cases at run time, 531 s.
  - `docs-drawer-ways-in.browser.test.ts` takes the rest: 33 `it` calls, 104 cases, 536 s. The original had 67 and 180.
  - Only test text moved: every line from the original's first case to its end is in one of the two files, unchanged
    and in order (a line-by-line diff of each against the original reads empty). The helpers' declarations gained
    `export`, and the rig's server and browser are handed over by `holdRig` instead of its own `beforeAll`.
  - Three helpers the first half's cases call were declared after the boundary: `FIRST_LINE` (the drag-on-the-head
    case) and the sign-in cover's `loseSignIn` and `signIn` (Back while suspended, lost sign-in). They moved into the
    rig too, so the review's "the halves are independent" held for `drawerHeadReady` and its neighbours but not for
    these three.
  - The two table entries are the sums of each half's per-case times in run 47793731294's log (job 146542152125):
    530,938 ms and 536,209 ms. The old 866,584 ms entry is gone.
- **F2.** The old median and what the three heavy files were dealt as are corrected (30 s, 90 s, 1,743 s), here and in
  `ci.yml`'s comment.
- **F3.** The comment above the measured-suite case in `server/test/ci-shards.test.ts` says what it measures at 20
  (about 27.1 minutes), and what it was at 16.

## For the ledger

- **The browser table falls behind the tree.** It was 36 files behind at D-9026 and 48 files behind now, and each time
  a heavy unnamed file was what pushed a shard past its limit. A durable fix would be either of these, both left for
  later and neither in this wave:
  - have the browser shards publish their own times as an artifact, as the server and macOS shards do, and read them
    at plan time;
  - add a guard that every browser file is named in `FILE_MS`. Any open pull request that adds a browser file would go
    red in the queue the day it lands, so it needs a decision.
- **`main-artifact.mjs` takes `testtimes-macos` only from `ci.yml` runs on main.** A cancelled daily run can therefore
  leave the macOS plan on stale times for a day, while newer `macos.yml` dispatches on main go unused. Left for later.
- **Two slow macOS cases are named, not fixed.** The typecheck coverage case and the staged-install case named above.
- **The macOS guard checks a dated snapshot** (review 5302 F4, advisory). It packs 1,500 equal files at 888.6 macOS
  minutes, so it models neither the suite's growth nor one heavy file doubling; the cap of 20 stops fitting at about
  1,073 macOS minutes, about 21 % above today. The cure for the cause is the `main-artifact.mjs` item above. The cap of
  20 is first exercised by the next daily run or stable gate, since no pull request runs the macOS legs.
- **The browser guard is a lower bound** (review 5302 F5, advisory). It ignores the forced `SLOW_FIRST` order, the
  build inside the Test step and a cold install, and it is blind to a heavy file the table does not name (M3). A
  tracked issue for the browser times artifact or the every-file-named guard would carry this better than the note.
