# Temp root cleanup — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Session temp roots that a finished session leaves under `~/.cc-tmp` are removed: at run end by the reclaim
tail, and afterwards by the collector. Scratch repositories holding work are rescued into the project's attic
first. Two sessions that share a name never share a root.

**Spec:** `docs/superpowers/specs/2026-12-02-temp-root-cleanup-design.md` (rev 1, ruled by the operator 2026-12-02,
§14). Deviations D-9254 to D-9259 are defined there.

**Architecture:** Every change extends an existing owner:
- the one removal helper, `ccd/ccd#_ws_leaf_remove`, and its checkout question `_ws_leaf_checkout_one`;
- the collector (`cmd_ws_collect`, `server/src/collectLane.ts`, `server/src/coord/collectTempRoot.ts`);
- the dead pass of `ccd/ccd-tmp-sweep`;
- the orphan-tree lane;
- the census lane.

No new verb, lane, marker or setting. The program growth row (`ccd/ccd` plus `ccd/lib/*.sh`) allows +40 net code
lines per PR. `server/src/collectLane.ts` is capped (`server/test/growth-caps/`), and `server/src/watch.ts` is listed
(+40).

**Order:** the biggest win lands first. PR 1 makes every removal rescue first; PR 2 relaxes the `.git` check behind its
box-side stop. Each PR is safe alone. Each is a stacked draft on the one before it, and they merge in number order.

## Global constraints (every PR)

- **Fixture HOMEs only.** Use `makeCcdHarness` or `makePrHarness`; never run `ccd` against the live HOME; never ssh to
  a box.
- **Red first.** Each guard ships with a test, measured red with the guard removed. The PR body records that
  measurement.
- **Characterization before a behaviour change:** pin today's answer in one commit, then flip it in its own commit.
- **Census and guard suites run before push:**
  - `single-definition/`, `anchors`, `citations`, `ccd-contexts`, `rings`;
  - `growth-check`, the shellcheck ratchet, `topology-clean`, `deviation-refs`;
  - for any new registry field: the registry-field census and ccd-account-auth's R-3 dot-prefixed inventory.
- **Push once per round.** Never arm auto-merge.

## PR 1 — the removal helper rescues scratch repositories first (spec §4.1.1)

**Files:**
- `ccd/lib/disk-retention.sh`: the new `_ws_leaf_rescue` in the `@ccd-lib:nested` region, beside `_ws_nested_rescue`;
- `ccd/ccd`: one call in `_ws_leaf_remove`; the caller sets `_WS_LEAF_RESCUE` in `_ws_reclaim_tail` and in the
  collector's act;
- test `server/test/ccd-leaf-rescue.test.ts`.

**Rule.** `_ws_leaf_remove` asks `_ws_leaf_rescue "$leaf"` after its checkout question passes and before
`_ws_reclaim_normalise`. It runs only when two things hold:
- `_WS_LEAF_RESCUE` is set (`<main> <base>`), as a local of the caller;
- `_ws_nested_rescue_live` holds.

Otherwise it does nothing, and the removal is today's.

For each `.git` directory under the leaf (`find -P -xdev`, never one under another `.git`):
- **Unborn** (no commit at HEAD and no ref): skipped. Its files are ordinary temp files.
- **Clean and pushed** (`_ws_reclaim_foreign_clean` answers 0): skipped.
- **Otherwise:** rescued with `_ws_nested_rescue "$main" "$repo" "$base/$(_ws_hex "$rel")" "$id" "$run" "$rel/"`.

Every git call runs under `_ws_reclaim_contained`. Failures keep the leaf:
- a failed or too-large rescue: rc 1, `_WS_LEAF_WHY` naming the repository;
- an unmeasured clean check: rc 2;
- more than `WS_LEAF_RESCUE_MAX` (64) repositories to rescue: rc 2, unmeasured.

**Callers:**
- `_ws_reclaim_tail` sets `local _WS_LEAF_RESCUE="$main refs/ccrc/attic/$id/tmproot/$childof"` before step (6), and
  only for the temp root.
- The collector's act, before `_ws_leaf_remove "$slot" leaf …`, reads `project` and `childOf` from
  `$REG/.reaped/$id.json`. It sets the variable only when `childOf` equals the record's run (`_WS_QREC_RUN`) and the
  project's main repository is a directory.
- The loose arm and the orphan lane's nested removal set nothing, so they behave as today.

**Tests (fixture HOME):**
1. A leaf whose clone holds an unpushed commit and an uncommitted file, with the marker and a main: after
   `_ws_leaf_remove`, the commit and a WIP resolve under `refs/ccrc/attic/<id>/tmproot/<run>/<hex>/`, and the leaf
   is gone. Red with the call removed.
2. Unborn repository: no ref is written; the leaf is gone.
3. Clean and pushed clone: no ref; the leaf is gone.
4. Without the marker, or without `_WS_LEAF_RESCUE`: no ref; the leaf is gone, as today.
5. A rescue that fails (a shallow clone): rc 1; the leaf and the clone stand.
6. Over the cap (set `WS_LEAF_RESCUE_MAX=1`, two repositories): rc 2; the leaf stands.
7. The tail: a child with such a clone in its temp root is reclaimed. The ref is in the attic, the root is gone, and
   `tmpRootKept` is empty.

**Safe alone:** it adds a rescue before removals that already happen. A rescue that cannot be done keeps the root,
which can only keep more than today, never remove more.

**Growth:** about +25 code lines in the program row.

## PR 2 — a fixture `.git` no longer keeps a whole temp root (spec §4.1 classes D and E, §7 box half)

**Files:** `ccd/ccd` (`_ws_leaf_checkout_one`, and the stop check in `_ws_leaf_remove`); tests
`server/test/ccd-leaf-checkouts.test.ts` (updated) and `server/test/ccd-leaf-newclass.test.ts` (new).

**Commit 1, characterization:** pin today's answers:
- a dangling `.git` link refuses;
- a `.git` link into the leaf refuses;
- an absent relative `gitdir: elsewhere` refuses (this one is already pinned);
- an absent relative `gitdir: ../x` refuses (already pinned).

**Commit 2, class D:** a `.git` file whose relative spelling has no `..` component and names a PROVEN absent place
(`_ws_reclaim_absent` 0) is the leaf's own. Any `..` refuses, as today. Update the pinned test
"a RELATIVE gitdir with no dot segment … refuses" to the new answer, citing D-9258.

**Commit 3, class E:** a `.git` symbolic link answers own when its target is absent (dangling), or when its target
resolves physically inside the leaf. It refuses when the target is outside, as today.

**Commit 4, the stop:**
- `_ws_leaf_checkout_one` records each entry that passed only by D or E in `_WS_CHECKOUTS_NEWCLASS`.
- Before removal, `_ws_leaf_remove` reads every `$PROJECTS_ROOT/*/.git/worktrees/*/gitdir` with
  `_ws_leaf_read_small`. If any names such an entry's `.git`, it writes `$REG/leaf-newclass-stop` (one line: the time
  and the entry; this function is its one writer) and refuses.
- While the latch stands, `_ws_leaf_checkout_one` answers D and E as today.

**Tests:**
- D: own when absent and relative with no `..`; refused with `..`; unmeasured when the absence cannot be proven.
- E: dangling → own; inside → own; outside → refused; the removal never touches a sentinel behind an inside link.
- The stop: a project admin back-link to a D entry writes the latch and refuses; with the latch, D and E refuse;
  without the latch, the control passes. Each test is red with its guard removed.
- End to end through `_ws_tmproot_remove`: a root holding a `gitdir: elsewhere` fixture is removed.

**Safe alone:** D and E remove only roots whose refusals are argued in spec §4.1. The stop falls back to today's rule.

**Growth:** about +20.

**Clearing the latch:** by hand until PR 8's Live door clears it (below).

## PR 3 — unreadable folders and the cap (spec §4.1, unmeasured; class H)

**Changes:**
- The collector's audit binds the uid-owned, unreadable directories by `dev:ino` into the token.
- The verb, after the move into the slot, restores `u+rwx` on exactly those inodes with `find -inum` under the slot,
  and only then asks `_ws_leaf_checkouts`.
- `WS_LEAF_CHECKOUTS_CAP` becomes 16384; the scan's time bound stays.
- The reclaim tail gets the same unlocking, inside its own lock, before step (6)'s checkout question. Its root is
  quiet by then: the scope is killed, and its users were asked.

**Tests:**
- A mode-000 directory owned by the uid: the root is removed.
- A directory owned by another uid (when the suite runs as root, or skipped with the reason): it stays unmeasured.
- A token whose bound inode changed: refused.
- The shipped cap value is pinned (update the D-6860 test).

**As built (smaller than the plan above):** no `dev:ino` list is bound and no `find -inum` is run.
- The audit reads a directory this uid owns and cannot search as opaque (`_WS_WALK_OPAQUE`, in the collector's idle
  walk and its two checkout questions): its own entry and ctime count, nothing under it is walked, and no mode changes.
  The token already binds those ctimes and the entry count, so a chmod or an entry made or removed in one mints another
  token. One it can search but not list stays unmeasured: a write by name under it would stamp no ctime the walk sees.
- `_ws_leaf_remove` unlocks (`u+rx`, pre-order, this uid's directories only) after its identity checks and before its
  checkout question, for every caller. The collector reaches it at step 6, after every token compare, and the tail
  after its kill and users probe. What the opaque read could not see is asked there, with full sight.

**Growth:** about +25 (as built: +5).

## PR 4 — the collector's pressure floor (spec §4.2)

**Change:** `_ws_collect_floor_s` answers 21600 (6 h) when `_disk_pressure "$HOME/.cc-tmp"` holds, else 86400. The
knob stays raise-only.

**Tests:** under a pressure seam, 6 h; without it, 24 h; the token binds the floor it used.

**As built:** the token does not bind the floor, and never did: it binds the witness and the walk. The verb's evaluation,
in its own lock, reads the floor in force at the act, so a token minted under pressure is refused (`changed-recently`)
once the pressure is gone, and nothing moves. That is pinned instead. L0's `ws-collect-witnessed-floor` row becomes
86400/21600, and ccd's two numbers twin it (`disk-twins.test.ts`).

**Growth:** about +3 (as built: +1).

## PR 5 — incarnation roots, readers first (spec §5)

**Change:** every reader accepts `<id>+<inc>`; nothing writes it yet.
- `_ws_tmproot_id_ok`, the witness grammar (`inc=`, `v=2`) and `parseCollectRecordName` (server) accept the new form.
- `ws-audit --collect-census` classes `current` / `superseded` from `$REG/<id>.tmpinc`.
- `_ws_collect_registered` answers `superseded` as collectable; an unreadable `.tmpinc` is `unmeasured`.
- `ccd-tmp-sweep`'s `_ts_add_root` and the test-run arm accept both forms.
- `shared/lifecycle.ts` `child-tmp-roots` documents both forms.
- The registry-field censuses learn `.tmpinc`, with no writer yet, under its own census row.
- The shared reader "an id's temp leftovers" (D-9256), `_ws_tmp_leftovers <id>`: `~/.cc-tmp/<id>` and
  `~/.cc-tmp/<id>+*`, for the generated-names change to call.

**Tests:**
- A `+inc` witness and leaf of a rowless id is collected.
- A `+inc` leaf whose row's `.tmpinc` matches is `registered`.
- One whose row's `.tmpinc` differs is `superseded` and collected, while a process inside it holds it.
- An unreadable `.tmpinc` is unmeasured.

**Safe alone:** nothing mints the new form yet. **Growth:** about +35 (split 5a and 5b if over).

## PR 6 — incarnation roots, the writer (spec §5.1, §5.6)

**Changes:**
- `cmd_ws_add --child` mints `<inc>` (4 base36, `/dev/urandom`). It writes `$REG/<id>.tmpinc` (its one writer) and
  creates the leaf with `mkdir -m 0700`, never `-p`, re-minting on a clash.
- `_child_tmpdir` composes `~/.cc-tmp/<id>+<inc>`. A missing `.tmpinc` on a row created after this PR refuses
  (`tmproot-unminted`), and a legacy row keeps `~/.cc-tmp/<id>`.
- `_ws_tmproot_witness_write` writes `v=2 … inc=`.
- `_reg_purge` drops `.tmpinc` with the row.
- The 108-byte socket check falls back to the box TMPDIR and warns.

**Tests:**
- Two children of one name get two roots, and the first goes while the second runs.
- A legacy row keeps its root.
- A restart keeps the same root (ensure and swap respawns).
- The path-length fallback.
- The field census: one writer.

**Growth:** about +30.

## PR 7 — retired scratch and worktrees in a live child's root (spec §4.3, §4.4)

**Changes:**
- `ccd/ccd-tmp-sweep`'s dead pass: a unit whose uuid a tombstone (`$REG/.reaped/*.json`, `uuid`) names, and that no
  row (archived included) carries, qualifies after 6 h of ctime quiet. `_ts_holder` and the re-check are unchanged.
- `_ws_orphan_class` gains `tmproot`, a linked worktree under a live row's temp root.
  `server/src/orphanTreeLane.ts#ORPHAN_AUDITED_CLASSES` adds it, and the ladder is unchanged.

**Tests:**
- A tombstoned uuid goes after 6 h; an archived row's uuid does not; a held one does not.
- A clean, pushed tree under a live root is audited `tmproot` and goes after 7 days idle; a dirty one does not.

**Growth:** about +15.

## PR 8 — the server half (spec §4.5, §4.6, §7)

**Changes:**
- **The latch:** `collectNewClassStop` in `coord/collectTempRoot.ts` (L1) decides from the registry listing
  (`leaf-newclass-stop`) and from the act history:
  - re-proves moved back twice in 24 h;
  - a verb word the lane does not know.

  The executor in `watch.ts` (L4) writes the `newClassStop` column (migration). It raises one attention row and one
  push, and it skips act jobs whose audit names a new class.
- **Clearing:** the collector switch's Live tap clears the column. The box latch is cleared through the existing
  collect-lane door's projection, which composes the switch's own ccd write. If that needs a verb arm, this PR
  says so and the coordinator rules. It does: the operator's ruling of 2026-12-10 is that the operator never needs a
  terminal, so the same confirmed Live also clears the box latch. No switch write reaches the box, so the arm is a form
  of the collector's own verb, `ws-collect --expect <digest> --newclass-stop`, on its granted prefix, behind its own
  capability (`collect-newclass-stop-v1`) and the direct entry. The digest is the SHA-256 of the latch's bytes as the
  door read them, re-proved by ccd before it removes that one file. The item settles when the next pass measures both
  latches clear.
- **`quarantine-kept`:** its pacing becomes a daily retry, or a retry at once when the slot's listing changes. The
  failure detail names the owner uid and the count.
- **The census warning:** none before the first link since start, then once an hour per reason, with a count.

**Tests:** the decider table, the migration, the pacing, and the warning cadence.

**Growth:** the `collectLane.ts` cap and the `watch.ts` +40 are checked before the PR opens; it is split if over.

## PR 9 — the container sentence in the skills (spec §4.5, D-9257)

**Changes:** one sentence each in `ccd/worker-skill/SKILL.md`, `ccd/coordinator-skill/SKILL.md` and
`ccd/reviewer-skill/SKILL.md`: a container that mounts a temp folder runs as the session's uid (`--user`). Each
skill's verbatim pin (`worker-skill.test.ts`, `coordinator-skill.test.ts`, `reviewer-skill.test.ts`) changes in
the same PR.

## Merge order

PRs 1 to 9 merge in order. PRs 1 and 2 free the backlog, about 134 GB on the first live passes after the fleet box
updates. The fleet box deploys first, then the server box.

## Deviations found

- **D-9254** — `ccd/lib/disk-retention.sh#cmd_scratch_rescue` says it is "called ONLY by `ccd-tmp-sweep`", but nothing calls it. The sweep keeps an unpushed scratch repository as `git-work-unrescued` instead (disk-retention §2.1.1 planned the call). §4.1.1 calls its rescue (`_ws_nested_rescue`) from the removal helper, and class F, an outside-pointing `.git`, stays refused for now.
- **D-9539** — Spec §4.1 binds each unreadable folder by `dev:ino` and restores its mode with `find -inum`. As built, only a folder this uid cannot *search* is opaque: nothing under it is reachable by path, so a writer there must hold a working directory or an open file, which the holder probe catches. A folder it can search but not list stays unmeasured, because a write by name under it changes no ctime the idle walk can see, so a root with recent work there was collectable. Residual: a folder whose owner lacks the search bit but whose group or others can write; negligible in single-uid temp roots.
- **D-9540** — PR 4's audit document reports the floor it read (`floorS`), while the decision re-reads the floor inside the verb's lock. Under a pressure flip between the two the document can name the other floor. Harmless: the decision always takes the floor it read under the lock.
- **D-9255** — Disk-retention §2.1 says the live arm walks each witnessed child root "whose row is live". `ccd/ccd-tmp-sweep#_ts_add_root`'s child loop adds every witnessed root without checking the row. That is harmless, because the arm's candidates need a live uuid, but the prose and the code disagree.
- **D-9545** — `_ws_tmproot_id_ok` is also the id gate of `ws-reclaim`, `ws-expire` and `ws-audit --expire`, which bind a registry row. Widened to accept `<id>+<inc>`, it would have let those verbs take a name no row can have, so each refuses a `+` before it asks.
- **D-9546** — The spec does not say which reap lock an incarnation root's collection takes. It takes its id's, `$REG/.reap-<id>.lock`, never one named for `<id>+<inc>`: the row's reclaim and expiry tails act on the row's own root under that lock, so the two stay serialised and no new lock name is made.
- **D-9547** — `collectAttentionViews` hid every remembered id whose row stands unless a record named it. A superseded root's row always stands, so its items would have been hidden while it was a candidate. The hide now reads the population's candidates.
- **D-9256** — The generated-names change and the spec both read "an id's temp leftovers". One ccd reader owns the answer, and both consumers call it.
- **D-9550** — Two server readers composed `~/.cc-tmp/<id>` from the row id: `server/src/coord/approvalguard.ts#rootsForChild` and `server/src/childReclaimSweep.ts#childReclaimLeafKept`. By the operator's ruling of 2026-12-10 the server learns incarnation roots first, in a change of its own off main: the registry reads `$REG/<id>.tmpinc` (`registry.ts#tmpIncOf`), one composer names the root (`childTmpRootName`), and the kept-leaf item takes the incarnation from the reclaim line's `meas.tmpInc`. It must reach the server box before PR 6 reaches the fleet box.
- **D-9551** — `meas.tmpInc` is declared on the server before ccd emits it (`ccd-lifecycle-contain`'s key count 42 to 43); PR 6 adds the emit. The meas key map's last seven single-key lines are joined into one to keep `shared/api.ts` under its line cap.
- **D-9257** — The worker, coordinator and reviewer skills' container sentence (spec §4.5) is a pinned-clause change. The coordinator's contract ended 12 bytes under the restore budget (`skill-size-ratchet.test.ts`'s `CONTRACT_BUDGET_BYTES`, 16,750), too little for the 206-byte clause, so the operator raised the budget to 16,950 bytes on 2026-12-10 rather than shorten an existing clause.
- **D-9258** — `_ws_leaf_checkout_one` refuses every absent relative spelling, citing a moved-in tree. Only a spelling that climbs out with `..` can be one (spec §4.1, class D).
- **D-9543** — Plan PR 8 ends a kept slot's daily wait "at once when the slot's listing changes". As built the wait ends when ccd journals anything newer for the id, or when its record leaves the population. A change inside the slot (root removing files) is not observable without a ccd change, because the resume token binds the record, not the slot's contents. Deferred: ccd would print the slot leaf's entry count on a `moved` resume, and the lane would compare it.
- **D-9544** — PR 8b left the box latch (`$REG/leaf-newclass-stop`) to be removed by hand. By the operator's ruling of 2026-12-10 a confirmed Live also clears it, through a form of the collector's own verb, `ccd ws-collect --expect <digest> --newclass-stop` (capability word `collect-newclass-stop-v1`): it removes the latch and nothing else, only while it is this uid's regular file whose bytes hash to the digest the server read. Stated window: a latch written between the hash and the removal is removed; the next relaxed-rule leaf is checked again before any removal and writes it again.
- **D-9259** — The operator's ruling of 2026-12-02: the widening ships live, with an automatic stop, and no shadow-only phase (spec §7).
- **D-9541** — PR 7 says the dead pass reads the tombstones (`$REG/.reaped/*.json`, `uuid`) itself. `server/test/single-definition/writers-map.test.ts` holds that no shell outside ccd names that path, so the tombstone's grammar has one reader. The sweep asks ccd instead: `ccd ws-audit --retired-uuids` (`ccd/lib/disk-retention.sh#_ws_retired_uuids`), once a pass, under the live arm's marker. It is a read-only mode of an existing verb, so no new verb or capability word.
- **D-9542** — `server/src/orphanTreeLane.ts#parseOrphanCensus` reads a census row of a class it does not know as an unreadable census. So a fleet box whose ccd prints `tmproot` before its server knows the class pauses the orphan lane, which keeps every tree, until the server updates. That is the safe direction, but the gap is a full stop of the lane. `ccrc rollout --server-first` avoids it for the release that carries PR 7.
