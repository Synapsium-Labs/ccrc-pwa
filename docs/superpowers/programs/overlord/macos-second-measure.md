# Overlord wave 340, run 5072: the macOS second measurement, PR G (darwin test arms) and PR F (the pwa compile's heap)

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md`, sections "second measurement" and "PR F". macos.yml was
dispatched once on `main` (2ecbd81407): run 47510370319. All 12 test shards finished and none timed out: 7 green and 5
red (1, 5, 8, 10, 12), against PR B's 9 red shards. That is 8 red files and 18 red rows. Ten files red in B are green now:
the files PRs C1, C2, D and E covered.

## The second measurement

Classes: (a) a product defect on darwin, (b) a test assumption, (c) load or time.

| file | rows | shard | the Mac's first failure line | class | where it goes |
|---|---|---|---|---|---|
| `ccrc-cli-second-names` | 4 | 1 | `expected 'channel: state=not-configured…' to contain 'no control plane on this box — …'`; the verb said `(macOS: not centrally managed)` | (b): the channel verb's macOS sentence is intended | PR G |
| `ccrc-cli-second-names` | 2 | 1 | `expected 'ccrc ccd' to be 'overlord ovd'` (deploy's ask), and the sweep warning's `ccd start` | (b): the fixture's PATH is its tools directory then `/usr/bin:/bin`, so the remote ask's bare `bash` is the Mac's `/bin/bash` 3.2, which cannot source ccrc; the ask answers nothing and the old names stand (the safe direction). The product's install needs a bash of 4.4 or later ahead of `/bin` | PR G |
| `delivery-drive` | 1 | 5 | `expected [ '__CF_USER_TEXT_ENCODING' ] to deeply equal []` | (b): CoreFoundation adds that key after exec; the product passes its three keys only | PR G |
| `session-hook-precompact-refuse` | 1 | 8 | `expected [] to deeply equal [ 'refused', 'pre' ]` | (b): the case closes the hook's stdout (`>&-`), and Homebrew's flock then exits 1 at its exit after taking the lock, so no phase line is written | PR G |
| `ccd-skill-ensure` | 1 | 10 | `expected '{"wrapper":"claude-a","result":"insta…' to contain 'unknown-account: claude-a'` | (b): GNU-only `sed -i` with no suffix, so on a Mac the roster was never rewritten | PR G |
| `ccd-inflight` | 1 | 12 | `expected '-' to be '0189abcd-…'` (the generation read) | (a): `_compact_lock_acquire <id> 0` runs `flock -w 0`, which Homebrew's flock refuses | ticket macos-legs-h-flock-wait-zero, a later wave |
| `typecheck-tests` | 2 | 5 | `pwa/ is clean…`: `JavaScript heap out of memory`; the `--listFiles` row then finds 1796 pwa files in no project | (c): memory, figures below | PR F |
| `typecheck-tests` | 2 | 5 | the server `--listFiles` rows: `Test timed out in 120000ms` | (c), new since B; the file took 867 s on the shard | watch only |
| `docs-parity` | 1 | 10 | `RedactorFailed: the redactor budget is spent` | (c), new since B: the redactor child's 900 ms budget, on a loaded runner | watch only |
| `ccrc-update-flip-backups` | 2 | 12 | P4 and P18: `Test timed out in 60000ms` | (c), new since B; 710 s against B's 636 s | watch only |

## What this PR changes (test files only)

| file | the change |
|---|---|
| `platformFixtures.ts` | `MAC_RUNTIME_ENV_KEYS`, the shared list of the keys a Mac's runtime adds to a child's environment after exec (today `__CF_USER_TEXT_ENCODING`), and `withoutMacRuntimeEnv(keys)`, which drops them on a Mac only. It moves #3738's local `MAC_RUNTIME_ENV_KEY` here, as the coordinator ruled: one owner, never a second filter. |
| `history-quiz-unattended` | reads the key set through `withoutMacRuntimeEnv`; its pins are unchanged. |
| `delivery-drive` | the capture runner's environment pin reads the key set through `withoutMacRuntimeEnv`; any other extra key is still red on both platforms. |
| `ccrc-cli-second-names` | the fixture's tools directory also links the runner's bash, so a bare `bash` the product runs finds a 4.4+ bash, as on an installed box; the VERBS channel row's `says` has its darwin arm, the verb's own words. |
| `session-hook-precompact-refuse` | the print-fails case opens the hook's stdout read-only (`1</dev/null`) instead of closing it, so the print still fails (EBADF) and the case keeps its meaning. |
| `ccd-skill-ensure` | the roster rewrite goes through a new file and a rename instead of `sed -i`. |
| `typecheck-tests` (PR F) | pwa's compiler is spawned with `--max-old-space-size=4096` (`PWA_TSC_HEAP_MB`), and the pwa clean check's timeout is 240 s (it was 120 s). The pwa `--listFiles` row was already at 240 s. |

Every Linux arm is unchanged, and no case skips on darwin. The darwin arms are proved on the Mac run on this PR's head.

## PR F: the figures

| runner | outcome | heap |
|---|---|---|
| Mac (macos-26-arm64, node 22), run 47510370319 | out of memory at 95 s | 2043.9 MB used, about 2090 MB committed (node's default limit there, about 2 GB) |
| Linux (node 24), measured in the fleet test slice on `main` | done in 88.7 s | 2917.5 MB peak used, 3016.3 MB committed, 3.1 GB max RSS |
| Linux, with `--max-old-space-size=4096` | done in 47.8 s | 3.25 GB max RSS |

4096 MB is about 1.4 times the Linux peak. The Mac runner has about 7 GB of memory, shared with the shard's other
workers. If 4096 fails on the Mac, the coordinator is mailed before any split of the check.

## Mutation rows (measured on Linux)

| mutant | file | result |
|---|---|---|
| the roster rewrite is a no-op (`s/claude-a/claude-a/`) | `ccd-skill-ensure` | red: `expected '{"wrapper":"claude-a",…' to contain 'unknown-account: claude-a'` |
| the hook's stdout is writable (`1>/dev/null`), so the print does not fail | `session-hook-precompact-refuse` | red: `expected [ 'refused' ] to deeply equal [ 'refused', 'pre' ]` |
| the channel row's darwin arm inverted | `ccrc-cli-second-names` | red, 4 rows |
| `withoutMacRuntimeEnv` also drops `HOME` | `history-quiz-unattended` | red, 2 rows: `expected [ 'LANG', 'PATH' ] to deeply equal [ 'HOME', 'LANG', 'PATH' ]` |
| the capture runner's environment gains a key (a product mutant, local only, reverted) | `delivery-drive` | red: `expected [ 'EXTRA_MUTANT' ] to deeply equal []` |
| `PWA_TSC_HEAP_MB` at 1024 | `typecheck-tests` | red: `JavaScript heap out of memory` |

## Left for later

- Ticket macos-legs-h-flock-wait-zero: `ccd/ccd`'s `_compact_lock_acquire` takes `flock -n` when the wait is 0, with a
  red-first shim test for `ccd-inflight`, and the two session-hook lock helpers as a separate piece.
- Three older server tests keep a local copy of the key: `testbox-wrapper`, `history-replay` and
  `ccd-child-reclaim-entry`. Folding them into `MAC_RUNTIME_ENV_KEYS` is a later, separate change.
- Watch only: `docs-parity`, `ccrc-update-flip-backups`, and typecheck's two server `--listFiles` timeouts. Re-measure the
  last after this PR's Mac run.
- Measured while proving F: in the fleet test slice (10 GB cap), the server's tests-inclusive compile alone peaks at
  6.2 GB RSS (36 s), so the whole `typecheck-tests` file does not fit beside another heavy run there. The pwa rows were
  proved alone (`-t pwa`): 170 s and 150 s on a loaded slice.
