# Temp root cleanup: why session temp folders stay, and the fix

**Spec** · 2026-12-02 · Status: ruled by the operator on 2026-12-02 (§14), rev 1 · Plan: `docs/superpowers/plans/2026-12-02-temp-root-cleanup.md` · Owner: the ccrc coordinator · Issue: to be filed (the operator's
question of 2026-12-02, "can we consider why temp folders are NOT being cleaned up?") · Related:
`docs/superpowers/specs/2026-09-22-child-workspace-reclamation-design.md` (§5.2 the child temp root, §5.6 the reclaim
tail, §5.10 `ws-collect`), `docs/superpowers/specs/2026-10-23-fleet-disk-retention-design.md` (§2.1 the live arm,
§2.3 the orphan-tree lane, §2.4 the loose arm, §2.5 pressure, §2.7.1 the nested rescue),
`docs/superpowers/specs/2026-10-12-path-identity-design.md` (the witness and leaf identity),
`docs/superpowers/plans/2026-11-22-collector-witness-device.md` (D-8948), and the parallel change that makes
ccd's generated session names unique (`<adjective>-<noun>-<4 base36>`; a generated name counts as taken while any
leftover of an earlier session of that id stands), which this spec treats as landed.

## In short

The fleet volume reached 98% on 2026-12-01. On 2026-12-02 `~/.cc-tmp` held **139 GB** in 113 temp roots, and
**134 GB of it sat in 76 roots whose session had already ended and whose registry row was gone**. Each of those 76
roots was left by the same step: the reclaim tail tried to remove it when the child's run closed, and **kept it,
because one `.git` entry inside it could not be proven harmless**. That entry was a test fixture: a `.git` file
naming a git directory that does not exist (56 roots), a `.git` symbolic link that dangles or points back inside
the root (13 roots), or a folder the session made unreadable or more than 1,024 `.git` files (7 roots). The
collector that should pick up a kept root uses **the same check**, so it refuses the same roots for good. Most
of the 134 GB is less than two days old: one project's reviewer children leave 3 to 18 GB each, and the volume
grew about 49 GB in a day.

Nothing here is a missing switch. The lanes are live; one rule in the shared removal helper is stricter than its
purpose. The fix:

1. **The checkout rule refuses only what it must** (§4.1). A `.git` file whose git directory is absent and spelled
   inside its own folder, and a `.git` link that dangles or points inside the root, are content, not checkouts. A
   folder the session's own uid made unreadable is opened again inside the quarantine. The `.git` count cap
   becomes a time bound. One change in `ccd/ccd#_ws_leaf_checkout_one` fixes both the reclaim tail (at run end)
   and the collector (the 134 GB backlog).
   Before any removal, the removal helper rescues each repository in the root that holds work on none of its
   remotes into the project's attic (§4.1.1).
2. **A temp root carries its incarnation** (§5). A child's root becomes `~/.cc-tmp/<id>+<inc>`, minted when the
   row is created, so two sessions that share a coordinator-chosen name never share a root, and the collector can
   take an earlier incarnation's root while a later one runs.
3. **Three smaller exits** (§4.3 to §4.5): linked worktrees inside a live child's root join the orphan-tree lane;
   a retired session's Claude Code scratch under `/tmp/claude-<uid>` goes 6 hours after its row is retired,
   not 7 days after its last write; a quarantine slot that only root can empty is retried daily, not hourly, and
   shown to the operator once.

It ships live, with an automatic stop (§7). No new setting. Expected win: about 134 GB at once (about 29% of the
volume), about 14 GB more as archived sessions expire, and the 49 GB a day of new leftovers removed at run end.

## 1. Measured

Read-only, 2026-12-01 and 2026-12-02, on the fleet box and the server box. Sizes are `du -x` in MiB, shown in GB.

### 1.1 `~/.cc-tmp`

| State of the root | Roots | Size |
|---|---|---|
| Row gone, witness present, changed within 2 days | 53 | 118.7 GB |
| Row gone, witness present, 2 to 7 days old | 3 | 1.0 GB |
| Row gone, witness present, older than 7 days | 20 | 14.7 GB |
| Row gone, no witness (loose) | 3 | < 0.1 GB |
| Row stands (a live child), witness present | 32 | 4.6 GB |
| Row stands, no witness | 1 | < 0.1 GB |
| **Total** | **113** | **139.0 GB** |

The operator's count the day before read 123 folders and 90 GB, so the directory grew about 49 GB in a day (if both counts measured the same way).
The ten largest rowless roots, 5 to 18 GB each, are reviewer children of one project (`project-a`) whose test
suite leaves about 1,500 temp folders per run, each holding a git fixture.

For **every one of the 76 rowless, witnessed roots**, the newest reclaim row in `lifecycle_events` reads
`temp root … kept`:

| Why the reclaim tail kept it | Roots | Example detail (paths shortened) |
|---|---|---|
| `refused`: a `.git` file names a git directory that no longer exists | 56 | `…/lift-in-check-oxB5L6/vendor/pkg/.git names …/vendor/pkg/elsewhere as its git directory, which no longer exists` |
| `refused`: a `.git` entry is a symbolic link | 13 | `…/repo-X35CcI/vendor/dangling-link/.git is a symbolic link` |
| `unmeasured`: part of the root cannot be read | 5 | `find: …/scratchpad/reg2/delegation/spool/.prune.M.510874: Permission denied` |
| `unmeasured`: more than 1,024 `.git` files | 1 | `holds more than 1024 entries named .git that are not directories` |
| `unmeasured`: other | 1 | |

Sampled roots show the fixtures' shape. Every refused `.git` file was spelled relative and with no `..` (for
example `gitdir: elsewhere`), so it names a place under its own folder. Every `.git` link either dangles or
resolves inside the same root: in three sampled roots, 100 links resolved inside and 50 dangled, and none
resolved outside.

Over 30 days the reclaim tail kept a temp root 116 times: 60 for a missing git directory, 15 for another
refusal, 37 unmeasured and 4 in use.

### 1.2 The collector's record

Over 60 days `ws-collect` collected 175 witnessed roots; the last was on 2026-11-27. It collected 848 loose
entries. Since 2026-11-24 most of its acts fail: 1,617 `failed` rows in 30 days, every one `quarantine-kept` on the
same seven quarantine slots. Each slot holds files that root owns (`__pycache__` and `.terraform` written by a
container into a bind-mounted temp folder), so `rm` as the fleet user cannot empty it. Together the slots hold
about 0.8 GB. One slot has been retried 374 times.

### 1.3 `/tmp/claude-<uid>`

24 GB in total. 9 GB is live sessions' scratch, which the live arm budgets (§2.1 of the disk-retention spec). 2.1 GB
is the live arm's own quarantine, which empties itself after 24 hours. 14.1 GB is the scratch of one top-level
session archived on 2026-11-30. The dead pass keeps it as `recent`: the newest mtime under it is from 2026-12-02,
when an entry was removed from its `scratchpad/`, and a removal updates the directory's mtime.

### 1.4 The census warning

`ccrc-server: tmp-sweep census: the census could not be read (unreadable)` appeared 25 times in 7 days. The
server restarted 24 times in those 7 days, and every warning came 2 to 3 seconds after a start.

## 2. Why nothing removed them (questions 1 to 4)

### 2.1 What is supposed to remove each kind of folder

| Folder | What removes it | Gate | Why it did not fire here |
|---|---|---|---|
| (a) A child's `~/.cc-tmp/<id>` at run end | The reclaim tail, step (6): `ccd/ccd#_ws_reclaim_tail` → `_ws_tmproot_remove` → `_ws_leaf_remove` | The root's users are asked again at that instant (`_ws_path_users`), then `_ws_leaf_checkouts` must pass | `_ws_leaf_checkout_one` refused a fixture `.git` (§1.1). The tail keeps the root (`tmpRootKept`), keeps the witness, and still purges the row at step (8) |
| (a) The same root after `ws-expire` | The same tail, through `_ws_expire_locked` | Same | Same |
| (a) The same root after `ws-rm`, `ws-reap`, `ws-gc --prune` or `forget` | Nothing at the act: `ccd/ccd#_reg_retire` purges `$REG/<id>.*` only, and the witness outlives the row by design (`_reg_purge`) | n/a | These are human verbs; their roots wait for the collector |
| (a) Any rowless, witnessed root, later | `ws-collect`, composed by the server's collect lane (`server/src/collectLane.ts#collectPopulation`, `server/src/coord/collectTempRoot.ts`) | Live switch (on); row absent (`ccd/ccd#_ws_collect_prelock`); witness identity; 24 h ctime floor (`_ws_collect_floor_s`); nobody using it; **`_ws_leaf_checkouts` passes**; no row inside; not paused; two matching observations 60 s apart; open-run hold | `_ws_collect_eval` runs the same `_ws_leaf_checkouts`, so the same fixture answers `containment-unproven`, which `COLLECT_REFUSAL_CLASS` makes terminal, or `unmeasured`. The lane never acts on these roots. Its one act per pass went to the stuck slots of §1.2 |
| (a) A rowless root with no witness | The loose arm (`ccd/lib/disk-retention.sh#_ws_loose_eval`, marker `collect-loose-live`) | 48 h floor (24 h under pressure) and the same checkout rule | Only 3 such roots, all younger than 2 days |
| (a) A top-level session's root | None needed: only `.child` rows get `~/.cc-tmp/<id>` (`ccd/ccd#_child_tmpdir`); every other session's TMPDIR is the box's | n/a | n/a |
| (b) `/tmp/claude-<uid>/<cwd-dir>/<uuid>` of a session that ended | The dead pass of `ccd/ccd-tmp-sweep` (hourly) | Not live (`_ts_collect_live`); no holder (`_ts_holder`); nothing under it with an mtime newer than 7 days (2 days at 92% full) (`_ts_age`) | It works, slowly: the archived session of §1.3 has had a write within 7 days. The reclaim and expiry tails only measure this residue (`ccd/ccd#_ws_reclaim_residue`: "it MEASURES, it never deletes") |
| (b) The same scratch inside a child's root | The root's removal, (a) | (a) | (a) |
| (c) A linked worktree inside a temp root, row gone | The collector removes it with the leaf when its outside admin directory's `gitdir` names it back (`_ws_leaf_checkout_one`, the accepted pair) | (a) | (a). The admin directory stays behind, prunable |
| (c) The same, row still standing (a long-lived child coordinator's finished review trees) | Nothing. The orphan-tree lane classes a tree under `~/.cc-tmp` as `other` (`ccd/lib/disk-retention.sh#_ws_orphan_class`), and the server audits only `ORPHAN_AUDITED_CLASSES` (`server/src/orphanTreeLane.ts`) | n/a | The operator measured one such child holding 26 registered worktrees, 8.4 GB |
| (d) A dispatched child's root | (a) | (a) | (a) |
| (d) A delegated child | Delegated work has no root of its own; it writes under its parent's TMPDIR | n/a | n/a |

So the answer to "does the path exist" is yes for every case except (c) with a standing row. The answer to "why
did it not fire" is, for 76 of 76 rowless roots, the one checkout rule.

### 2.2 The census warning (question 2)

`server/src/tmpSweepLane.ts#runTmpSweepCensusLane` reads `~/.ccrc/tmp-sweep.json` through
`server/src/update/inventory.ts#readNodeFile` on the fleet link, within a 10 s deadline. `unreadable` is a failed
or timed-out read: the link disconnected, the agent refused or timed out, or the file is not a regular file. It is
never the file's shape: an over-cap file says `too-large` (cap 8 MiB, the file is 0.5 MB), and a bad shape says
`malformed`. The lane warns once per key per process (`warnOnce`), and every warning followed a server start by 2
to 3 seconds, before the agent link was up. Later passes read the census: the server mailed 34 and 41 `tmp-sweep:`
receipts on 2026-12-02 and 2026-12-01.

What a failed pass disables: that pass's disk-card holders (`holders: []`), its receipt mails and its budget
notices. It gates no removal: no lane reads the census to decide one. The warning is boot noise. §4.6 makes it
say so.

### 2.3 Why rowless roots exist, and name reuse (question 3)

A root loses its row and stays when:
- the reclaim or expiry tail keeps it (`tmpRootKept`: refused, unmeasured or in use) and still purges the row.
  This is the source of all 76 roots measured;
- a human verb (`ws-rm`, `ws-reap`, `ws-gc --prune`, `forget`) purges the row and never touches the root.

How name reuse interacts today:
- `ccd/ccd#_ws_slug_free` does not look at `tmproots/` or `~/.cc-tmp`, so a name whose old root still stands can
  be minted again. The parallel generated-names change closes this for generated names only.
- `_child_tmpdir` then runs `mkdir -p` on the old leaf and **adopts it, contents included**.
  `_ws_tmproot_witness_write` rewrites the witness with the new run. Measured: one reviewer name served one run
  on 2026-11-30 and another on 2026-12-01. Both reclaims kept the root for the same fixture, and the root (14.8 GB,
  1,517 entries) holds both runs' folders.
- The witness records `dev`, `ino`, `btime`, `uid` and `run`; nothing records the incarnation. The collector's
  pre-filter (`server/src/collectLane.ts#collectRowStands`) and ccd's `_ws_collect_registered` decide by the
  bare name. So an earlier incarnation's root is untouchable while a later session of the same name runs, then
  goes with it. That is safe, but it means the old contents live on.

The operator's note that one reviewer "had NO registry row while running" does not match the record: its
`create`, `claim` and `spawn` rows exist, and the reclaim purged its row at 13:09 on 2026-12-01 and kept its root.

### 2.4 Candidates and moves (question 4)

The `candidates` and `moved` counts in `tmp-sweep.json` belong to the **live arm** of `ccd-tmp-sweep`, not to the
collector. A live-arm candidate is one top-level entry of a **live** session's `scratchpad/` or `tasks/`. It is
moved only when it is untouched for 14 days (3 days under pressure) and no process holds it (`AGE_UNTOUCHED`,
`ccd path-users`). Of 8,700 entries most are hours old, so 55 moved, as designed. The live arm never handles a
dead session's folders, and it never sees the top level of a temp root. Dead sessions belong to the dead pass and
the collector.

## 3. Principles this design keeps

- **One owner per folder class, extended, never paralleled.** The reclaim tail owns a child's root at run end. The
  collector owns a root whose row is gone. The dead pass owns `/tmp/claude-<uid>` units. The live arm owns a live
  session's scratch. The orphan-tree lane owns registered worktrees. Each fix below changes one of them.
- **One removal helper.** `ccd/ccd#_ws_leaf_remove` and its checkout question serve the tail and the collector
  both. The new rule is written there once.
- **Decide in L1, act in L4.** Server-side choices are new rows and cases in the existing deciders
  (`coord/collectTempRoot.ts`, `collectLane.ts`). ccd keeps the box-side facts and the destructive verbs.
- **The server composes the verb, with a token re-proved on the box.** No new verb. `ws-collect`, `ws-reclaim` and
  `ws-orphan` keep their tokens and their SAFETY entries.
- **Safety first.** A root a live process uses is never removed (`_ws_path_users`, asked again at the act). A root
  a later session of the same name owns is never removed (§5). A scratch repository with work on no remote is
  rescued into the attic before removal, behind the already-armed `nested-rescue-live` (§4.1, class F).

## 4. The design

### 4.1 The checkout rule refuses only what it must

`ccd/ccd#_ws_leaf_checkout_one` answers, for each `.git` entry in a leaf: the leaf's own (0), refused (1) or
unmeasured (2). Its purpose, stated in its header, is never to remove "a checkout git records elsewhere". Today
it refuses entries that cannot be such a checkout. The classes, after this change:

| Class | `.git` entry | Today | After |
|---|---|---|---|
| A | a directory (a full clone) | own | own (unchanged) |
| B | a file naming a git directory inside the leaf that exists | own | own (unchanged) |
| C | a file whose absolute spelling names an absent place inside the leaf | own | own (unchanged) |
| D | a file whose **relative spelling has no `..`** and names an **absent** place | refused | **own** (new) |
| E | a **symbolic link** that dangles, or whose physical target lies inside the leaf | refused | **own** (new) |
| F | a file or link naming an existing git directory outside the leaf with no back-link | refused | **rescued, then own**, behind `nested-rescue-live`; refused without the marker (new) |
| G | an outside admin directory whose `gitdir` names this `.git` back | own, recorded as accepted | unchanged |
| H | more than the cap of `.git` files | unmeasured at 1,024 | a time bound alone (`REAP_SCAN_SECONDS`), cap raised to 16,384 (new) |

**Why D is safe.** Git writes a linked worktree's `.git` file pointing at `<main>/.git/worktrees/<name>`.
Relative (`worktree.useRelativePaths`), that spelling always climbs out of the worktree with `..`. A relative
spelling with no `..` names a place beneath the `.git` file's own folder. If that place is absent, no repository
holds an admin directory for the tree, so nothing records it anywhere and removing it loses nothing git tracks.
Today's comment for refusing an absent relative spelling ("may be another session's tree moved in") applies
only to spellings that climb out. Those, with any `..`, stay refused. The absence must be proven
(`_ws_reclaim_absent` answers 0, with the parent present and on a measured mount). An unprovable absence stays
unmeasured.

**Why E is safe.** `rm -rf` and `_ws_leaf_remove` never follow a link. A dangling `.git` link names nothing. A
link whose target is inside the leaf leaves with the leaf, and class A or B then answers for the target. The only
link that can stand for outside work is one whose target is outside the leaf, and that is class F.

**Class F (rescue, then proceed).** This extends the operator's G3 ruling (disk-retention §2.7.1) from the
reclaim ladder's rung 9 to the temp leaf. `ccd/lib/disk-retention.sh#cmd_scratch_rescue` already exists for this
purpose ("keep a session's scratch repository in its project's attic") but has no caller, and it needs a
standing row. It gains a rowless form that reads the project from the witness run's tombstone
(`$REG/.reaped/<id>.json`, `project`). Its caller is the verb itself, inside the lock, before the move, as the
G3 rescue is. A failed rescue is `nested-rescue-failed`, retryable, and nothing is removed. Fleet measurement:
no sampled leaf has a class F entry today, so the class is there for safety, not for space.

**Unreadable folders (from `unmeasured`).** A session can create a folder with mode 000 (a test of a permission
error). Under this uid, inside a rowless and quiet root, the collector's audit records each such folder that the
fleet uid owns by `dev:ino` and binds it into the token. It does not change modes during the audit. The verb,
**after** the move into the quarantine slot (so no live writer can reach it), restores `u+rwx` on exactly those
inodes, walks them for `.git` entries under this same rule, and then removes. A folder owned by another uid stays
unmeasured, as today.

**Where it applies.** Both callers of `_ws_leaf_checkouts`: the reclaim tail, so a child's root goes at run end,
and the collector, so the backlog goes. The loose arm uses the same rung and gains the same classes.

#### 4.1.1 Scratch repositories are rescued before any removal (rev 1)

Today a leaf's own clones (class A) and the repositories classes B to E leave in it are deleted with the leaf,
whatever work they hold. Before §4.1 releases 134 GB of roots, each holding tens of such repositories, the one
removal helper rescues them. `ccd/ccd#_ws_leaf_remove`, after its identity checks and its checkout question,
and before anything is touched, does this for every repository root in the leaf, which means each `.git`
directory and each `.git` file classes B to E pass:
- **Clean and pushed:** a repository whose every commit is on one of its own remotes, with no uncommitted
  change, is skipped (`_ws_reclaim_foreign_clean`, the G3 rule).
- **Otherwise:** it is rescued through `_ws_nested_rescue`, the G3 rescue that `cmd_scratch_rescue` also
  calls. The refs go to `refs/ccrc/attic/<id>/tmproot/<run>/<pathhex>/` in the project's main repository.
  `<pathhex>` is the repository's path relative to the leaf, so two fixture repositories with one base name
  never collide. `<run>` is the witness's run, so two incarnations of one id never collide.
- **A failed or too-large rescue** keeps the leaf: `refused` (`nested-rescue-failed` or
  `nested-rescue-too-large`, the G3 words), with the repository named. Nothing is removed.
- **The bound** is the G3 bound (`WS_NESTED_RESCUE_MAX_MB`) per repository, plus `WS_LEAF_RESCUE_MAX`
  repositories (64) per leaf under the scan's time bound. More is `unmeasured` and keeps the leaf, so a leaf of
  35,000 fixture clones stays.

The project comes from the caller. The reclaim and expiry tails know it. The collector reads it from the
tombstone (`$REG/.reaped/<id>.json`): its `childOf` must equal the witness's `run`, or the rescue is
`unmeasured` and the leaf stays. A caller that cannot name a project gets today's behaviour, and so does every
removal while `nested-rescue-live` is absent. The marker is armed on the fleet. Class F (an outside-pointing
`.git`) stays refused (D-9254). `cmd_scratch_rescue` keeps its own direct-entry form for the live arm's budget.

### 4.2 The collector's floor under pressure

`ccd/ccd#_ws_collect_floor_s` is 24 hours of ctime quiet for a witnessed root. Under the box's own pressure
(`ccd/lib/disk-retention.sh#_disk_pressure`, critical at 92%), it becomes 6 hours, the way the loose arm's floor
already halves (48 h to 24 h). The holder probe, the token and the two observations are unchanged. No other
tiering: at run end the tail removes the root without any floor, so the floor only governs the backlog and the
human-verb leftovers.

### 4.3 Worktrees inside a live child's root

`_ws_orphan_class` gains a class `tmproot`: a linked worktree whose physical path lies under a **live** row's temp
root. Its row is the root's owner, not the tree's: no row names that tree as its workdir. The server adds
`tmproot` to `ORPHAN_AUDITED_CLASSES`. The orphan ladder is unchanged: clean, HEAD on a remote (or the rescue arm,
`orphan-tree-rescue-live`, armed), idle 7 days, no holder, a token, never `--force`. A tree under a **rowless**
root stays the collector's, through class G of §4.1. Arming: the existing `orphan-tree-live`.

### 4.4 A retired session's Claude Code scratch

The dead pass of `ccd/ccd-tmp-sweep` gains one age rule. A `<cwd-dir>/<uuid>` unit whose uuid is **retired**
qualifies after 6 hours of ctime quiet instead of 7 days of mtime. Retired means:
- a tombstone (`$REG/.reaped/<id>.json`, written by the reap, reclaim and expire tails) names that uuid;
- and no current row carries it, archived rows included.

`_ts_collect_live`, `_ts_holder` and the re-check before `rm` are unchanged. An archived session keeps today's
rule, because `ws-restore` resumes the same uuid. Once `ws-expire` retires it (7 days after the archive, already
live through `expire-lane-live`), its scratch goes 6 hours later. Uuids are never reused, so this needs no
incarnation. `_ws_reclaim_residue` keeps measuring and never deletes; the dead pass stays the one deleter of this
class.

### 4.5 Slots only root can empty

`quarantine-kept` stays terminal (`COLLECT_REFUSAL_CLASS`). The lane retries such a slot at most once a day, or at
once when the slot's listing changes, instead of taking its act slot about once an hour. The verb's failure
detail gains the count and owner uid of what it could not remove. The attention list shows the slot once, with
its size and the owner. The fix needs root, and this spec does not give ccrc root (§10). The operator ruled the
0.8 GB not worth a manual step, so those slots stay kept and are shown once. The source is closed as well: the
worker, coordinator and reviewer skills each gain one sentence, saying a container that mounts a temp folder runs
as the session's uid (`--user`). Each sentence is pinned verbatim, so its skill test changes in the same PR
(D-9257).

### 4.6 The census warning says what it is

`runTmpSweepCensusLane` does not warn about a read that fails before the fleet link has connected once since the
process started. It warns after that, once an hour per reason, with a count, instead of once per process. Without
this, a failure after the first one stays silent until the next restart. This is an L4 logging change; nothing
decides differently.

## 5. Identity: a temp root per incarnation

### 5.1 The layout

A child created after this change gets the root `~/.cc-tmp/<id>+<inc>`:
- `<inc>` is 4 base36 characters from the box's random source. `cmd_ws_add` mints it when it writes the `.child`
  marker (the create act), with `mkdir -m 0700` and no `-p`. An existing name means a fresh `<inc>`.
- `+` is outside the id grammar (`ccd/ccd#_reg_id_ok`: `[A-Za-z0-9._-]`), so `<id>+<inc>` never collides with
  another id's root, and the last `+` splits it without doubt.
- The row records it in one new field, `$REG/<id>.tmpinc`. `cmd_ws_add` is its one writer; it is set once and
  never rewritten while the row stands. `_reg_purge` removes it with the row.
- `_child_tmpdir` composes TMPDIR from `.tmpinc`. It never adopts a leaf it did not create: a missing `.tmpinc`
  on a new row is a refusal (`tmproot-unminted`) that spawns with the box's TMPDIR and warns, exactly as a
  symbolic-link leaf does today.
- The witness becomes `$REG/tmproots/<id>+<inc>`, format `v=2`, which adds `inc=`. `_ws_tmproot_witness_write` is
  still its one writer.

### 5.2 Whose root is it

A root `<id>+<inc>` belongs to a row **only if** that row stands **and** its `.tmpinc` reads `<inc>`. ccd's
`_ws_collect_registered` and `_ws_collect_prelock` answer by that rule: `registered` when the row and its `.tmpinc`
match, `superseded` when a row of that id stands with another `.tmpinc`. An unreadable `.tmpinc` is
`unmeasured`, never superseded. `superseded` is collectable under every other rung, including the in-use probe,
the token and two observations. The probe matters here: a process of the old session that still runs inside the
old root holds it.

The server's pre-filter (`collectRowStands`) cannot read a file's contents from a listing, and it must not
guess. The box-side census `ws-audit --collect-census` (ccd, the registry's reader) classes each root `current`,
`superseded`, `witnessed`, `registered` or `loose`. The lane reads the class; `collectRowStands` keeps its rule
for legacy names. A decision about whose root it is stays on the box, at the act, under the lock.

### 5.3 What this buys

- Two sessions that share a coordinator-chosen name never share a root, and neither inherits the other's files.
- The collector can take an earlier incarnation's root while a later one runs, without waiting for that one to end.
- Cleanup never has to compare names. Identity is the pair (row, `.tmpinc`), checked against the leaf's own
  `dev:ino:btime` through the witness, as today.

### 5.4 Why not the Claude Code uuid

The root exists before the first uuid and must outlive every one of them. A session's uuid changes when its
conversation is cleared, and a swap carries one uuid across accounts. The row's lifetime is the right identity, and
the create act is the one moment that sees all of it.

### 5.5 Migration

- **Rows created before the change** have no `.tmpinc`. `_child_tmpdir` keeps their legacy root `~/.cc-tmp/<id>`
  for the rest of the row's life. The witness stays `v=1`. No live session's TMPDIR moves.
- **Legacy rowless roots** are today's witnessed or loose candidates. §4.1 releases them, and they go through the
  collector as they are; nothing renames them.
- **A legacy root and a new row of the same name.** The legacy `~/.cc-tmp/<id>` is not the new row's (that row
  reads `.tmpinc`), so it classes `superseded` and is collectable.
- **Readers** accept both forms: the collector's grammar (`_ws_tmproot_id_ok`, `parseCollectRecordName`), the
  live arm's child roots (`_ts_add_root`), and the test-run arm.
- **The generated-names change** treats a leftover `~/.cc-tmp/<id>` as making the name taken. It must also
  treat `~/.cc-tmp/<id>+*` that way, for as long as such a root stands (D-9256: one shared reader of
  "an id's temp leftovers", owned by ccd, read by both).

### 5.6 Path length

TMPDIR grows by 5 bytes. A Unix socket path is limited to 108 bytes. The longest id on the fleet is 43
characters, so `~/.cc-tmp/<id>+<inc>/ccrc-testrun-XXXXXX/live.sock` stays under the limit with a short home. The
suite's run parent already refuses a TMPDIR that would overrun and falls back (disk-retention §2.7.2).
`_child_tmpdir` adds a check: when the composed root plus a 40-byte allowance would pass 108 bytes, it uses the
box's TMPDIR and warns. This is a measured limit, not a new behaviour.

## 6. What gets cleaned, and when

| Moment | Folder | Owner | Floor |
|---|---|---|---|
| A child's run closes (reclaim) | its `~/.cc-tmp/<id>+<inc>`, scratch inside | reclaim tail | none: users asked at the act |
| An archived child expires (7 days after archive) | same | expiry tail | none |
| A child's row goes by a human verb | same | collector | 24 h quiet; 6 h at 92% |
| A later session reuses the name | the earlier incarnation's root | collector (`superseded`) | 24 h; 6 h at 92% |
| A row is retired (reap, reclaim, expire) | its `/tmp/claude-<uid>/<dir>/<uuid>` | dead pass | 6 h quiet |
| Any other dead session | its `/tmp/claude-<uid>` unit | dead pass | 7 days; 2 days at 92% (unchanged) |
| A live session | scratch entries | live arm | 14 days; 3 at 92% (unchanged) |
| A live child coordinator | finished worktrees in its root | orphan-tree lane | 7 days idle (unchanged ladder) |
| Archived top-level session | its scratch | kept until expiry | restore resumes it |

## 7. Arming: live, with an automatic stop

The operator ruled (2026-12-02, D-9259): **live, with an automatic stop, and no shadow-only phase.** The tail,
the collector, the loose arm, the dead pass and the orphan lane are all live on the fleet. This spec widens what
they accept, and the widening stops itself on a sign of error. It has two halves.

**The box half (ccd, with the widening).** Classes D and E assume that no repository records the tree. Before
`_ws_leaf_remove` removes a leaf that some entry passes only by class D or E, it tests that assumption against
the records that exist: every `$PROJECTS_ROOT/*/.git/worktrees/*/gitdir`, read as a file, the way the class G
back-link is read. If any of them names such an entry's `.git`, the assumption is false. ccd then:
- writes the latch `$REG/leaf-newclass-stop`, holding the time and the entry; `_ws_leaf_remove` is its one writer;
- refuses this leaf;
- from then on answers classes D and E as today (refused) while the latch stands.

The reclaim tail, the collector and the loose arm all share the helper, so they all fall back together.

**The server half (a later PR).** The collect lane reads the latch from its registry listing. It raises one
attention row and one push. It adds two causes of its own, kept on its existing `collect_lane_settings` row
(`newClassStop`, written by the L4 executor from an L1 decider `collectNewClassStop` in
`coord/collectTempRoot.ts`):
- a verb's re-prove moves a leaf back for identity or in-use reasons twice in 24 hours;
- a verb answers a word the lane does not know.

On either cause it stops composing acts for a root whose audit says a new class released it (the audit
document names the class). Setting the existing collector switch to Live in Settings clears the server's latch.
The same confirmed Live clears the box latch too (the operator's ruling of 2026-12-10: the operator never needs a
terminal). The door reads the latch's bytes and has ccd remove that one file, only while its bytes still hash to
what the door read (`ws-collect --expect <digest> --newclass-stop`). Until that lands, the box latch is cleared by
hand. It should never fire, because a fire means git wrote what §4.1 argues it never writes.

No new marker arms anything. `nested-rescue-live` arms §4.1.1, `orphan-tree-live` arms §4.3, and the dead pass's
rule (§4.4) rides `tmp-sweep-live-arm`. The latch is a stop with a writer, not an arming marker.

## 8. What the operator sees

- **The disk card.** Today it shows holders. It gains a temp-roots line, read from the collector's census:
  total bytes under `~/.cc-tmp`, and how much is waiting for its floor, kept (with each reason) or held by a live
  process. Example: "Temp roots: 4.6 GB in use, 1.2 GB due within 6 h, 0.8 GB needs root".
- **The collector card** lists each kept root once, with its size and reason, and each root-owned slot with the
  owner uid.
- **The reclaim row** (`lifecycle_events`, `meas.tmpRootKept`) should now read `kept` only for a live holder or a
  genuine outside checkout, so a kept root becomes rare. Each kept root adds its bytes to the row.
- **The stop** raises one attention row and one push: "Temp-root cleanup fell back to the strict rule: <cause>.
  Tap Live in Settings to resume once you have looked."

## 9. Expected win

- **At once:** the 76 rowless roots, 134.4 GB. By the measured reasons, §4.1 releases 69 roots outright (D and
  E). The unreadable-folder arm and the time bound release most of the 7 unmeasured roots. The collector takes
  one root a minute, so the backlog is gone within 2 to 3 hours of the first pass. The roots younger than 24
  hours wait out the floor, or 6 hours at 92%. That is about 29% of the 467 GB volume; the volume read 88% on
  2026-12-02 and would fall to about 60%.
- **Flow:** the 49 GB a day of new roots go at run end with their reclaim, so `~/.cc-tmp` should hold roughly the
  live children's 5 GB.
- **`/tmp/claude-<uid>`:** about 14 GB after the archived session expires, and future retired scratch 6 hours
  after retirement, not after 7 quiet days.
- **Not won:** 0.8 GB of root-owned files (§4.5), and live sessions' scratch, which the live arm already budgets.

## 10. Risks

- **A fixture class mistaken for content.** Classes D and E are argued from what git writes (§4.1). The
  automatic stop (§7) catches the one way a mistake would show: a registered worktree under a removed leaf. A
  `..`-spelled or outside-pointing `.git` stays refused or rescued.
- **An absence that is really an unmounted volume.** An absent target must be proven absent, with its parent
  present on a measured mount. Otherwise the answer stays unmeasured.
- **Restoring modes inside the quarantine.** This touches only inodes this uid owns that the token bound, and
  only after the move, under the lock.
- **The incarnation field.** It is a new fact, so it gets one writer (`cmd_ws_add`). A row without one is legacy,
  never guessed. A `.tmpinc` that disagrees with the witness is `witness-mismatch`, which is terminal, as today.
- **Path length.** §5.6.
- **Load.** Removing 134 GB, about 2 million files, runs at idle I/O priority through the verb, one root a minute.
- **Root-owned files.** This spec does not remove them. A root helper was considered and rejected (§13).

## 11. Ownership and rings

| Piece | Ring / context | Change |
|---|---|---|
| `ccd/ccd#_ws_leaf_checkout_one`, `_ws_leaf_checkouts` | ccd (anti-corruption), workspace lifecycle | classes D, E, F, H |
| `ccd/ccd#_ws_leaf_remove` | ccd | the rescue before removal (§4.1.1), the box half of the stop and its latch (§7) |
| `ccd/ccd#cmd_ws_collect`, `_ws_collect_eval`, `_ws_collect_floor_s` | ccd | the unreadable-folder arm, the pressure floor, `superseded` |
| `ccd/ccd#cmd_ws_add`, `_child_tmpdir`, `_ws_tmproot_witness_write`, `_reg_purge` | ccd | `.tmpinc`, `<id>+<inc>`, witness `v=2` |
| `ccd/lib/disk-retention.sh#cmd_scratch_rescue`, `_ws_orphan_class`, `_ws_loose_eval` | ccd | rowless rescue, `tmproot` class, shared rung |
| `ccd/ccd-tmp-sweep` dead pass | ccd (box timer) | the retired-uuid age |
| `server/src/collectLane.ts` (`collectPopulation`, census classes) | L1, workspace lifecycle | reads `superseded` and `current` |
| `server/src/coord/collectTempRoot.ts` (`collectNewClassStop`) | L1 | the stop decider |
| `server/src/watch.ts` collect executor, `collect_lane_settings` column | L4 / L3 | acts on the latch; migration adds a column |
| `server/src/orphanTreeLane.ts#ORPHAN_AUDITED_CLASSES` | L1 | `tmproot` |
| `server/src/tmpSweepLane.ts#runTmpSweepCensusLane` | L4 | warning cadence |
| `shared/lifecycle.ts` rows `child-tmp-roots`, `claude-tmp-session-dirs` | L0 | updated root grammar and exits |

No new lane, poller, verb, marker or setting. The `.tmpinc` field and the witness's `inc=` are new facts, each
with one writer.

## 12. Tests

Red first, each guard with a test that goes red when the guard is deleted (mutation-table discipline). All in
fixture HOMEs through `makeCcdHarness`.

- **Characterization.** Pin today's answers of `_ws_leaf_checkout_one` for every class A to H before any change.
  Commit those pins, then flip each class in its own commit.
- **Class D.** `gitdir: elsewhere` absent → own. `gitdir: ../x` absent → refused. `gitdir: elsewhere` present
  outside the leaf through a link → refused.
- **Class E.** A dangling link → own. A link inside the leaf → own. A link outside → F. The `rm` never follows it,
  proven by a sentinel outside.
- **Unreadable arm.** A mode-000 folder owned by the uid is removed after the move. One owned by another uid (a
  bind or a fixture where possible) stays unmeasured.
- **Incarnation.** Two rows of one name in sequence get two roots. The first, rowless, is `superseded` and
  collectable while the second runs. A process inside the first holds it. A legacy root with a new row is
  `superseded`. A missing `.tmpinc` refuses to adopt.
- **Rescue.** A leaf's clone with an unpushed commit lands under the attic before the leaf goes. A failed rescue
  keeps the leaf. Without `nested-rescue-live`, or without a project, behaviour is today's.
- **Stop.** A project admin directory that back-links a class D or E entry writes the latch and refuses the
  leaf. While the latch stands, D and E answer as today. The server's two causes latch its column. Live clears it.
- **Dead pass.** A tombstoned uuid goes after 6 hours. An archived row's uuid does not.
- **Orphan `tmproot`.** A clean, pushed tree under a live root goes after 7 days idle. A dirty one does not.
- **Census.** No warning before the first link. A warning an hour later, with a count.

## 13. Rejected

- **A separate temp cleaner keyed on the registry.** That would be a second writer beside the collector and the
  tail, the parallel mechanism the architecture forbids.
- **Deleting by session name.** Names are reused (§2.3).
- **Refusing a reused coordinator-chosen name** while its old root stands. That moves the cost to dispatch, and
  §5 makes reuse harmless.
- **A one-pass shadow list before acting.** The operator ruled live with an automatic stop, and no shadow-only
  phase (D-9259).
- **Removing everything but the refused subtree** ("prune around"). The verb moves the leaf whole into its
  quarantine, so this would need a second removal shape. Classes D and E remove the cause instead.
- **A root helper for root-owned files.** It would give ccrc root, a new trust boundary, for 0.8 GB.
- **Temp roots for top-level sessions.** Their scratch is `/tmp/claude-<uid>`, which §4.4 already ties to the
  row's retirement. Fleet-wide containment stays "a different spec" (2026-09-22 §5.2); the operator ruled
  not now (§14).
- **Running `git worktree prune` after a collection.** It prunes every missing worktree of the repository,
  including those on an unmounted volume. The admin directories left are a few KB each.

## 14. The operator's rulings (2026-12-02)

1. **Live, with the automatic stop, and no shadow-only phase** (D-9259). §7.
2. **`<id>+<inc>`, with 4 characters:** agreed. §5.1.
3. **Root-owned leftovers:** not worth a manual step. They stay kept and are shown once. The skill sentence on
   containers ships, in the worker, coordinator and reviewer skills (§4.5, D-9257).
4. **The waits as designed:**
   - 24 hours, or 6 at 92%, for a rowless or superseded root;
   - 6 hours after retirement for Claude Code scratch;
   - 7 days idle for finished worktrees in a live child's root.
5. **Top-level sessions' own temp folders: not now.** Their Claude scratch (about 22 GB under `/tmp/claude-<uid>`
   and about 3 GB in `/tmp`) is the dead pass's once they end.

## 15. Rollout

The plan, `docs/superpowers/plans/2026-12-02-temp-root-cleanup.md`, splits the build into PRs that are each safe
alone and each within the program growth row (+40 net code lines in `ccd/ccd` plus `ccd/lib`). The biggest win
lands first: the rescue before any removal, then the relaxed `.git` check with its box-side stop. The fleet box
deploys first, then the server box.

## Promise delta

```promise-delta
none - a design spec for review that ships no behaviour, and the build plan carries any Promise change
```

## Deviations

D-9254 to D-9259 are defined in the plan's ledger (`docs/superpowers/plans/2026-12-02-temp-root-cleanup.md`,
"Deviations found"):
- D-9254: `cmd_scratch_rescue` has no caller;
- D-9255: the live arm's child roots disagree with their prose;
- D-9256: one reader of an id's temp leftovers;
- D-9257: the container sentence in the skills;
- D-9258: the absent relative spelling;
- D-9259: the ruling for live with an automatic stop.
