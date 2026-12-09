# Rebrand phase 3, the README piece: README names the new commands

Overlord wave 306, run 4757 (ticket `rebrand-docs-readme-move`). Spec: `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`,
sections 4.2, 5 and 6. It finishes what the docs piece (#4074, its note `rebrand-phase-3-docs.md`) held back: README was
claimed by #4051, and once #4051 merged the move could land. The rule is the coordinator's (call 2844), as #4074 applied it:

- Text a person reads names `overlord`, `ovd` and `overlord-api`, and says once, where it first explains its commands,
  that the old names keep working, in the console's words.
- A line whose command runs on a box that may predate the new names, or roll back below them, keeps the old name:
  `ccrc update`, `ccrc rollback`, `ccrc rollout`, and `ccrc version` asked of a box.
- A line naming what the system itself runs keeps the old name, as #4074's keeps did: a `ccd` verb the server composes
  through the agent, a unit's `ExecStart`, a timer, the installer's hand-off, the agent's own argv, doctor's own read,
  and what a session types because its skill or the session hook says so (`ccrc-api`, `ccrc test`, `ccrc history`,
  `ccrc restamp`).
- A line quoting words the product prints today keeps them as printed (the CLI's messages move in their own piece, run
  4734).
- Paths (`~/.ccrc`, `ccrc.env`), `CCRC_*` names, unit names, helper programs, skill names and product-word prose do not
  change.

This piece adds no dependence on the coding harness: it changes words in README and the two tests that read them.

## What moved

README's lead paragraph now says the commands are `overlord`, `ovd` and `overlord-api`, carries the old-names sentence,
and says in plain words which lines keep the old name. Of the 654 old command hits on main `ddcb3fd62f`, 335 moved to the
new name and 319 stand: 318 kept with a reason, and the one `ccrc-api` inside the old-names sentence. README now names 338
commands the new way: `overlord install`, `doctor`, `expose`, `passwd`, `auth`, `account`, `models`, `codex`, `memory`,
`backup`, `coordination-snapshot`, `settings`, `uninstall`, `versions`, `channel`, `wrappers`, `logs`, `status`,
`testbox-admin`, and the `ovd` verbs a person runs by hand (`ovd start`, `swap`, `prefer`, `project-pool`, `ws-attic`,
`reclaim-pause` from a shell, ...).

Five headings name the new command, and so does the one in-file link to one of them
(`#model-classes-per-lane-overlord-models`): "Exposure: a public name and a real certificate (`overlord expose`)",
"Connecting an account: `overlord account`", "Model classes per lane: `overlord models`", "A ChatGPT/Codex lane:
`exec.kind: "codex"` and `overlord codex`" and "One memory store per project: `overlord memory`". Nothing else in the
repository links their anchors, outside dated plans, which stay as history.

## What stayed, and why

The census's `DOC_KEEPS` holds each kept command as a `head` keep (a span that is, or begins with, the command) or, where
the command does not open its span (`ssh <box> ccrc version`, `~/.local/bin/ccrc-api …`, a diagram label, the history
card line), a `literal` keep, each with why and its exact count:

| Reason | README hits |
|---|---|
| A box that predates the new names or rolls back below them (`ccrc update`, `rollout`, `rollback`, `version`) | 92 |
| A `ccd` verb as the system runs it (the server through the agent, a unit, a timer, a session skill) | 122 |
| `ccrc-api`, the client every skill, timer and gateway calls | 36 |
| A check that the old names stand on the unit PATH | 1 |
| What a session runs because its skill or the hook names it (`ccrc test`, `ccrc restamp`, `ccrc history`, with doctor's own history read and the history card line it prints) | 24 |
| What the system runs by itself (the installer's hand-off to `ccrc install`, the install's own doctor run, timers, launchers, the agent's token sync), or a line quoting what the product prints | 43 |

Where one command keeps for two reasons (a hand-off line and a quoted refusal, say), its one keep's why names both, so no
hit has two keeps.

## The census

`server/test/single-definition/docs-command-names.test.ts`:

- The whole-file keep `readme-moves-after-4051` and the `wholeFile` arm are gone; README's keeps are 72 head and literal
  keeps, built by two small helpers.
- A new guard: no hit is excused by two keeps, because the count guard would count it under both.
- A new case: README names the moved commands the new way (`overlord install`, `doctor`, `expose`, `passwd`, `account`,
  `models`, `uninstall`, `ovd start`, `swap`, `prefer`); an old command with no keep put back in README is red; a moved
  line put back whose command has a keep is red by that keep's count; README's keeps excuse README only and never a new
  name.
- The once-only old-names sentence case now includes README.

Census counts at the tip: README 657 hits read, 319 old (318 kept, 1 in the old-names sentence) and 338 new; 0 red.

`server/test/pools-prose.test.ts`: the two README literals it pins follow the move. The manual-placement sentence now
reads (`ovd start`, `ovd swap`, `ovd prefer`), and the tag section names `overlord uninstall`.

### Mutation rows

Measured on the file alone through the fleet test wrapper, each written with the Edit tool and reverted with `git checkout`:

| Mutation | Measured |
|---|---|
| A moved line put back: README's Quickstart `overlord doctor` as `ccrc doctor` | red: 3 cases, naming `README.md: "ccrc doctor" excuses 8, counted 7` |
| An old command with no keep put back: `overlord expose duckdns` as `ccrc expose duckdns` | red: 1 case, naming `README.md:130: "ccrc expose"` |
| A keep's count off by one: `ccd caps` 15 as 16 | red: 3 cases, naming `README.md: "ccd caps" excuses 15, counted 16` |
| README's old-names sentence reworded ("keep working" as "still work") | red: 4 cases, the once-only case and the count guard (the `ccrc-api` inside the sentence falls to the API keep) |
| A second keep over a kept hit (a sentence keep over the Revive door's `ccd ensure`) | red: 1 case, the two-keeps guard alone |

## What ran

Each file alone through the fleet test wrapper, two workers, on this branch over main `ddcb3fd62f`: the docs census (9),
`pools-prose` (27), `oss-metadata` (30), `offered-commands` (18), `history-skill` (27), `anchors` (9), `citations` (4),
`readme-holds` (17), `readme-roster-mirror` (5), `child-reclaim-prose` (4), `crossrepo-prose` (17), `collect-lane-prose`
(15), `collect-switch-prose` (9), `stall-settings-readme` (6), `stall-settings-prose` (15), `license` (25),
`topology-clean` (65), `box-token-census` (111), `expiry-lane-prose` (20), `dead-coordinator-prose` (25),
`conflict-sync-text` (5), `mail-inbox-skills` (6), `privacy-journal-census` (3), `ccrc-doctor-session-path` (40),
`account-deny` (22); the README cases of the large suites by name filter (`history-cli` 6, `session-hook` 192 with its
anchor and compaction-card audits, `coordinator-skill` 1, `ccrc-install-graphify` 17, `ccrc-update-fetch`'s bash floor
1); and the whole of `server/test/single-definition/` (58 files, 1802 passed, 1 skipped). All green. The pwa suite, which
renders docs, runs in the merge queue; no pwa test pins a README command.

Finding the pins: every removed README line was searched, as 30-character windows around its old command, across the
server, pwa and agent tests; the only README assertions among the matches were pools-prose's two.

## Departures

- `readme-applied-as-region-diffs`: README was edited with the Edit tool on six scratch copies, one line range each, by
  six subagents; the ranges were joined in scratch, checked across regions (descriptive `overlord install` lines made
  uniform, `ovd ws-attic` and `ovd reclaim-pause` from a shell moved, `ccd swap-self` kept as a session's verb), and
  applied to the tree with `git apply` of the reviewed diff, as #4074 applied its CLAUDE.md text.
- `readme-keeps-per-command`: README's keeps are a head or literal per command, not a sentence per line: 319 sentence keeps
  would be most of the file's text again, and a head keep with its exact count reds a moved line put back just as well.
- `whole-file-arm-removed`: the `wholeFile` keep arm existed only for README's wait; with no caller it is removed rather
  than left as an arm no keep uses.
- `two-keeps-guard`: the census gains a guard that no hit has two keeps, because README's many keeps made the double count
  reachable.

## Follow-ups

- When the skills, the hook, the agent's argv and the CLI's messages move to the new names, README's `CCD`, `API`,
  `SESSION`, `SYSTEM` and quoted keeps shrink with them.
- `rebrand-docs-census-reads-roll-and-claude-verbs` (from #4074's note) still stands.
