# The contrast gate case that ran under vitest's default bound (desktop polish wave 222)

The task note for wave 222, written by its worker for the coordinator to fold into the ledger. Base: `main` at
`5727307774`. A test-only wave: one per-case option and one comment in `pwa/test/contrast.test.ts`, no product file, no
helper, no fixture and no assertion changed.

## 1. Why

The case "every static opacity is registered and composited > the GATE, not just this file, rejects an entry with neither
pairs nor noText" copies a gate tree (`gateTree()`) and spawns the real gate (`runGate(dir)`, a `spawnSync` of
`design/contrast-check.mjs`), the same work every case of "the gate fails a mutated tree" does. That block carries
`{ timeout: 30_000 }`; this case sits in another describe block and ran under vitest's 5000 ms default. It timed out
three times on CI shards ("Test timed out in 5000ms") in changes that touch nothing under `pwa`, `ui` or `shared`, which
dequeued or reddened other programmes' pull requests.

## 2. What was bounded

The cases were found as text: every use of `runGate`, `gateTree` and `spawnSync` in both files.

| File | Case | Spawns or copies | Bound before | Bound now |
|---|---|---|---|---|
| `pwa/test/contrast.test.ts` | every static opacity is registered and composited > the GATE, not just this file, rejects an entry with neither pairs nor noText | `gateTree()` and `runGate(dir)` | 5 s (default) | 30 s, a per-case option |
| `pwa/test/contrast.test.ts` | every case of "the gate fails a mutated tree" | `gateTree()` and `runGate(dir)` | 30 s (describe option) | unchanged |
| `pwa/test/review-contrast.test.ts` | none | nothing: it imports the auditor's functions and reads `src/review/review.css` | default | unchanged |

The bound is a per-case option, the smallest scope that covers exactly this one case: every other case of the describe block it
sits in reads the audit report or the sheets in process and spawns nothing, so a describe option would have bounded them too.

The live gate run, `const live = runGate()` at module scope, also spawns the gate on the real tree. It runs while vitest
collects the file, not inside a case, so no case bound applies to it and none was added.

## 3. Measured

Both files run alone, through `ccrc test --local`, with the verbose reporter, on this branch:

- `pwa/test/contrast.test.ts`: 383 passed, 63.6 s for the file. The bounded case took **1084 ms**. The cases of "the gate
  fails a mutated tree" took 1.08 to 1.44 s each locally (CI shards measured 4.2 to 4.9 s for the same work, which is why
  that block has its 30 s budget).
- `pwa/test/review-contrast.test.ts`: 7 passed, 0.6 s.
- Guards: the server's growth guards (`growth-check`, `growth-caps`) and single-definition suites, and the one pwa test
  that walks `pwa/test` (`fixture-census`), green. No other pwa or server test reads either file.

No mutant was run: a time bound is not a guard, so there is nothing for a mutant to delete and a suite to catch.

## 4. For later

The heavier cost is the tree copy: `gateTree()` copies the design scripts and every stylesheet for each case, about 1.1 s
locally and 4 to 5 s on a shard, and "the gate fails a mutated tree" does it once a case, about fifty times. A lighter
gate tree (one copy shared by the read-only parts, or a copy of only the sheets a mutation touches) could cut that file's
time; it is not done here, as the brief asked.
