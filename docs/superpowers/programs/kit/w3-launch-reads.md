# Kit W3, PR B: what a launch loads, `ccrc run`, and the hook round (task note)

Plan: `docs/superpowers/plans/2026-12-01-kit-w3-launch-reads.md` (PR A's Tasks 8 to 12, renumbered 1 to 5). PR A, the launch for
every role, is a separate PR; the two share `ccd/ccd` in different functions and the pin's format, which neither changes.

## In short

- **The launch census.** `ccd kit-launches --all` (read-only, behind `kit-launches-v1`) lists every session whose pin reads live:
  its entries, its launch's refusal word, and what its own settings file loads (state, hook events and fingerprints, status line,
  env key count). Names and counts only. The server reads it (`readLaunchCensus`), and a live pin's drift row carries
  `launchSettings`: a hook there that is not ccrc's makes the row differ.
- **Doctor reads what a launch loads.** `overlord-mods` reads a live Overlord's launch settings file and pinned packages instead
  of its account home, and a new check, `kit-launch`, reads every live launch.
- **`ccrc run`.** A person's hand session with the plain role's kit: `GET /api/kit/route` (a box-token read, EXEMPT) answers the
  plain kit for the project, and `ccd kit-run` composes it with the live arm's own composer and execs the lane's launcher in the
  person's terminal. No launch credential this wave.
- **The hook round.** Review 4529's F1, F3, F9 and F10 closed, F2 a named known limit, F4 to F8's words corrected; the store
  guard measured for a child and a top-level session; two scanner findings triaged, both real, both fixed.

## 1. What landed

| Task | What | Where |
|---|---|---|
| 1 | `ccd kit-launches --all` (read-only, `kit-launches-v1`), the agent's grant on `--all`, `readLaunchCensus` (the run half shared with the home census as `readCensusVerb`), and a live pin's drift row's `launchSettings` | `ccd/ccd`, `agent/src/whitelist.ts`, `server/src/kit/launchCensus.ts`, `homeCensus.ts`, `driftOf.ts`, `routes.ts`, `shared/kit.ts` |
| 2 | `overlord-mods` reads a live Overlord's launch settings and packages instead of its home (the homes as before when the census cannot be measured); a new `kit-launch` check | `ccd/ccrc-doctor-checks` |
| 3 | `GET /api/kit/route` (box token, EXEMPT; `kitHandRouteOf`, held equal to `kitRouteFor`'s live mint), the `kit route` row of `ccrc-api`, `ccd kit-run`, `ccrc run`, and the child deny on `kit-run` (deny file, installer loop, the hook's `CCD_KITRUN_RE` arm) | `server/src/kit/handRoute.ts`, `routes.ts`, `auth/gate.ts`, `ccd/ccrc-api`, `ccd/ccd`, `ccd/ccrc`, `shared/api.ts`, `ccd/install-session-hooks.sh`, `ccd/session-hook.sh` |
| 4 | Review 4529's hook round and two scanner findings (below) | `ccd/session-hook.sh` and its tests |

**The hook round (review 4529).** Every new row is refused for a top-level session, a coordinator and a child, each on its main
thread and in a subagent, and each goes red with its change reverted.

| Finding | Change | Rows |
|---|---|---|
| F1 | `CDREST` reads the rest of the payload from the first `cd` or `pushd`, and `FREST` tests each later line, so a `cd` and a find on separate lines are read together | `cd`, `pushd`, the store form, a blank line between, `-fprint x` and `> /tmp/x` as the writer |
| F3 | `FREL` takes any find root that does not start with `/`, `~` or `$`, quoted or not | `find *.kitpin -delete`, `kit`, `*`, `*.kitpin -exec echo {} \; -delete`, a store package |
| F9 | `xargsw` finds `xargs` anywhere in a piped segment, behind a wrapper, and a newline after the pipe no longer splits it | `command`, `/usr/bin/xargs`, `sudo`, `nice`, a newline after the pipe, two registry-rooted rows |
| F10 | `gzip`, `bzip2`, `xz`, `zstd`, `rename` and `split` join `BWR` as command words (a space after), so jq's `split(` is no writer | seven rows, `gzip ~/.cc-sessions/x.kitpin` among them |

`xargsw` is shared, so F9's widening also makes the build, trust, account-directory, roster and kit-path rows stricter. Four
`must-allow.json` rows hold the open side: two relative deleting finds after a `cd` into `/tmp` (`find src -name '*.o' -delete`,
`find * -delete`), `find . -name '*.log' | command xargs rm` with no registry root, and `gzip /tmp/x`; the test's own open rows
add a jq `split("/")` over a registry file.

**The store guard.** Wave 5 put `~/.ccrc/kit/**` on the account write list every spawn carries. An Edit and a Write under the
store and two Bash writes are refused with the account arm's reason for all six callers; with the store's two patterns removed
from a copy of the hook, all four rows are allowed for a top-level session, its subagent and a child.

**The two scanner findings** (the coordinator's mail 45837, raised against the hook as #3913 landed it). Both were real.
1. The temp-root containment: `KTMP` (`ccd/session-hook.sh`) took `$TMPDIR` as a temp root, whose paths the kit rows leave open
   for a fixture home, unless it EQUALLED `$HOME`. A TMPDIR that is an ancestor of HOME exempted every path of the home. It now
   keeps TMPDIR out when HOME is inside it or is it (`HOME + "/"` under `TMPDIR + "/"`). The other shapes the finding names do not
   arise: every root is matched with a `/` after it, so `/tmp/x` never matches `/tmp/xy`; `kitexempt` normalises `..` before it
   tests (`pnorm`); and `kstrip` keeps a word holding `..` as written (`KNL`). A symbolic link into the registry stays wave 5's
   named residual. Rows: a HOME under `/dev/shm` with TMPDIR its parent or itself (refused), a TMPDIR beside HOME (open), a name
   that only shares TMPDIR's prefix (refused), `..` out of a temp root (refused).
2. The prefilter and the program: the account arm's prefilter reads a Bash payload with quotes and backslashes removed, as the
   program's `norm` does, but on a session that is not a child it skipped that strip over `APF_ACCT_STRIP_MAX` (8192 bytes), so
   a long payload whose kit path is split by quotes (`x.k''itpin`) never reached the program. Over the cap the same strip now
   runs in one linear `sed` (the payload is one JSON line). Rows: the quote- and backslash-split pin and store paths in a
   9000-byte payload, refused by the kit row's own words, red for the top-level session and its subagent with the fix reverted
   (a child never had the cap).

**Growth.** `ccd/ccd` +59 (D-9228), `ccd/ccrc-doctor-checks` +55 (D-9229), `ccd/ccrc` +35, `ccd/session-hook.sh` +9 (under the
limit, no waiver), `shared/api.ts` 0: each measured with the growth guard's own counter against the merge-base.

## 2. Departures from the plan

Each was named in the plan mail and approved (45810), unless marked.
- **No launch credential** (ruling 1): Task 3 ships without one.
- **`kit-run` is a child-scope deny** (`CHILD_SCOPE_DENY_CCD_VERBS`, one entry on its line), not a SAFETY verb: a top-level session
  is refused by the verb itself.
- **The hand route is its own L1 file** (`handRoute.ts`), a thin caller of `decideKit` and `encodeKitRoute`; a test holds its answer
  equal to `kitRouteFor`'s for every role the mint covers.
- **The hand run's files are swept by `kit-run` itself**, its settings file and, at PR A's request (45883), its copy of a lane's
  instructions file.
- **A new refusal word, `kit-refused`** (409), for the hand route's decider refusals; the decider's own word rides `refusal`. Not in
  the plan text; added through the holder's yes on `shared/refusal.ts` (45818).
- **The two scanner findings** were added to this round by the coordinator's mail (45837), after the plan.
- **The census's run half is shared** (`readCensusVerb` in `homeCensus.ts`) so the launch reader adds only its shape check, rather
  than a second copy of the gate-run-parse skeleton.

## 3. Known limits

- **No launch credential** (the coordinator's ruling, call 2581): nothing mints, stores or reads one. The gateway wave designs its
  server side; `ccrc run` takes one then.
- **Old hand-run settings files** live for 7 days: `kit-run` removes its own regular files named `hand-<12 hex>.settings.json`
  older than that, in `$REG/kit/run/` only, never following a link. It is a second cleaner beside `_reg_purge` for a recorded
  reason: a hand id has no registry row, so `_reg_purge` never sees its file. A hand session older than 7 days whose Claude Code
  re-reads its settings file then loses the kit's settings.
- **A hand run is the plain role only**, in the project the directory belongs to (a worktree names its parent project), on the
  roster's upstream lane unless `--wrapper` names another.
- **`ccd kit-run` refuses a session by `CLAUDECODE`**, a speed bump (`env -u CLAUDECODE` runs past it); a child's deny file and
  the hook's arm are the second and third layers, accident guards that cannot tell a fixture HOME from the live one.
- **The drift's `launchSettings`** is on the wire only; the console does not draw it yet.
- **F2** (review 4529): a quoted newline inside a find's argument splits the find across the hook's lines, so the find rows do
  not see it whole. Follow-up: test the find rows over the whole payload.
- Wave 5's residual lists stand (`w2-live-arm-pr-b.md` §5 and §9).

## 4. Corrections to merged text

Review 4529's word findings, each correcting merged text in place where the file is this PR's to edit, and here where it is not.
- **F4** — `w2-live-arm-pr-b.md` §9, "What the line-wide rule over-refuses", lists only refusals after a kit find. It also
  refuses the other direction: a deleting find first, then a read that names a kit word or the registry
  (`find /tmp/scratch -delete && ls ~/.cc-sessions`). The hook comment and the test comment now say so, and two rows pin it.
- **F5** — `kit-pin-compose-parity.test.ts`'s header said the known difference has two shapes; it covers any role ccd cannot
  check, and the third shape (a shadow pin whose role is no launch-profile row, with the profiles file unreadable) is named.
- **F6** — `2026-11-30-kit-w2-live-arm.md`, D-9201's sentence "A shadow launch still never refuses … even when the launch
  profiles file cannot be read" is too absolute: a started session whose route is `v1:shadow:` with a TORN pin still refuses
  `kit-vocab-unavailable`. It should read: "a well-formed shadow pin, or a first launch of a shadow route, never refuses".
- **F7** — `server/test/growth-waivers/D-9199-session-hook.json`'s reason still lists `DIRF` among the current mechanisms and keeps
  round 2's "the exec arm reads up to its own terminator"; round 3 replaced both with the line-wide `FREST` rule.
- **F8** — `session-hook-account-deny.test.ts`'s comment on the first find rows said each of three was open at e75714a92d; the
  `-print0 | xargs -0 rm` row was already refused there by the xargs arm. Corrected in the test.
- **The F1 hook comment** said the per-segment clause of `dseg` covers a `cd` and a find on two lines; it did not. Rewritten, and
  F1 closes the case.

## 5. What later waves owe

- The launch credential and `ccrc run`'s use of it (the gateway wave).
- The console drawing a drift row's `launchSettings`.
- The Overlord's hook approval record (spec §10's "unless the operator approved that package for the Overlord"): `overlord-mods`
  FAILs any package with a hook in a live Overlord's kit until one exists.
