# Wave 342, macOS legs H: a lock with no wait on darwin

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md` ("The second measurement" cuts further PRs, G and on).
Base: main `b831e6a90c`. No deviation number was allocated for this wave; what the ledger should learn is below.

## What the second measurement found

On the Mac run of main (macos.yml run 47510370319), two reds come from the same tool:

- `ccd-inflight`'s generation read: `expected '-' to be '0189abcd-…'`. The restart manifest reads the row's generation
  under the compaction lock with a wait of 0, and `_compact_lock_acquire` spelled that wait `flock -w 0`.
- `session-hook-precompact-refuse`'s "a print that fails": `expected [] to deeply equal [ 'refused', 'pre' ]`. The hook
  ran with its stdout closed, and `_hook_lock_acquire`'s flock answered 1.

Homebrew's flock (0.4.0, the one a macOS box and the macOS CI legs install) differs from util-linux's in two ways:

1. A wait of 0 is a usage error. `flock -w 0 <fd>` exits 64 (EX_USAGE) without trying the lock. util-linux takes it as
   a try.
2. A closed stdout turns its exit status into 1 at exit, after it took the lock.

## Every flock call, and the wait it passes (measured at `b831e6a90c`)

| File | Site | Wait | Can it be 0? |
|---|---|---|---|
| `ccd/ccd` | `_compact_lock_acquire` | its `<wait>` argument: `COMPACT_LOCK_WAIT` (5) at eight calls, `0` at `_inflight_write`'s generation read | **yes, one call** |
| `ccd/ccd` | the ignored-scan retry | `REAP_IGNLOCK_WAIT` (5) | no |
| `ccd/ccd` | `_affinity_slot_take` | literal 2 | no |
| `ccd/ccd` | the tmux server spawn | `TMUX_SERVER_LOCK_WAIT` (15) | no |
| `ccd/ccd` | eight `flock -n` sites: `_lc_rotate`, `cmd_ws_add`, `cmd_ws_restore`, `_ws_reap_lock_run`, `_carry_slot_take`, `_inflight_slot_take`, `_ws_expire_spawn_gate`, `_ws_collect_audit_contained` | a try | n/a |
| `ccd/session-hook.sh` | `_hook_lock_acquire` | `COMPACT_LOCK_WAIT` (5) or `COMPACT_LOCK_WAIT_SERVE` (2) | no |
| `ccd/session-hook.sh` | the join file's rotation | `-n` | n/a |

So the one zero wait is the generation read. Neither hook helper passes 0, but both can meet a closed stdout.

## What changed

- `ccd/ccd`: `_compact_lock_flock <wait> <fd>` is the compaction lock's one flock call. A wait of 0 is `flock -n`, any
  other `flock -w <wait>`, and flock's stdout goes to /dev/null. `_compact_lock_acquire` calls it. One row in
  `ccd/contexts.tsv` (C3, beside its caller).
- `ccd/session-hook.sh`: both flock calls send flock's stdout to /dev/null. The hook's current holder (the collaboration turn-end
  wave) agreed to the two-line hunk by peer packet before the edit.
- Tests: `server/test/flockShim.ts` plants a Homebrew-shaped flock first on a fixture PATH, so the Linux suite shows the
  Mac's answer. `ccd-inflight` gains the generation read under that flock, `ccd-flock-wait` covers the helper and scans
  every other `flock -w` in ccd for a wait that can be 0, and `session-hook-flock-stdout` runs the failed-print
  PreCompact under that flock and scans the hook's two calls. Every one of these was red on main and is green with the fix.

## Not changed, for the ledger

- Other scripts under `ccd/` also call flock: `ccd/ccrc`'s `flock -w "$bound"`, for example. They were outside this wave's
  measurement (`ccd/ccd` and the hook only). Whether any of them can pass 0, or meet a closed stdout, is unmeasured.
- The eight `flock -n` sites in `ccd/ccd` have no stdout redirect. Under Homebrew's flock with a closed stdout they
  would read a free lock as held. None is known to run with stdout closed. Source-text pins in other suites name their
  exact text, so moving them onto the helper is a follow-up of its own.
