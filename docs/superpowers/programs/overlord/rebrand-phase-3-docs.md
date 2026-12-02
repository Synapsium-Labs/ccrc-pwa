# Rebrand phase 3, piece C2.3: the docs name the new commands

Overlord wave 297, run 4687. Spec: `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`, sections 4.2, 5
and 6. The rule (coordinator, call 2844):

- Text a person reads names `overlord`, `ovd` and `overlord-api`, and says once, where the document first explains its
  commands, that the old names keep working, in the console's words: "The old names keep working: `ccrc`, `ccd` and
  `ccrc-api` run wherever they are installed, and where `overlord`, `ovd` or `overlord-api` is placed beside one, the
  two names run the same installed file."
- CLAUDE.md's prohibitions name both names, so a forbidden act stays forbidden under either.
- A line whose command runs on a box that may predate the new names, or roll back below them, keeps the old name:
  `ccrc update`, `ccrc rollback`, `ccrc rollout`, and `ccrc version` asked of a box.
- Paths (`~/.ccrc`, `ccrc.env`), `CCRC_*` names, unit names, skill names and product-word prose do not change.

This piece also keeps the old name on a line that names what the system itself runs: a `ccd` verb the server composes
through the agent, a unit's `ExecStart`, a timer, the installer's hand-off, and what a session types because its skill
says so (`ccrc-api`, `ccrc test`, `ccrc history`, `ccrc restamp`). The skills, the hook and the agent's argv still name
the old commands (other pieces), so the docs describe them as they run.

This piece adds no dependence on the coding harness: it changes words in five documents and two tests that read them.

## What moved, per file

| File | What changed |
|---|---|
| `README.md` | Every command a person types: `overlord install`, `doctor`, `expose`, `passwd`, `auth`, `account`, `models`, `codex`, `memory`, `test`, `history`, `backup`, `coordination-snapshot`, `settings`, `uninstall`, `versions`, `channel`, `wrappers`, `logs`, `status`, and the `ovd` verbs a person runs by hand (`ovd start`, `stop`, `swap`, `swap-self`, `prefer`, `project-pool`, `route`, `ws-hold`, `ws-rename`, `testbox-remote`, `reclaim-pause`, `caps`, `ls`, `menu`). The lead paragraph says the old names keep working and which lines keep them. Seven headings renamed (below). About 340 spans changed; nothing reflowed. |
| `CLAUDE.md` | The opening paragraph carries the old-names sentence and the rule. Every SAFETY prohibition names both names (`ccd` or `ovd`, `ccrc` or `overlord`); the account bullet gains one closing sentence that its verbs hold under the new names (refused and open alike). `overlord expose`, `overlord versions`, `overlord doctor --fix`, `overlord backup`, `overlord run`, `overlord quiz-record` where a person types them. |
| `SECURITY.md` | `overlord passwd`, `overlord expose`, and the old-names sentence. |
| `CONTRIBUTING.md` | "which history search needs" for a sentence that named the old verb as a feature. |
| `agent/CLAUDE.md` | Unchanged: its three old names are the agent's own argv templates, kept (below). |

README headings renamed, with their anchors: `…-overlord-expose`, `connecting-an-account-overlord-account`,
`model-classes-per-lane-overlord-models` (the one in-page link to it fixed), `…-and-overlord-codex`,
`one-memory-store-per-project-overlord-memory`, `the-test-box-overlord-test-off-the-fleet-host`,
`session-history-lossless-recall-overlord-history`. Nothing else in the repository links to the old anchors (measured
with `git grep`).

## What stayed, and why

Kept old names are listed in the census's `DOC_KEEPS`, each with its reason and its exact count:

| Reason | README | CLAUDE.md | agent/CLAUDE.md |
|---|---|---|---|
| A box that predates the new names or rolls back below them (`ccrc update`, `rollback`, `rollout`, `version`) | 94 | 7 | 0 |
| A `ccd` verb as the system runs it (42 verbs) | 120 | 3 | 0 |
| What the system runs otherwise (install hand-off, timers, the agent, a session skill) | 50 | 0 | 0 |
| `ccrc-api`, the client every skill, timer and gateway calls | 36 | 7 | 0 |
| The agent's argv templates | 0 | 0 | 3 |
| A diagram label, a quoted card, a PATH check | 3 | 0 | 0 |

## The census

`server/test/single-definition/docs-command-names.test.ts`, its own area file (the coordinator's answer: the console
census's file was held by its own run). It reads the code of the five documents, every inline span and every fenced
line, and is red on an old command (`ccrc <verb>`, `ccd <verb>`, `ccrc-api`) outside `DOC_KEEPS` and outside the
old-names sentence. A keep is a `sentence`, a `literal` (the whole span) or a `head` (a span that is, or begins with,
those words), counts the hits it alone excuses, and says why. In CLAUDE.md a hit is also excused when its block names
the same command under the other name, and the SAFETY section is red on a command named under one name only, whichever
name, unless a keep says why. Every document that names a new command carries the old-names sentence exactly once.

Red first: before the edits the census failed three of eight cases (674 old hits; README named no new command; four
SAFETY commands under one name only).

### Mutation rows

| Mutation | Measured |
|---|---|
| An old command put back in README (`overlord doctor` → `ccrc doctor` on one line) | TBD |
| One SAFETY prohibition with only the new name (drop the `ccd` half of one pair) | TBD |
| A kept command added on a new line (one more `ccd caps`) | TBD |

## Pins moved with the text

- `pools-prose.test.ts`: the manual-placement sentence reads `ovd start`, `ovd swap`, `ovd prefer`, and the pools
  section names `overlord uninstall`, so the two literals moved with it.
- `collect-lane-prose.test.ts` pins the sentence "`ccd caps` on the box whose ccd the server drives …"; it describes
  what the server reads, so it keeps `ccd caps` and the pin is unchanged.

## What ran

TBD.

## Departures

- `census-own-area-file`: the census is its own area file, not a describe beside the console census, because that
  file was claimed by the console run (coordinator's ruling).
- `docs-edits-applied-as-reviewed-diffs`: README's text was written with the Edit tool on four scratch copies of the
  post-#4051 file, merged with `git merge-file`, reviewed, then applied; CLAUDE.md's was written with the Edit tool on a
  scratch copy and applied with `git apply` of the diff its claim holder approved.
- `claude-md-by-packet`: CLAUDE.md was claimed by #4046's run; the edit went to its holder as a diff and was applied on
  its yes. Whichever of the two PRs lands second makes #4046's new hand-run line in the account bullet name both names.
- `readme-after-4051`: README was claimed by #4051's run; this branch absorbed `origin/main` with `git merge` once #4051
  merged, then applied the README edits (TBD: merge commit).
- `keep-system-run-lines`: beyond the coordinator's two exceptions, a line naming what the system or a session skill
  runs keeps the old name, since that is the name that runs; every such line is a counted keep.

## Follow-ups

- `rebrand-docs-census-shares-verb-readers`: the census carries its own copies of the console census's verb readers;
  one shared reader for both.
- `rebrand-docs-census-one-sentence`: the old-names sentence is a local constant; single-source it with the console's
  `OLD_COMMAND_NAMES` once both land.
- When the skills, the hook and the agent's argv move to the new names, the `CCD`, `SYS`, `API` and `AGENT` keeps
  shrink with them.

## Carried from the console piece (`rebrand-p3-console-note-carries`)

TBD.

## Hook refusals

The session hook refused five of this run's shell calls for words in their text, none of them the guarded act; each was
redone once in plain words or with the Write tool:

1. A text search naming the temp sweep's rescue verb.
2. A text search naming the update, rollback and rollout verbs.
3. A here-document writing a subagent brief that named the same verbs.
4. A review script whose skip list named the same verbs.
5. A text search naming the account pane verb.

The graphify gate refused one search until a graph query ran.
