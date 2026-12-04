# main's macOS legs go green, PR C1: darwin cases for the ccd tests (wave 329, run 4960)

Plan: `docs/superpowers/plans/2026-12-04-macos-legs-green.md`, section "PR C1" (#4269). Ticket `macos-legs-c1-ccd`. The red
rows are the ones macos.yml run 47343601094 measured on `main`. Each Linux assertion is unchanged, no case is skipped on
darwin, and `platformFixtures.ts` is untouched.

## What was built

| file | Mac rows | darwin truth | form |
|---|---|---|---|
| `ccd-launch-profile` | 15 | The recorded spawn differs from Linux's in two of ccd's platform arms, and nowhere else: the entry-identity writer (`_plat_workdirid_pane`: BSD `stat -f %d:%i:%B`, a rename with no `mv -T`) and the tool-child priority (`_tool_adj_env` is Linux only, so darwin has no shell prefix). | On darwin the recording is swapped piece by piece, each piece exactly once or a throw, so every existing case still pins the spawn byte for byte. A `platformContrast` names each platform's arms. A case that runs on every host composes the spawn for darwin (`CCD_OS` set after the source) and pins it to the swapped recording, stderr included. |
| `ccd-kit-roles` | 1 | The size check's fooling stub learns that its stdin is the lane file by BSD `stat` with no file, which reads fd 0, and compares device and inode. There is no /proc on darwin. | `platformContrast` over one shared body. |
| `ccd-docs-folder` | 1 | Unlinking a directory answers `EPERM` on darwin and `EISDIR` on Linux (unlink(2)). | `platformContrast` over one shared body, parametrised by the reason. |
| `ccd-docs-folder-read` | 1 | APFS refuses to create a name that is not UTF-8 (`EILSEQ`), so the reader's `invalid-utf8` reason has no input on darwin. The other three reasons are planted and counted the same. | `platformContrast`. The darwin arm is the coordinator's ruling: the plant is refused `EILSEQ`, then the count is 3 (unsafe-char 2, too-long 1). |

## What the ledger should learn

- **A second darwin difference in the launch-profile pin.** The plan named only the workdirid arm. The Mac's 14 recorded
  spawn lines also lack `CCD_TOOL_ADJ_INNER=… CLAUDE_CODE_SHELL_PREFIX=…`, by design (D-5241: Linux only). Every one of
  the 14 lines in the run's log equals the recording with both arms swapped, measured.
- **darwin refuses a path argument past 1024 bytes.** macos.yml run 47387620494 on this branch measured the
  docs-folder-read darwin arm red at its plant: the fixture's absolute path to the 15-level nest is longer than darwin's
  `PATH_MAX`, so `mkdirSync` answered `ENAMETOOLONG` before ccd ran. The reader is not affected: it walks from each
  parent's descriptor, and too-long is judged on the path below the section. The fixture now plants (and removes) the
  nest the same way, from descriptors, on both platforms.
- **No darwin name lands in `invalid-utf8`.** Ruled by the coordinator for run 4960 without a Mac measurement of other byte
  sequences. The darwin arm claims only what was measured: byte 0xff is refused with `EILSEQ`.

## Mutation rows (Linux, through `ccrc test`)

| mutant | killed by |
|---|---|
| the darwin `stat` piece spelled `stat -f %d:%i .` | the any-host darwin composition case |
| the Linux stub reads `/proc/self/fd/9` (never matches) | the kit-roles Linux arm, with the Mac's own error (`ENOENT … kit/run`) |
| the Linux docs-folder arm expects `EPERM` | the docs-folder Linux arm |
| the Linux docs-folder-read arm does not plant the non-UTF-8 name | the docs-folder-read Linux arm (count 3, not 4) |
| the descriptor-planted nest is 14 levels, not 15 (its path fits) | the docs-folder-read Linux arm (`y.md` is listed) |

The darwin arms run on a Mac only. Their evidence is the macos.yml run dispatched on this branch: run 47387620494 at
308c6aa109 measured `ccd-kit-roles` (54, 1 skipped), `ccd-launch-profile` (29, 1 skipped) and `ccd-docs-folder` (40, 1
skipped) green, and `ccd-docs-folder-read` red at the nest's plant (above), which the second round fixes.
