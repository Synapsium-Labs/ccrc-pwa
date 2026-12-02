# Generated session names stop being reused

**Goal:** a workspace name ccd draws for itself is never one an earlier session of the same project already had. The
operator asked on 2026-12-02: "can we make names more unique so that there is no name clash generally?"

**Measured (2026-12-02).** `_ws_slug_new` (`ccd/ccd#_ws_slug_new`) drew `<adjective>-<noun>` from 12 adjectives and 12
nouns, 144 names per project, and took a draw when `_ws_slug_free` found no registry file for `<project>-<slug>` and
`_ws_slug_git_state` found no branch, worktree or path for it. Once a session's registry row was purged, its name could
be drawn again while its leftovers still stood: its temp root `~/.cc-tmp/<id>`, Claude Code's per-directory temp dir
under `${TMPDIR:-/tmp}/claude-<uid>/`, and its tombstone `$REG/.reaped/<id>.json`. On a fleet box a closed reviewer's
temp folder was taken over by a new live reviewer of the same name an hour later, so a disk cleanup by name was no
longer safe.

## Task 1: a random tail on every generated name

- [x] Red first, `server/test/ccd-ws-slug-unique.test.ts`: a generated slug is `<adjective>-<noun>-<tail>`, the tail
  four lowercase base36 characters; 300 tails drawn in one shell are each four base36 characters and almost all
  distinct; a tail is still drawn when `od` cannot read `/dev/urandom`; every adjective and noun with the widest tail
  passes `_ws_slug_valid` and `WORKSPACE_SLUG_RE`.
- [x] `_ws_slug_tail` (`ccd/ccd#_ws_slug_tail`) reads 32 bits from `/dev/urandom` with `od` (on Linux and macOS
  alike) and writes four base36 digits into `_WS_TAIL`, in the caller's shell rather than through a command
  substitution, so its `$RANDOM` fallback advances the caller's generator (bash before 5.1 does not reseed `$RANDOM` in
  a subshell, so two subshells would draw the same value). The fallback is two `$RANDOM` draws, 30 bits, used only when
  `od` fails.
- [x] The longest name is `bright-prairie-` plus four, 19 characters: inside the slug grammar's 31, the branch
  budget's 40 (`ws/` plus 19), and the console's card budget (`NAME_BUDGET`, 28, and 22 beside the coordinator cell),
  so no card ever shortens a generated name by dropping its tail (`pwa/test/generated-name-fits-card.test.ts` reads the
  word lists out of `ccd/ccd`). The id cap (`_reg_id_cap`, 128 bytes) is unchanged; a project name of 108 or more
  bytes now leaves a generated name no room, where 114 did before, and ws-add refuses it the same way.
- [x] There are 144 × 36^4 (about 242 million) names per project.

## Task 2: a generated name is not one an earlier session left anything behind under

- [x] Red first, the same file: with the draw pinned to one candidate, each of the tombstone, the temp root (a
  directory, and a dangling link), any `~/.cc-tmp/<id>+<inc>` incarnation of it, and Claude Code's temp dir (under the logical worktree path and under its resolved
  one) makes `_ws_slug_new` find no free name; with two candidates it takes the clean one.
- [x] `_ws_slug_leftover` (`ccd/ccd#_ws_slug_leftover`), defined beside `_ws_slug_free` and `_ws_slug_residue`, is the
  one owner of "an earlier session of this id left something outside the registry". It prints every leftover it
  finds, so each reason it refuses is one it names. `_ws_slug_new`'s random loop asks it between the registry and git.
  At the coordinator's direction it also counts `~/.cc-tmp/<id>+*`: the temp-cleanup design (draft #4037) names a
  child's temp root `<id>+<inc>`, so the two changes agree whichever lands first. A nested id's incarnation
  (`<id>-x+<inc>`) is not matched, and a case pins that.
- [x] Claude Code's temp dir is derived by one helper, `_ws_claude_tmpdir` (`ccd/ccd#_ws_claude_tmpdir`), moved out of
  `_ws_reclaim_residue` with its derivation unchanged (`${TMPDIR:-/tmp}/claude-<uid>/<path with / turned into ->`, and
  `CCD_RECLAIM_RESIDUE_ROOT` for the test harness). `ccd-child-reclaim-verb-tail.test.ts`'s residue cases are its
  characterization, green before and after the move.
- [x] The worktree directory is NOT asked again: `_ws_slug_git_state`'s `taken path` arm already owns it and the loop
  already consults it. A control case pins that a directory at the worktree path still stops the draw.

## What stays as it was

- **A name someone chose keeps today's behaviour.** `CCD_WS_SLUG`, `ccd ws-add <project> <slug>` and a coordinator's
  `--slug` are judged by the registry and git exactly as before, and a leftover does not refuse them. Refusing a reused
  chosen name is a separate identity design; a case pins that a tombstone does not refuse a chosen name.
- **`_ws_slug_free` still reads the registry alone.** Its other callers need exactly that: the collector
  (`_ws_collect_registered`) and the disk-retention loose-entry check (`_ws_loose_slug_held`) ask whether a registry row
  of an id stands, about the very temp roots this change counts as leftovers. Widening it would make the collector
  never take a root. A case pins that a temp root does not make `_ws_slug_free` refuse.

## Residuals

- A leftover path that cannot be examined (an unsearchable `~/.cc-tmp`, `.reaped` or Claude Code temp root) reads as
  no leftover, so the draw goes on. Refusing there would stop every ws-add on a permission fault, and with the tail a
  draw landing on an earlier id is about one in 242 million per earlier session.
- Claude Code's per-directory name is taken as the path with `/` turned into `-`, the derivation `ccd-tmp-sweep` and
  the residue probe already use. A worktree path holding other characters Claude Code rewrites is not matched under
  that spelling.
- Claude Code's transcript directory for the worktree path (`<config>/projects/<path>`, in each account's config dir)
  is not asked: it is not under ccd's home layout, and the tail already makes a repeat path vanishingly rare.
- Older ids keep their two-word names; nothing renames them.

## Deviations found

- **D-TBD-unique-names-tail** — generated workspace names gain a four-character base36 tail, `<adjective>-<noun>-<tail>`,
  so the 144-name pool per project that recycled purged names becomes about 242 million.
- **D-TBD-unique-names-leftover** — a generated name is refused while a tombstone, a temp root (or a `<id>+<inc>`
  incarnation of one) or Claude Code's temp dir of that id stands; the check is a new owner beside `_ws_slug_free` rather than a widening of it, because the
  collector and the disk-retention census need `_ws_slug_free` to answer about registry rows alone.
