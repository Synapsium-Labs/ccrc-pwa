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
| `ccd/ccd` | `_ccd_names` sets `CN_CCD`, `CN_CCRC` | once a run, only on a remedy path, bounded by `_plat_timeout 2` | as the hook's |

The decider is looked up beside the running file first (the tree), then at the box tree's `~/ccrc/ccd`. An installed
copy that has neither (the hook in `~/.cc-sessions`, the client in `~/.local/bin` on a box with no tree) prints the old
names.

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
  history steer marker and "ccrc mail" as a noun.

## ccd/ccd

## Mutation rows

## What ran
