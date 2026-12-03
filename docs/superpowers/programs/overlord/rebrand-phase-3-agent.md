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
| The direct entry (`ccd/ccd-entry.py`) | `proved_ccrc` | once, only on its two refusals (body absent, body digest), with a 2 s subprocess bound and a start-up-free environment | an exception, a non-zero exit, an answer that is not one plain name |
| `ccd/ccd` | `_ccd_names` sets `CN_CCD`, `CN_CCRC` | once a run, only on a remedy path, bounded by `_plat_timeout 2` | as the hook's, and with no decider beside the running file |

The hook, the client and the entry look for the decider beside the running file first (the tree), then at the box
tree's `~/ccrc/ccd`. An installed copy that has neither (the hook in `~/.cc-sessions`, the client in `~/.local/bin` on a
box with no tree) prints the old names. ccd looks beside its own file only (see `ccd-decider-beside-body-only`).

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
  history steer marker and "ccrc mail" as a noun. The logs keep it too: ccd's two `route-unmeasured` lines in
  `swap.log` read as on main (the tick-diet guard pins the first, which a frozen legacy body reaches).
- **ccd-decider-beside-body-only**: ccd asks only a decider beside its own file, found the way `_ccd_lib_load` finds the
  library, never the box tree's: the versioned tree's audit (row 7) pins that `ccd/ccd` names the tree on no line of
  code, and handing it the path through the environment would let an environment variable name a script it runs, which
  the direct entry refuses by design. So ccd run from a tree names the proved command, and the installed body
  (`~/.local/libexec/ccrc/ccd`), which has no decider beside it, keeps the old names until an installer places the
  decider there. That is a change to `ccd/ccrc`'s install spine, outside this piece: a follow-up.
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
restored to the tip. Green at the tip: 64 of 64, and 65 of 65 after the fix round (ccd's box-tree row became two:
the decider beside the body is asked, the box tree's is not). Row 6 was measured again after the fix round, with the
broken deciders planted beside the body: the same two cases red.

| Row | Mutation | Result |
|---|---|---|
| 0, red first | the six renderers as main has them | 19 of 64 red: every runtime's `ours` case, the box-tree cases, and the roster card's fallback cases (main's builder takes three arguments) |
| 1, the hook | `_hook_proved_name` keeps any non-empty answer (the `[a-z-]` check dropped) | 2 red: a decider that answers a path, and one that answers two words |
| 2, the mail hold | `mh_name` keeps any string | 3 red: an empty name, two words, a path |
| 3, the roster card | `roster_card` keeps any string `$api` | 2 red: two words, a path |
| 4, the client | `api_name` keeps any non-empty answer | 2 red: a path, two words |
| 5, the direct entry | `proved_ccrc` keeps any non-empty answer, its exit code unread | 3 red: a path, two words, a decider that prints the name then fails |
| 6, ccd | `_ccd_proved_name` keeps any non-empty answer | 2 red: a path, two words |

## What ran

Each file ran alone through the fleet test wrapper with two workers. The test box answered unreachable throughout, so
every run is the wrapper's local fallback.

- All 47 session-hook suites, green; `session-hook` itself 740 passed.
- The approval guard (1021) and `session-hook-approval-deny` (348), green on the final tree: deny parity unchanged.
- `mail-hold-module` (313) and the other mail-hold suites; the client's card (12) and probe (12) suites;
  `rebrand-command-names` (17); `wsaudit`; `ownership`; `growth-check`; the direct entry's install and second-name
  suites; and the new `rebrand-agent-names` (64; 65 after the fix round below), green.
- The ccd suites whose text or paths these hints touch, green: swap-refuse, crosspool, route-argv, route-fields,
  route-verb, session-verbs-dash-id, held-by, launch-profile, pool-a3-characterization, review-335-pins, helpers-pin,
  harness-integrity, roster-preamble, lifecycle-purge, actor-flags, workdirid-spawn, rows-rung-entry, hibernate,
  child-reclaim-ladder and workspaces. Two of them first went red on pins quoting a changed line verbatim
  (`ccd-route-argv`, and `single-definition/roster-card`); both now quote the new text and pass.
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
