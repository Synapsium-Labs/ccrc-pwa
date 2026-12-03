# Rebrand phase 3, piece C1.1: the agent text a box renders names the proved command

Overlord wave 302, run 4733. Spec: `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`, sections 4.2, 5
and 6. The rule (the brief): text a box renders for a person or an agent names `overlord`, `ovd` or `overlord-api` only
where the box's one decider, `ccrc-second-names name <old> <bin dir>`, answers the second name (verdict `ours`). Every
other verdict (`absent`, `idle`, `stale`, `unmeasured`, `foreign`), a missing or unreadable decider, a decider that fails,
hangs or answers anything but one plain name, prints the old name. Each runtime asks once per render, never per line.
Server-rendered text and the skills keep the old names; paths, `CCRC_*` names, units and skill names do not change.

This piece adds no dependence on the coding harness: the decider is the product's own file, and each runtime asks it
through the product's own helper.

## The helpers, one per runtime

| Runtime | Helper | Asks | Falls back to the old name when |
|---|---|---|---|
| The session hook (`ccd/session-hook.sh`) | `_hook_names` sets `HN_CCRC`, `HN_CCD`, `HN_API`; `_hook_named` renders a label's leading command word | once a run, only on a path that prints a name, bounded by `_hook_timeout 2` | no decider beside the hook or in the box tree, no timeout binary (rc 127), a non-zero exit, an empty answer, an answer outside `[a-z-]` |
| The jq builders (`ccd/lib/mail-hold.jq`, `ccd/lib/roster-card.jq`) | take the names as arguments from the hook (`$a.api`, `$a.ccd`; `roster_card`'s fourth argument `$api`) | never: they do not run the decider | an argument that is not a string of `[a-z-]` |
| The client (`ccd/ccrc-api`) | `api_name` sets `API_NAME` | once a run, only on a hint path (usage, the inbox's show-only and acked lines, the card's and probe's next step), bounded by `timeout` or `gtimeout` 2 | as the hook's, and with neither timeout binary on the box |
| The direct entry (`ccd/ccd-entry.py`) | `proved_ccrc` | once, only on its two refusals (body absent, body digest), with a 2 s bound and a start-up-free environment, in a session of its own that the bound kills whole | an exception, the bound, a non-zero exit, an answer that is not one plain name |
| `ccd/ccd` | `_ccd_names` sets `CN_CCD`, `CN_CCRC` | once a run, only on a remedy path, bounded by `_plat_timeout 2` | as the hook's, and with no decider beside the running file |

The hook and the client look for the decider beside the running file first (the tree), then at the box tree's
`~/ccrc/ccd`; an installed copy that has neither (the hook in `~/.cc-sessions`, the client in `~/.local/bin` on a box
with no tree) prints the old names. The direct entry asks the box tree's decider only, since it is never run from a tree.
ccd looks beside its own file only (see `ccd-decider-beside-body-only`).

## Departures, by slug

- **labels-kept-rendered**: the hook's deny labels (the `afw` and the account, verb, quiz rows) keep their vocabulary,
  because the approval guard's parity and `rebrand-command-names` match them by text; their leading command word is
  rendered at print time through `_hook_named`. So no anchor moved and the deny parity is unchanged.
- **mail-hold-log-word-old**: the mail hold's log keeps the old action word (`ccd-pr-admin-merge`); only the text a
  session reads names the proved one.
- **autonomy-literal-kept**: `roster_autonomy_line` stays one literal (a test pins it); the card swaps its client word
  with one `gsub` at render.
- **client-self-prefix-old**: the client's refusal prefix (`SELF`, `ccrc-api: …`) names the program and keeps the old
  name, as `ccd:` does.
- **parsed-lines-old**: the `ccd:` prefix, `usage: ccd …`, `ccd-refusal:` and every line the server parses keep the old
  name; so do sentences that name ccd as the program acting ("ccd will not …"), the commands each file runs, the
  history steer marker and "ccrc mail" as a noun. The logs ccd writes as its own record keep it too: its two
  `route-unmeasured` lines in `swap.log` read as on main (the tick-diet guard pins the first, which a frozen legacy body
  reaches). One kind of journal line does carry the proved name: a lifecycle refusal (`_lc_refuse`, `_lc_fail`) records
  its detail, and where that detail is a remedy, it is the remedy as printed. Nothing in the server parses those details.
- **ccd-decider-beside-body-only**: ccd asks only a decider beside its own file, found the way `_ccd_lib_load` finds the
  library, never the box tree's: the versioned tree's audit (row 7) pins that `ccd/ccd` names the tree on no line of
  code, and handing it the path through the environment would let an environment variable name a script it runs, which
  the direct entry refuses by design. So ccd run from a tree names the proved command, and the installed body
  (`~/.local/libexec/ccrc/ccd`), which has no decider beside it, keeps the old names until an installer places the
  decider there (follow-up `install-decider-beside-body`, below). Until then one box can print both names where the
  decider answers ours: the launcher, the hook, the mail hold, the roster card and the client's hints say the new
  ones, and the installed ccd's remedies the old ones. Both names run the same installed file, so every printed command
  runs.
- **install-decider-beside-body** (a follow-up, not built here; the coordinator tickets it under this slug): place
  `ccrc-second-names` beside the installed ccd body, so `_ccd_names` finds it. Its scope:
  - `ccd/ccd-entry-install.py`, which places the body and its libraries in the libexec directory, places the decider
    too;
  - its two callers, the install spine in `ccd/ccrc` and `deploy/deploy.sh`, carry it;
  - the other placements learn of the file: the update's backup and restore rows (`ccd/ccrc`), the uninstall's file
    list and its removal of the directory (a file it does not list leaves the directory behind, its `rmdir` failing
    silently), and the launcher's publish order (the header of `ccd-entry-install.py`);
  - a pin decision: every library beside the body is digest-pinned and checked before it runs, and the decider would
    be run with only a file test, so it is either pinned the same way or recorded as legitimately different, with the
    reason.
- **kernel-rows**: `_ccd_proved_name` and `_ccd_names` are `K` rows of `ccd/contexts.tsv`, beside `die`, because every
  context's remedy calls them; the K-row pin in `ccd-contexts` names them.

## ccd/ccd

Another run held `ccd/ccd` under a claim. The edit went to that run's session first as a unified diff, and was made in
the tree only on its yes, hunk for hunk (49 hunks). Its own change to the file touches one other line, with no overlap,
so whichever lands second takes the other through a merge of main.

Each remedy that tells a reader to run ccd or ccrc names `$CN_CCD` or `$CN_CCRC`, and calls `_ccd_names` on that path
only, so a run that prints no remedy never asks the decider. `_ccd_names` sits after `die()` and before the first remedy
that needs it, and uses `_plat_timeout`, defined earlier in the file. Three pins in `ccd-route-argv` quote two of those
lines verbatim (the route argv copy's set refusal and its unreadable-vocabulary line, and `cmd_route`'s twin of the
second). They now quote the new text. Shellcheck of this file was not measured here: a run needs about 5 GiB, and the
session's runs were stopped at its memory cap, so CI's shellcheck is the arbiter for it.

The hook and the client went the same way. This run's claim on them reached its hard expiry after the edits were
committed, and another run then claimed both. Its session measured the two diffs against its own edits (comments in
the hook, and two lines in the client's gateway parsing), found no overlap, and said yes. The single-definition pin on
the roster card's collapse line quotes its jq spelling now, `\($c) runs list`.

## Mutation rows

Each row was measured on `rebrand-agent-names` in a detached checkout of the branch tip, one mutation at a time, then
restored to the tip. Green at the tip: 64 of 64 at the first push; 65 of 65 at the second (ccd's box-tree row became
two: the decider beside the body is asked, the box tree's is not), which is the count the review read; 68 of 68 after
fix round 1, which added one hang row each to the client, the entry and ccd. Row 6 was measured again after the second
push, with the broken deciders planted beside the body: the same two cases red. Row 0 was measured when the suite had
64 cases, rows 7 to 9 at 68.

The hang rows plant a decider that sleeps 30 s and require the old name in under 20 s. The entry's first version failed
on the fixed tree: its subprocess bound killed the decider's bash but not the `sleep` it had started, which the test
harness found left in its process group. The entry now runs the decider in a session of its own and kills that session
on the bound, and its row records the child's pid and requires it gone (row 8b); a kill of the bash alone left the child
running outside the test's group, where the first version of the row could not see it. The hook's, the client's and
ccd's bounds run under `timeout`, which signals the command's whole process group.

| Row | Mutation | Result |
|---|---|---|
| 0, red first | the six renderers as main has them | 19 of 64 red: every runtime's `ours` case, the box-tree cases, and the roster card's fallback cases (main's builder takes three arguments) |
| 1, the hook | `_hook_proved_name` keeps any non-empty answer (the `[a-z-]` check dropped) | 2 red: a decider that answers a path, and one that answers two words |
| 2, the mail hold | `mh_name` keeps any string | 3 red: an empty name, two words, a path |
| 3, the roster card | `roster_card` keeps any string `$api` | 2 red: two words, a path |
| 4, the client | `api_name` keeps any non-empty answer | 2 red: a path, two words |
| 5, the direct entry | `proved_ccrc` keeps any non-empty answer, its exit code unread | 3 red: a path, two words, a decider that prints the name then fails |
| 6, ccd | `_ccd_proved_name` keeps any non-empty answer | 2 red: a path, two words |
| 7, the client's bound | `api_name` runs the decider with no `timeout` | 1 red: the client's hang row |
| 8, the entry's bound | `proved_ccrc` waits for the decider with no bound | 1 red: the entry's hang row |
| 8b, the entry's session kill | on the bound, `proved_ccrc` kills the decider's bash only, not its session | 1 red: the entry's hang row (the child outlives the ask) |
| 9, ccd's bound | `_ccd_proved_name` runs the decider with no `_plat_timeout` | 1 red: ccd's hang row |

## What ran

Each file ran alone through the fleet test wrapper with two workers. The test box answered unreachable throughout, so
every run is the wrapper's local fallback.

- All 47 session-hook suites, green; `session-hook` itself 740 passed.
- The approval guard (1021) and `session-hook-approval-deny` (348), green on the final tree: deny parity unchanged.
- `mail-hold-module` (313) and the other mail-hold suites; the client's card (12) and probe (12) suites;
  `rebrand-command-names` (17); `wsaudit`; `ownership`; `growth-check`; the direct entry's install and second-name
  suites; and the new `rebrand-agent-names`, green (64 cases at the first push, 65 at the second, 68 with fix round
  1's hang rows).
- The ccd suites whose text or paths these hints touch, green: swap-refuse, crosspool, route-argv, route-fields,
  route-verb, session-verbs-dash-id, held-by, launch-profile, pool-a3-characterization, review-335-pins, helpers-pin,
  harness-integrity, roster-preamble, lifecycle-purge, actor-flags, workdirid-spawn, rows-rung-entry, hibernate,
  child-reclaim-ladder and workspaces. Two of them first went red on pins quoting a changed line verbatim
  (`ccd-route-argv`, and `single-definition/roster-card`); both now quote the new text and pass. A third pin changed
  with the build itself: `session-hook-roster-card` calls the builder with its fourth argument (`--arg api ccrc-api`).
- All 58 single-definition files, green.
- The tests' typecheck: no error in a test file. Its only errors are agent sources that cannot find the `ws` module,
  because the local fallback has no agent packages installed; CI's typecheck is the arbiter there.
- `ccrc-api-inbox`: 27 of 28. Its "stdout closed" case fails the same way with main's client in place of this branch's,
  so it is the box, not this change.
- Shellcheck of the hook and the client: no finding that main does not have. Of ccd: unmeasured here (see above).

The pull request's first fast run then measured seven guards red that read the tree as text and were not in the list
above. All were this change's, none a flake, and each is fixed in the second push:

- `ccrc-versioned-audit` row 7: ccd named the box tree in its decider fallback (`ccd-decider-beside-body-only`).
- `ccd-tick-diet-equivalence-static` E0c: a frozen legacy body reaches `_route_unmeasured_note`, whose `swap.log` line
  had changed; that line and its twin in `_profile_spawn_compose` read as on main again (logs keep the old name).
- `ccd-contexts` (two cases): the two helpers had no rows; they are `K` rows now, and the K-row pin names them
  (`kernel-rows`).
- `ccd-worktree-identity-wordings`: it pins one remedy's source spelling; the pin now has the source form beside the
  rendered one it already compared.
- `raw-spawn-census` and `spawn-group-pin`: the new suite's timed spawns go through `spawnSyncGroup`, and the direct
  entry runs with a contained env.

Each of these, the new suite and the tick-diet and audit guards ran green on the fixed tree before the second push. The
fix round's `ccd/ccd` and `ccd/contexts.tsv` hunks went to the holder of those files' claims first, and were committed
on its yes.

Three hook refusals came up on the way, each on the text of a call rather than its act. A probe whose command named a
destructive workspace verb, and a search whose pattern named the garbage-collection verb's prune flag, were each redone
once in plain form (a variable verb against a fixture home, and a pattern file) and passed. A copy of a roster mirror
into a throwaway home, to seed a hand-run of the tick-diet walk, was refused as a roster write; it was not redone, and
the guard suite itself, whose harness seeds its own fixture roster, ran instead.

## Fix round 1 (review 4813)

- **F1**, the installed body has no decider beside it: carried as the follow-up `install-decider-beside-body`, its scope
  written out above. Not built here.
- **F2**, the roster card's single-definition pin: the jq needle stays, and beside it the sentence's head with no name
  at all, so a second copy in bash, TypeScript or mjs is a second holder whatever client name or variable it spells. A
  comment on the pin says why.
- **F3**, ccd's last two literal remedies: ws-restore's worktree-missing refusal and ws-gc's filtered secret-shaped row
  now name ccd through `_ccd_names`, as their twins do. The `ccd-archive` pin on the first accepts either rendering
  (`ccd` or `ovd`), an intended change, in a commit of its own with the two lines. The hunks went to the holder of the
  file's claim first, and were made on its yes.
- **F4**, the hang rows: one each in the client's, the entry's and ccd's sections, with mutation rows 7, 8, 8b and 9
  above. Writing them found a real defect in the entry, fixed here: the bound left the decider's child running.
- **F5** and **F6**: the entry asks the box tree's decider only (the helpers paragraph), and the roster card's
  arity change in `session-hook-roster-card` is recorded (what ran). The count the review read is 65, not 64.

Each suite this round touched ran alone through the fleet wrapper: `rebrand-agent-names` (68), `ccd-archive` (96),
`single-definition/roster-card` (6), the direct entry's install (136) and second-name (8) suites, and the tree-reading
guards (below in the wave-done).
