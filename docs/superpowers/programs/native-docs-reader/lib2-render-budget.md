# Pages that remember, LIB-2: the frame's cap and its render budget (task note for the ledger)

**Outcome: over, so reverted.** The heaviest page the grown cap admits rendered in a median of 4 831 ms, against a budget
of 2 000 ms. The listed-files term and the seed's term were taken back out of the cap in one commit. The move into its own
file, the helper's length with its tags (D-9486) and the meta's correction stay, and the 11 200 000 bound on the cap is
back.

Run 5212, wave 110 of the native Docs reader programme (ticket `x5-n3-pages-lib2-cap-and-budget`). Plan
`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, wave LIB-2 (Tasks LIB.7 and LIB.8); design
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §3.3 "Budget" and §10 item 5. Base: `main` at
`00a168d5c4`. Deviations issued for this wave: D-9485 and D-9486, both defined in the plan.

**Nothing changes for a person.** The cap grows by 4 058 characters (the helper and its tags, and the meta's correction),
which no page meets today, and nothing else is visible.

## The commits, by what each holds

| Commit | What it holds |
|---|---|
| `refactor(docs): the frame's cap in its own file, unchanged (LIB.7)` | `frameCap.ts` holds `MOCKUP_MAX_SRCDOC_CHARS`, equal to `policy.ts`'s renamed `MOCKUP_PAGE_SRCDOC_CHARS`. The four readers import it from there. |
| `feat(docs): the frame's cap carries the helper, the listed libraries and a full seed (LIB.7)` | **The terms commit.** It adds the four terms (helper with its tags, listed files, full seed, meta), the list's `rewriteGrowth` field, the "cap terms" case, the cases rewritten for the grown cap, and D-9485 and D-9486. The cap is 18 378 219. Take this commit for the wave that measures again. |
| `test(docs): the worst-case page's render time against its budget (LIB.8)` | The generator `pwa/browser/worst-case-page.mjs`, its writer `write-worst-case-page.mjs`, the browser case and the served-branch case. This is where the measurement below was taken. |
| `revert(docs): the frame's cap without the listed files and the seed, after LIB.8's miss (LIB-2)` | **The revert commit.** It removes the listed-files term, the seed's term and `rewriteGrowth`. The double-quote case and A1 go back to `main`'s text, the 11 200 000 bound on the cap returns, and the browser case's measuring block runs only while the cap carries the terms. The cap is 9 094 136. |

## What a page author gets after the revert

The cap is **9 094 136 characters**. That is `main`'s 9 090 078 (the page part, D-8662) plus the helper and its element
(4 016 + 17) plus the three.js meta's correction (25).

- **A listed library's text counts against this cap, with no room reserved for it.**
  - The build charges each write of a listed file as it makes it: a module's import map entry with its text in base64, or a
    classic script's text.
  - When a write does not fit, the cut keeps it out, and that row says `skipped:over-budget`, as for any other use. Every
    use after it is cut too.
  - Example at the reverted cap: the worst-case page builds to 6 345 469 characters. Ten of its eleven listed files are
    written. One listed use and all 64 images are skipped over budget (`WORST-CASE-CUT`).
- **A seed is charged whole, in the build's base.** A page whose base with its seed passes the cap is refused
  `too-large`, and a seed is never cut.
  - Today no page gets a helper or a seed: the reader's view passes no opening until M2b.
  - The helper's 4 033 characters are reserved for M2b. A page that also writes a full seed (up to 1 597 864 characters)
    has that much less room for its assets and listed libraries.

## The measurement (LIB.8): one attempt, over

The run was alone, in the foreground, under `CCRC_MEASURE=1`, on the shared test browser (a desktop Chromium full build),
at the terms commit. The base was timed first. Each open used a fresh context and was timed from setting `srcdoc` to the
frame's `load`, with the page's own `load`-time clock read alongside.

| Block | Characters | Filler | Harness, ms (five opens) | Median | Page clock, ms | Page median |
|---|---|---|---|---|---|---|
| Base: the plain form, no opening, padded to `MOCKUP_PAGE_SRCDOC_CHARS` | 9 090 078 | 1 396 | 2014, 1107, 1222, 1718, 1031 | 1 222 | 1873, 958, 1092, 1583, 893 | 1 092 |
| Worst: every listed file, a full seed, 64 images, padded to the grown cap | 18 378 219 (built 18 334 886) | 43 326 | 4759, 4406, 4899, 4831, 5096 | **4 831** | 4272, 4037, 4452, 4453, 4651 | 4 452 |

- The base median of 1 222 ms is under E4's 1 350 ms, so the attempt counts as measured.
- The worst median of 4 831 ms is over the 2 000 ms budget, so the verdict is **over**.
- The two clocks agree by the plan's rule: they are 379 ms apart, and the limit is the larger of 15 % (725 ms) and 150 ms.
- The box's load average (1, 5, 15 minutes, on 16 cores) was 21.69, 15.47, 14.83 at the start (6.62 just before) and
  21.47, 16.47, 15.21 at the end.
- A miss is never re-run. The coordinator ruled the miss stands (2026-12-06).
- One run is not counted as an attempt: it stopped before any timing because the base built with a `none` opening carried
  the helper and was already past the page part. The base is now built with no opening.

Before padding, LIB.8's own assertion held at the grown cap. The worst case, built by the real planner and builder, came to
18 334 886 characters against 18 378 219, with no row skipped or failed (11 listed, 64 inline). So the terms were enough:
the miss is the render time, not the arithmetic.

## The listed files' term, per file (D-9485)

These are what the builder charges for each file named once, in characters. The plan's formula is in its LIB.7 text. The
builder's total is 7 686 219, against the formula's 7 685 271.

| File | Builder | Formula | Builder minus formula |
|---|---|---|---|
| three.core | 513 940 | 513 911 | +29 |
| three.module (`rewriteGrowth` 20) | 487 476 | 487 443 | +33 |
| three.webgpu (`rewriteGrowth` 20) | 890 566 | 890 530 | +36 |
| three.tsl | 31 620 | 31 611 | +9 |
| OrbitControls | 54 118 | 54 080 | +38 |
| GLTFLoader (`rewriteGrowth` 20) | 153 410 | 153 348 | +62 |
| BufferGeometryUtils | 50 280 | 50 239 | +41 |
| SkeletonUtils | 15 484 | 15 449 | +35 |
| Chart.js 4.6.1 (classic) | 210 082 | 210 099 | −17 |
| D3 (classic) | 280 622 | 280 639 | −17 |
| Mermaid (front module and build) | 4 998 573 | 4 997 922 | +651 |
| The import map element, once | 48 | 0 | +48 |
| **Total** | **7 686 219** | **7 685 271** | **+948** |

The +948 breaks down as follows:

- the rewrite of relative imports: 80;
- the three.js map names written at each import's site: 203;
- Mermaid's front module, its map name at the site and its second entry: 651;
- the map element: 48;
- less the two classic scripts' tags: 34.

D3's text is 280 619 characters, 3 fewer than its bytes. That is why a classic file's bytes are an upper bound. The other
terms at the terms commit:

- the helper, 4 016 + 17 (D-9486);
- a full seed, 1 597 864 (`MEMORY_SEED_MAX_CHARS`);
- the meta's correction, 25.

The page part, 9 090 078, is unchanged.

## Mutation rows (at the terms commit)

Each mutant failed the "cap terms" case (1 of 1) and was then restored.

| Row | Mutant | Failure |
|---|---|---|
| LIB-M7 | the seed's term dropped | expected 16 780 355 to be 18 378 219 |
| LIB-M8 | the meta from `MOCKUP_CSP` only | expected 18 378 194 to be 18 378 219 |
| LIB-M15 | the helper's term dropped | expected 18 374 186 to be 18 378 219 |
| field, off by one | three.module's `rewriteGrowth` 21 | written 365 572, expected 365 573 |
| field, removed | GLTFLoader's `rewriteGrowth` taken out | entry 153 382, expected 153 410 |

The off-by-one is caught only by the written-length pin, because base64's rounding leaves the cap's total unchanged.

## Cases that go red or time out at the grown cap (evidence for the later wave; not fixed or loosened here)

These were run at the terms commit, one file at a time, at a load average between 12 and 34.

- **`pwa/test/mockup-policy.test.ts`: 12 of 156 failed.**
  - One assertion failed: "a use that exactly reaches the cap is inlined and the next is skipped" (expected 3445758 to be
    less than 2097152).
  - Ten timed out at 5 s:
    - "the cut: …"
    - "a stylesheet whose own URL does not fit …"
    - "a child that fits alone but whose sheet then does not …"
    - "a page whose serialization is exactly at the cap …"
    - "a heavy 6-sheet diamond …"
    - "a heavy 12-sheet chain …"
    - "P1: …"
    - "P1 reversed: …"
    - "a sheet reused after the cut …"
    - "a sheet whose cheapest possible URL does not fit …"
  - P4's timing failed: 5 715 ms against 2 000.
  - Each of these builds pages that must pass the cap, so a cap twice the size doubles their work.
- **`pwa/test/mockup-loader.test.ts`: 1 of 54 failed.** F1, "the build scans each module once, however many roots the cut
  refuses": seven 1 MiB images no longer pass the cap.
- **`pwa/test/mockup-load.test.ts`: 2 of 72 timed out.**
  - "a listed module both a page src and imported is charged for each write"
  - "Mermaid: a build too large for the frame writes neither entry…"

At the reverted tip, the policy file was run alone at a load average of about 5. Six cases failed: five timed out at 5 s
and P4's timing failed. A clean checkout of `main` (`01e7470014`), run straight after at about 8, failed seven: the same
six and "a sheet whose cheapest possible URL does not fit". So these cases are close to their limits on `main` under load,
and the revert leaves them where `main` has them. The new "cap terms" case and the 11 200 000 bound passed in both runs.
The loader (54), load (72) and libraries (7) files passed whole at the reverted tip.

The terms commit itself rewrote two cases for the grown cap: the double-quote case (refused at `main`'s cap, admitted at the
grown one) and A1 (its cut moved to a listed use). The revert commit restores both to `main`'s text.

## The lab branch is served

`server/test/docs-lab-branch-served.test.ts` runs in a fixture HOME (`makeCcdHarness`), against a fixture repository with no
remote. It works in four steps:

1. It runs `write-worst-case-page.mjs` as its own process, exactly as AP-R will.
2. It commits the output by plumbing (a temporary index, `commit-tree`, `update-ref`) on the local branch
   `lab-interactive-pages-worst-case`. The checkout stays on `main`, unmoved and clean.
3. It asks the docs routes, over the real `ccd`, for the tree at `?ref=lab-interactive-pages-worst-case`. The answer serves
   `refs/heads/lab-interactive-pages-worst-case` from the local side.
4. It asks for the 2 MiB page and one image. Each answers 200 with exactly the written bytes.

So the branch view serves such a branch. AP-R still opens it on the project before IP-L4 records it.

## Where the build departs from the plan

- Brief point 1: the listed-files term is what the builder writes, Mermaid's front module and second entry included. The
  builder's figure won over the plan's formula (D-9485, figures above). The coordinator was mailed.
- Brief point 2: the proof is LIB.8's assertion, that the worst case built with no row skipped or failed is at most the cap
  before padding. It held at the grown cap.
- Brief point 3: the helper's constants were read at the merged tip (`memoryHelper.ts#MEMORY_HELPER_CHARS` and
  `#MEMORY_SEED_MAX_CHARS`). Chart.js is 4.6.1 (D-9383).
- Brief point 4: the outcome is over, so the listed-files and seed terms were reverted in one commit before the push. The
  `rewriteGrowth` field left with them (the coordinator's ruling of 2026-12-06).
- A reader of the cap that the plan does not name: `pwa/test/mockup-load.test.ts`. Its one change is the import line
  `import { MOCKUP_MAX_SRCDOC_CHARS } from '../src/docs/mockup/frameCap';`, with the name dropped from its `policy`
  import. The coordinator approved this with no D-number.
- D-9486: the builder charges the helper's own `<script></script>` tags (17) beside its text.
- `worst-case-page.mjs` has no declaration file, so the browser case imports it under `@ts-expect-error` and types it with a
  local interface. A declaration file would be outside LIB-2's Files list.
- The base is the plain form built with no opening (as `main` builds it, with no helper), padded to
  `MOCKUP_PAGE_SRCDOC_CHARS`. A `none` opening writes the helper, which `main` never does.
- The served-branch case runs the writer as a process rather than importing it, so no server file imports from `pwa/`. It
  drives the docs routes over the real `ccd` (a runner over `runCcdDocs`).
- After the revert, the browser case's grown-cap assertion and its measuring block run only while the cap carries the terms
  (`GROWN`), so a reverted cap is never timed again. A new always-on case pins what the reverted cap does with the worst
  case: ok, cut, nothing failed. The plain-form case (review 5052's F5) stays.
- D-9376 departs from nothing now: the 11 200 000 bound applies to the cap again.

## Files not touched

`git diff 00a168d5c4 --stat` on each of the following prints nothing:

- the helper's file, `pwa/src/docs/mockup/memoryHelper.ts`;
- `shared/pageMemory.ts`;
- the port's two files, `pwa/src/docs/mockup/memoryPort.ts` and `memoryPortWorker.ts`, and `memoryWire.ts`;
- `pwa/src/docs/MockupFrame.tsx`;
- the console's build configuration;
- the root instructions file.

In `policy.ts`, no changed line names the content policy or the sandbox: the diff is the cap's rename and two comments.
`MockupView.tsx` changes only by the cap's import. There is no schema migration.
