# Overlord wave 330, run 4961: main's macOS legs go green, PR C2 (darwin cases for the ccrc tests)

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md`, section "PR C2" (on the planning branch of #4269). The three
rows are the ones macos.yml run 47343601094 measured red on `main`. No Linux assertion changed and no case skips on darwin
without a darwin case beside it.

## What landed

| file | the Mac's red line | the cause, measured | the change |
|---|---|---|---|
| `ccrc-doctor-quiz` | `expected +0 to be 2` (the no-record case) | The case forces `CCD_OS=linux`, so ccrc's `_plat_mtime` runs GNU `stat -c %Y`, which a Mac's BSD `stat` refuses: no age is read, and the check answers PASS. | The no-record case is a `platformContrast('no record', …)`. Its Linux arm is the case as it was (its title now reads "no record — WARN …" for "no record: WARN …"). Fix round 1 (review 4990 F1 and R1) fixed the product: on darwin the quiz check (`ccd/ccrc-doctor-checks`) answers PASS before any lock, cadence or unit read, because the runner is not installed on macOS, and a record found there is not judged. The Darwin arm asserts that PASS, in its own words, for an old unit (planted at the systemd path and at the launch-agents path a Darwin lookup builds), a stale live lock, a stale dead lock, an unreadable cadence and an unloaded timer reader alike. A new every-host case pins the record arm: forced to Darwin, a failed last tick with a live lock PASSes, saying the record is not judged. |
| `ccrc-expose-artifacts` | the "run ccrc auth off first" hint is not said | The case forces the run to Linux (`OSTYPE=linux-gnu`), while `plantConsoleUnit` planted by the host's platform, so on a Mac the Linux run met the launchd job and no systemd unit. | `plantConsoleUnit(home, os)` takes the platform the run speaks (the host's by default, so other callers are unchanged). The Linux case passes `'linux'`. A new case beside it runs the same two answers forced to Darwin over the launchd job; it runs on every host. |
| `inflight-manifest` | `ulimit: virtual memory: cannot modify limit` | Darwin refuses `ulimit -v`. | The case is `itLinux`, unchanged. A new case runs on every host: the program runs under a `tracemalloc` driver that fails (exit 97, words on stderr) when the program's traced allocation peak passes 32 MiB, over a 256 MiB sparse head below log-from, and expects the same verdict (rc 0, empty stderr, the diverged line). |

## Where the plan's text differed from main

- `ccrc-expose-artifacts`: the plan says `plantConsoleUnit` plants only the systemd unit. On `main` it already plants the
  launchd job on a Mac (wave 207); the red came from the forced Linux run meeting that job.
- `ccrc-doctor-quiz`: the plan says the Linux expectations should pass `'linux'` explicitly. They already do (`check`'s
  default); the red came from GNU `stat` under the forced platform. The plan's own fix would have changed nothing.
- `inflight-manifest`: the plan suggests `ulimit -d` or a stub interpreter. `ulimit -d` (RLIMIT_DATA) is not known to bound
  large allocations on Darwin and could not be measured here; the `tracemalloc` driver counts the program's own allocations
  the same way on both platforms, so it is the darwin means. It does not see an `mmap` reader, which the Linux case's
  address-space limit still catches.
- `platformFixtures.ts` is unchanged.
- The quiz check's header said a Mac PASSes because the record and the unit are absent, but the check still read the lock
  and the cadence there and warned with a `systemctl` remedy a Mac does not have. Fix round 1 made the product match the
  header; before it, this PR's first Darwin arm pinned that gap (review 4990 F1, R1).

## Mutation rows

| mutant | expected | measured |
|---|---|---|
| `inflight-manifest.py` reads the swap log from byte 0 (`read_bytes(LOG, start=0)`) | both log-from cases red | red: the Linux case by `MemoryError`, the every-host case by `allocation peak 806751081 over 33554432` |
| the expose Linux case plants the launchd job | red, as on the Mac | red: `expected false to be true` |
| `plantConsoleUnit` ignores `os` and plants by host | the Darwin expose case red on Linux | red: `expected false to be true` |
| fix round 1: the quiz check's darwin PASS deleted (`ccd/ccrc-doctor-checks`), the Darwin arm run on Linux under a `stat -f %m` stand-in | every Darwin row red | red: stale live lock `expected 2 to be +0` (the stuck WARN), unreadable cadence `expected 2 to be +0`, unloaded reader `expected 1 to be +0`, old unit and dead lock by their words (the no-record PASS without the macOS clause); the every-host record case red, `expected 2 to be +0` (the failed-tick WARN) |
| the same, the darwin PASS kept (control) | green | green |

Before fix round 1 the Darwin arm read ages through `stat -f %m`, so it was proven on Linux under a shell function standing
in for BSD `stat` (green, then red with the stand-in failing as GNU `stat` does on a Mac: `expected +0 to be 2`). Since fix
round 1 the arm answers before any stat; the mutant above was run on Linux by running the arm there for the measurement only,
then reverted. On a Linux host the old-unit row is red by words only, because the launch-agents file is not at the path a
Linux-sourced check asks; on a Mac it is red by the starved WARN.
