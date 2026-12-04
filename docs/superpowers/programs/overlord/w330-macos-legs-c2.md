# Overlord wave 330, run 4961: main's macOS legs go green, PR C2 (darwin cases for the ccrc tests)

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md`, section "PR C2" (on the planning branch of #4269). The three
rows are the ones macos.yml run 47343601094 measured red on `main`. No Linux assertion changed and no case skips on darwin
without a darwin case beside it.

## What landed

| file | the Mac's red line | the cause, measured | the change |
|---|---|---|---|
| `ccrc-doctor-quiz` | `expected +0 to be 2` (the no-record case) | The case forces `CCD_OS=linux`, so ccrc's `_plat_mtime` runs GNU `stat -c %Y`, which a Mac's BSD `stat` refuses: no age is read, and the check answers PASS. | The no-record case is a `platformContrast('no record', …)`. Its Linux arm is the case as it was (its title now reads "no record — WARN …" for "no record: WARN …"). Its Darwin arm passes `'darwin'` and pins the darwin truth: a timer unit file is never asked, so an old one PASSes; a run's lock older than 24 h is stuck, in the Linux arm's words and remedy, its age read by `stat -f %m`; a 23 h lock PASSes; a dead pid is no run in flight; an unreadable cadence WARNs and a check table without ccrc's timer reader FAILs. |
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

## Mutation rows

| mutant | expected | measured |
|---|---|---|
| `inflight-manifest.py` reads the swap log from byte 0 (`read_bytes(LOG, start=0)`) | both log-from cases red | red: the Linux case by `MemoryError`, the every-host case by `allocation peak 806751081 over 33554432` |
| the expose Linux case plants the launchd job | red, as on the Mac | red: `expected false to be true` |
| `plantConsoleUnit` ignores `os` and plants by host | the Darwin expose case red on Linux | red: `expected false to be true` |
| the quiz Darwin arm, run on Linux with a `stat -f %m` shim | green | green |
| the same, the shim failing as GNU `stat` does on a Mac | red | red: `expected +0 to be 2` |

The quiz Darwin arm cannot run on a Linux host (GNU `stat -f` is a different flag), so it was proven there under a shell
function standing in for BSD `stat`, then the shim was removed; it runs for real only on the macOS legs.
