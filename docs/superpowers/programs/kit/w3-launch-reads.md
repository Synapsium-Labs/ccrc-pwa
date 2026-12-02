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
| 3 | `GET /api/kit/route` (box token, EXEMPT; `kitHandRouteOf`, through the shared composer `kitComposedRouteOf`, which the reviewer row holds equal to `kitRouteFor`'s mint), the `kit route` row of `ccrc-api`, `ccd kit-run`, `ccrc run`, and the child deny on `kit-run` (deny file, installer loop, the hook's `CCD_KITRUN_RE` arm) | `server/src/kit/handRoute.ts`, `routes.ts`, `auth/gate.ts`, `ccd/ccrc-api`, `ccd/ccd`, `ccd/ccrc`, `shared/api.ts`, `ccd/install-session-hooks.sh`, `ccd/session-hook.sh` |
| 4 | Review 4529's hook round and two scanner findings (below) | `ccd/session-hook.sh` and its tests |

**The hook round (review 4529).** Every new row is refused for a top-level session, a coordinator and a child, each on its main
thread and in a subagent, and each goes red with its change reverted.

| Finding | Change | Rows |
|---|---|---|
| F1 | `CDREST` reads the rest of the payload from the first `cd` or `pushd`, and `FREST` tests each later line, so a `cd` and a find on separate lines are read together | `cd`, `pushd`, the store form, a blank line between, `-fprint x` and `> /tmp/x` as the writer |
| F3 | `FREL` takes any find root that does not start with `/`, `~` or `$`, quoted or not | `find *.kitpin -delete`, `kit`, `*`, `*.kitpin -exec echo {} \; -delete`, a store package |
| F9 | `xargsw` finds `xargs` anywhere in a piped segment, behind a wrapper, and a newline after the pipe no longer splits it | `command`, `/usr/bin/xargs`, `sudo`, `nice`, a newline after the pipe, two registry-rooted rows |
| F10 | `gzip`, `bzip2`, `xz`, `zstd`, `rename` and `split` join `BWR` as command words (a space after), so jq's `split(` is no writer | seven rows, `gzip ~/.cc-sessions/x.kitpin` among them |

`xargsw` is shared, so F9's widening also makes the build, trust, account-directory, roster and kit-path rows stricter. At the
first push four `must-allow.json` rows stood for the open side (two relative deleting finds after a `cd` into `/tmp`, a
`command xargs rm` with no registry root, `gzip /tmp/x`), but none carried a prefilter trigger word, so the hook returned before
`FREL`, `xargsw` or `BWR` ran and they proved nothing about those guards (review 4587 F5). Fix round 1 adds open rows that do
reach the program (below).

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
   9000-byte payload, refused by the kit row's own words, red for the top-level session and its subagent with the fix reverted.
   The child's row and the row that names `.ccrc` stay refused with the fix reverted (a child never had the cap, and `.ccrc` wakes
   the prefilter anyway); their titles say they pin the refusal, not the fix. Review 4587 found the two reads still differed on
   a `$` before a quote (F1); fix round 1 closes that.

**Growth** (each measured with the growth guard's own counter against the merge-base, re-measured on PR A's merge as the base,
`f7c9ed2565`; fix round 2 adds 2 to the hook and 1 to `ccrc`, giving +15 and +38): `ccd/ccd` +59 (D-9228, 24335 to 24394), `ccd/ccrc-doctor-checks` +56 (D-9229), `ccd/ccrc` +37, `ccd/session-hook.sh` +13, `ccd/ccrc-api` +4 (each under the
limit, no waiver), `shared/api.ts` 0. The first push's note said +55, +35 and +9; the measured figures there were +55, +36 and
+8 (review 4587 A10).

## 2. Departures from the plan

Each was named in the plan mail and approved (45810), unless marked.
- **No launch credential** (ruling 1): Task 3 ships without one.
- **`kit-run` is a child-scope deny** (`CHILD_SCOPE_DENY_CCD_VERBS`, one entry on its line), not a SAFETY verb: a top-level session
  is refused by the verb itself.
- **The hand route is its own L1 file** (`handRoute.ts`), a thin caller of `decideKit` and `encodeKitRoute`. Since PR A's merge
  `kitRouteFor` mints every role that has a kit lane once the roles arm is advertised, so the test holds the shared composer equal
  to it for each of them, and the hand run equal to `kitRouteFor`'s own plain answer (review 4587 A1's owed comparison, made at
  the conflict-sync, §5a).
- **The hand run's files are swept by `kit-run` itself**, its settings file and, at PR A's request (45883), its copy of a lane's
  instructions file.
- **A new refusal word, `kit-refused`** (409), for the hand route's decider refusals; the decider's own word rides `refusal`. Not in
  the plan text; added through the holder's yes on `shared/refusal.ts` (45818).
- **The two scanner findings** were added to this round by the coordinator's mail (45837), after the plan.
- **The census's run half is shared** (`readCensusVerb` in `homeCensus.ts`) so the launch reader adds only its shape check, rather
  than a second copy of the gate-run-parse skeleton. Each caller passes its own `ccdCan` gate beside its own `CCD_ARGV` call.
- **D-9230: the census lists a torn pin read as live, with a `record` on every entry** (review 4587 F7). The plan said a torn pin
  is not in the census. `kit-launches` lists every pin `_kit_pin_read` reads as live, so a torn pin whose route is not a valid
  shadow route is listed with its refusal word, and every entry carries `record` (the refusal word, or null). Both doctor checks
  build on it. Defined in the plan's Deviations found; the plan's line under Task 1 is corrected.
- Not named before review 4587 (A7), each now recorded here:
  - **A role other than plain is refused `bad-role`**, the kit doors' existing word, where the plan says `role-unsupported`.
  - **The hook's child arm is its own `CCD_KITRUN_RE`**, beside `CCD_WSADD_RE` with the same head grammar, where the plan says
    widen `CCD_WSADD_RE`: two reasons, two refusal lines.
  - **`_check_kit-launch` sits right after `_check_overlord-mods`**, not at the end of the file: the model-advance checks and
    `_check_model-release-lookup` are pinned as its last functions, and no line below the new check is cited by number.

## 3. Known limits

- **No launch credential** (the coordinator's ruling, call 2581): nothing mints, stores or reads one. The gateway wave designs its
  server side; `ccrc run` takes one then.
- **Old hand-run files** live for at least 8 days: `kit-run` removes its own regular files of both kinds,
  `hand-<12 hex>.settings.json` and `hand-<12 hex>.instructions.md` (the composer's copy of a lane's own instructions file),
  once `-mtime +7` holds (whole days, so at least 8 days old), in `$REG/kit/run/` only. The sweep follows no link and removes
  none, and it skips a `$REG/kit/run` that is itself a link; the composer's write makes no such promise (its `mkdir -p` and
  `mktemp` follow a link standing at `$REG/kit/run` or `$REG/kit`, which no session may write). It is a second cleaner beside
  `_reg_purge` for a recorded reason: a hand id has no registry row, so `_reg_purge` never sees its files. A hand session older
  than that whose Claude Code re-reads its settings file then loses the kit's settings.
- **`ccrc run` reads the upstream lane through `_acct_upstream_id`**, the projection's one reader; any refusal there reads as no
  upstream, and `ccrc run` asks for `--wrapper`.
- **A hand run is the plain role only**, in the project the directory belongs to (a worktree names its parent project), on the
  roster's upstream lane unless `--wrapper` names another.
- **`ccd kit-run` refuses a session by `CLAUDECODE`**, a speed bump (`env -u CLAUDECODE` runs past it); a child's deny file and
  the hook's arm are the second and third layers, accident guards that cannot tell a fixture HOME from the live one.
- **The drift's `launchSettings`** is on the wire only; the console does not draw it yet.
- **F2** (review 4529): a quoted newline inside a find's argument splits the find across the hook's lines, so the find rows do
  not see it whole. Follow-up: test the find rows over the whole payload.
- **The kit store's residuals after fix round 2** (accident guards, as the account arm is): a store name spelled with an ANSI-C
  escape (an octal or hex escape inside `$'…'`; neither the prefilter nor `norm` decodes one); a glob or a brace in the ccrc
  home's own name (`~/.cc[r]c`, `~/{.ccrc,x}`, `~/.c?rc`), which neither reads as the home; `ln` or `install` into the ccrc
  home; a non-recursive copy of a file named `kit` into it; and, after a `cd` into it, a `tar -x` with no `-C` and an `unzip`
  with no `-d` (the destination row has no arm for an archive's implicit target). The hook's store-guard comment and
  CLAUDE.md's residual sentence name them too.
- **What the ccrc home's guard over-refuses**, as the registry's does: a directory named `.ccrc` anywhere outside a literal temp
  root is read as the ccrc home, as one named `.cc-sessions` is read as the registry (`rm -rf /srv/work/fixture/.ccrc` is
  refused; under a literal `/tmp/…` it stays open); and a `find` of the home with a writer is refused whatever its predicates
  (`find ~/.ccrc -name '*.log' -delete`; a find rooted below the home stays open).
- **The child `kit-run` arm's residuals** (review 4587 A4, the same class as `ws-add`'s): `env -u CLAUDECODE ccd kit-run …` (which
  also passes the verb's own `CLAUDECODE` refusal), `env -i`, `nice`, `stdbuf`, `setsid`, a quoted verb, and a payload over
  `MERGE_PARSE_CAP`. A speed bump, as the verb says.
- **`FREL` and `xargsw`'s residuals** (review 4587 A5): after a `cd` into the registry, `find ~+`, `find "$PWD"` and
  `find $(pwd)` read as absolute roots and pass; an `xargs` behind `|&` is not reached. The hook comments now say so.
- **Scanner finding 1's fixture HOME is on `/dev/shm`** (the coordinator's ruling): the per-run temp parent sits under `/tmp`,
  which `KTMP` always exempts, so a HOME there could never show the finding. Each directory is removed after its case and after
  the file; a SIGKILL of the run can leave one behind under the prefix `ccrc-scanner-findings-`.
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

## 5. Fix round 1 (review 4587)

Review run 4587 read `87d868d281` with the full panel and found nothing critical. The coordinator ruled every finding fixed in
this round. Each new row goes red with its change reverted, measured in the tree and restored.

| Finding | Change | Proof |
|---|---|---|
| F1 | Both account prefilter strips (the bash one and the over-cap `sed`) drop a `$` right before a quote before the quote removal, as the program's `norm` does; the strip comment no longer claims the two reads agreed. A top-level `pr$'u'ne` is now refused too | `session-hook-kit-store-parent.test.ts`: the pin-suffix glob spelled `$'i'` and `$"i"`, short and over the cap, for a top-level session, a child and a subagent; 8 red with the bash strip reverted, 4 with the `sed` strip reverted |
| F2 | `ccrc-api`'s `kit route` row checks its project against the project grammar (`KIT_PROJECT_RE`, as `isWsProject`), not `SAFE_RE`; `ccrc run` names the answer's refusal word and says "could not be reached" only when no server answered (no answer, or the client's own `transport`) | `ccrc-run.test.ts`: three rows through the real client against a loopback server: a dotted name launches, a refusal is named, no answer is unreachable; red with the grammar check or the word handling reverted |
| F3 | `hseg` (beside `dseg`) joins the destination row: a recursive copy (`cp`/`scp`), any `mv`, an `rsync` into the ccrc home itself, and a recursive removal of it, refused for every caller | 15 forms × 3 callers refused (42 red with `hseg` taken out; one form was already refused by the private-store row); 5 open rows stay open (a single file copied in, one copied out, `ls`, `cat`, `find`); the one pinned-open `rsync` into the ccrc home in the account-deny suite now asserts the refusal |
| F4 | None in code | `kit-routes.test.ts`: the drift route with `kit-launches-v1` advertised and a census answer (a foreign hook makes the row `differs`), the cap absent (no ask, no `launchSettings`), each unreadable answer and a live session missing from the census (`unmeasured`); red with `launchOf(s.id)` or the mapping reverted |
| F5 | Open rows that carry a trigger word, so the program runs: 9 in `session-hook-account-deny.test.ts` for six callers and 14 in `must-allow.json` (with F3's open rows) | Each of `FREL`, `BWR`'s new words and `xargsw` widened in turn turns new open rows red |
| F6 | None in code | `ccd-kit-run.test.ts`: the home instructions file with a workdir outside HOME refuses `home-instructions-dropped:workdir-outside-home`, under HOME it launches; the pair goes red when `$7` is ignored |
| F7 | D-9230, defined in the plan, and the plan's Task 1 line corrected | — |
| A1 | The hand-route test's titles and comments say what it holds | — |
| A2 | The refused-launch wording: no new pane starts, and one already running is not measured | `ccrc-doctor-kit-launch.test.ts` |
| A3 | `overlord-mods` reads hooks a package's own `.claude-plugin/plugin.json` declares, as ccd does; a manifest it cannot read may carry one | `ccrc-doctor-overlord-mods.test.ts`: declares, unreadable (FAIL), none (pass); red with the read removed |
| A4, A5 | The hook comments name what the child `kit-run` arm and `FREL`/`xargsw` do not cover (§3) | — |
| A6 | `ccd`'s comments: the sweep removes files at least 8 days old and follows no link, while the composer's `mkdir -p` follows one (PR A's yes); `ccrc run` reads the upstream id through `_acct_upstream_id` itself; §3 names both hand file kinds | — |
| A7 | The three unrecorded departures listed in §2 | — |
| A8 | `TOKEN_DETAIL` is owned by `coord/token.ts`, beside `checkMailToken`; the Overlord's inbox file re-exports it and the kit route imports it from there. The ring data says seven kit doors (SC3's yes) | The older lanes' private copies (continuity, quiz, linking, plan) are a follow-up (§6) |
| A9 | The scanner-finding test's titles say what each row proves; finding 1's HOME stays on `/dev/shm` by ruling, removed after each case and after the file | — |
| A10 | The figures in §1 and this section | — |
| A11 | Nothing to change: merge commit `dc91e790cb` keeps its `# Conflicts:` lines and has no co-author trailer; a published commit is not rewritten | — |
| A12 | One line pins the row `state: 'same'` beside an unmeasured `launchSettings` | `kit-drift.test.ts` |

Two hook refusals came up in this round, each reported to the coordinator and not rerouted: a read-only search whose pattern held
the environment command's name (answer: read the file with the Read tool), and a subagent's probe script whose text named the
store forms (answer: write forms only into test files, and run the hook only through `ccrc test`). A Sonnet subagent's
mutation of `ccd/ccd` (PR A's file) for F6's proof was temporary and fully reverted.

## 5a. Conflict-sync on PR A's merge

PR A (#3975) merged as `f7c9ed2565`, and this branch no longer merged with it, so main was merged in (the coordinator's
conflict-sync). Two files conflicted:
- `ccd/ccd`: PR A rewrote the composer's instructions block (the lane's file rides by value; a profile that keeps its own setting
  sources takes neither rule). The hand run's workdir argument (`$7`) now sits in PR A's block, and both comments above the
  settings file's write stand.
- `server/test/ccdCapTokens.ts`: the token list holds both `kit-launches-v1` and `kit-roles-v1`.

What PR A's merge changed for this branch's readers, each with a row:
- PR A composes a live launch for every role. The census reads a worker's, a plain session's and an Overlord's pin the same way, the
  Overlord's file holding its own profile's surface settings (`ccd-kit-launches.test.ts`), and `overlord-mods` reads the Overlord's
  own profile hooks as ccrc's and passes (`ccrc-doctor-overlord-mods.test.ts`).
- A lane word in a pin's record (`KIT_LANE_WORDS`: a fact of the lane the first launch sat on) is no longer a refusal: the next spawn
  re-checks the current lane. The census therefore lists no record for it (four rows), while `home-instructions-dropped:workdir-outside-home`
  keeps its record. The doctor and server census rows that used `lane-env-unreadable` as a refusal now use `kit-flags-conflict`, a
  word of the pin, and the census header says so.
- The hand route's plain row now compares `kitHandRouteOf` with `kitRouteFor`'s plain answer (§2).

## 5b. Fix round 2 (review 4619)

Review run 4619 read `4b8e447e1b` with a narrow panel and found nothing critical. The coordinator ruled every finding fixed in
one push. Each new row goes red with its change reverted, measured in the tree and restored.

| Finding | Change | Proof |
|---|---|---|
| F1 | A recursive removal of the ccrc home by its act, not only its `rm` spelling: a `find` rooted at it with `-delete`, a writing `-exec` or an `xargs` writer (`FABS` now names the home), and, after a `cd` or `pushd` into it, `rm -r .` and a `find` of `.` or `kit` with a writer (a new `dmatch` row of the `.cc-sessions` cd row's shape, through `cdthen`, `CDREST`, `hseg(DOT)` and `FDOT`) | `session-hook-kit-store-parent.test.ts`: 8 find rows and 16 cd rows, each for four callers; red with `FABS` reverted (8 per caller) and with the cd row removed (16 per caller). Open: a reading find, a find rooted below the home, `rm -f` of one file under it, and after the cd `cp notes.md .`, `ls -la .`, `find . -name '*.md'`, `rm -rf ./logs` |
| F2 | The same cd row refuses a recursive `cp` (`.`, `./`, a relative source), `mv`, `rsync` into `.` and the `pushd` spelling. `tar -x` and `unzip` with no target after the cd stay open, named as residuals | Among the 16 cd rows |
| F3 | `RCP` reads GNU's abbreviations (`--rec…`, `--ar…`, rm's `--r`, `--re`; `--reflink` and `--remove-destination` stay open); `DIRL` reads an `&>` or `&>>` after the destination (shared with the registry's arm, which gains the same). A glob or brace in the home's name is a named residual | 8 abbreviation rows and 4 `&>` rows per caller, red with `RCP` and `DIRL` reverted |
| F4 | None in code | One `pr$'u'ne` row per caller, red with the bash strip's `$` removals reverted |
| F5 | One sentence in §3: a directory named `.ccrc` is read as the home, as `.cc-sessions` is | — |
| F6 | The child's subagent is a fourth caller for every row of `session-hook-kit-store-parent.test.ts` | 292 rows |
| F7 | A launch with no settings file reads "the launch has written no settings file; the lane may be refusing it", in `kit-launch` and `overlord-mods`, and the remedy no longer says the next spawn rewrites it (the rebrand worker's yes on the two files it holds) | `ccrc-doctor-kit-launch.test.ts`: a lane-word pin (no record) with no file; `ccrc-doctor-overlord-mods.test.ts`'s absent row |
| F8 | `ccrc run` says "the server's answer could not be read" for an answer that is neither a route nor an `ok:false` refusal (the rebrand worker's yes) | `ccrc-run.test.ts`: an `ok:true` with no route and a proxy's HTML page; both red with the check reverted |
| F9 | The comment says what each row of the workdir pair proves | — |
| F10 | `linear/proxyRoutes.ts` joins the `TOKEN_DETAIL` follow-up (§6) | — |

The `DIRL` change widens the registry's destination row too: a copy into `~/.cc-sessions` followed by `&>` is now refused, the
same direction as the rest. Seven open rows joined `must-allow.json`.

## 6. What later waves owe

- The launch credential and `ccrc run`'s use of it (the gateway wave).
- The console drawing a drift row's `launchSettings`.
- The Overlord's hook approval record (spec §10's "unless the operator approved that package for the Overlord"): `overlord-mods`
  FAILs any package with a hook in a live Overlord's kit until one exists.
- One owner for the box token's refusal details: the private `TOKEN_DETAIL` copies in `continuity/routes.ts`,
  `continuity/quizRoutes.ts`, `linking/routes.ts`, `coord/planRoutes.ts` and `linear/proxyRoutes.ts` move to `coord/token.ts`
  (review 4587 A8). The Linear proxy's two sentences name the Linear proxy where the owner says "this lane", so the owner would
  take the lane's name, or that file keeps its own words for that recorded reason (review 4619 F10).
- One composer: `kitRouteFor` and `kitComposedRouteOf` each ask `decideKit` and `encodeKitRoute` in the same few lines; `kitRouteFor`
  can call the shared composer with its mode. Until then the hand-route rows hold the two equal for every role `kitRouteFor` mints.
