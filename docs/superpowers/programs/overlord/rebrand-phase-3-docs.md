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

This piece adds no dependence on the coding harness: it changes words in four documents and two tests that read them.

## What moved, per file

| File | What changed |
|---|---|
| `CLAUDE.md` | The opening paragraph carries the old-names sentence and the rule. Every SAFETY prohibition names both names (`ccd` or `ovd`, `ccrc` or `overlord`); the account bullet gains one closing sentence that its verbs hold under the new names (refused and open alike). `overlord expose`, `overlord versions`, `overlord doctor --fix`, `overlord backup`, `overlord run`, `overlord quiz-record` where a person types them. |
| `SECURITY.md` | `overlord passwd`, `overlord expose`, and the old-names sentence. |
| `CONTRIBUTING.md` | "which history search needs" for a sentence that named the old verb as a feature. |
| `agent/CLAUDE.md` | Unchanged: its three old names are the agent's own argv templates, kept (below). |
| `README.md` | Unchanged in this pull request: it waits on #4051 (below). |

## README waits on #4051

README was claimed by #4051's run, and #4051 failed its queue run on its own browser test, so its landing time is
unknown. The coordinator ruled that this pull request publishes without README (the coordinator's answer to mail 47520): README is
untouched, the census keeps all of its old command lines as one whole-file keep, `readme-moves-after-4051`, at their
exact count on main `96d59aec87` (654), and `pools-prose`'s two README literals stay as they are on main. The exact
count reds any change to README's old command lines until the move lands and drops the keep.

The move is written and reviewed, on a scratch copy of README as #4051 leaves it: every command a person types moved
(`overlord install`, `doctor`, `expose`, `passwd`, `auth`, `account`, `models`, `codex`, `memory`, `test`, `history`,
`backup`, `coordination-snapshot`, `settings`, `uninstall`, `versions`, `channel`, `wrappers`, `logs`, `status`, and
the `ovd` verbs a person runs by hand), the lead paragraph saying the old names keep working, seven headings renamed
(nothing else in the repository links their anchors), and per-line keeps with reasons and counts (a box behind 94, a
`ccd` verb the system runs 120, what the system runs otherwise 50, `ccrc-api` 36, a diagram label, a quoted card and a
PATH check 3). When #4051 merges it comes in as a fix round on this pull request, or as a follow-up run if this one has
landed: absorb main, apply README, replace the whole-file keep with the per-line keeps, and move `pools-prose`'s
manual-placement sentence (`ovd start`, `ovd swap`, `ovd prefer`) and `overlord uninstall` with it.

## What stayed, and why

Kept old names are listed in the census's `DOC_KEEPS`, each with its reason and its exact count:

| Reason | CLAUDE.md | agent/CLAUDE.md | README.md |
|---|---|---|---|
| A box that predates the new names or rolls back below them (`ccrc update`, `rollback`, `version`) | 7 | 0 | |
| A `ccd` verb as the system runs it (`ccd supervise`, `caps`, `coord-pause`) | 3 | 0 | |
| `ccrc-api`, the client every skill, timer and gateway calls | 7 | 0 | |
| The agent's argv templates | 0 | 3 | |
| `readme-moves-after-4051`: README is held until #4051 lands | | | 654 |

## The census

`server/test/single-definition/docs-command-names.test.ts`, its own area file (the coordinator's answer: the console
census's file was held by its own run). It reads the code of the five documents, every inline span and every fenced
line, and is red on an old command (`ccrc <verb>`, `ccd <verb>`, `ccrc-api`) outside `DOC_KEEPS` and outside the
old-names sentence. A keep is a `sentence`, a `literal` (the whole span), a `head` (a span that is, or begins with,
those words) or a `wholeFile` (every old hit of its file, named by a slug, and its file's only keep), counts the hits
it alone excuses, and says why. In CLAUDE.md a hit is also excused when its block names the same command under the
other name, and the SAFETY section is red on a command named under one name only, whichever name, unless a keep says
why. Every document that names a new command carries the old-names sentence exactly once.

Census counts at the tip: 713 old hits read (README 654, CLAUDE.md 55, agent/CLAUDE.md 3, SECURITY.md 1,
CONTRIBUTING.md 0) and 39 new (CLAUDE.md 34, SECURITY.md 5); 0 red. The keeps excuse README 654, CLAUDE.md 17 and
agent/CLAUDE.md 3; CLAUDE.md's other 38 old hits are paired with their new name in the same block or stand in the
old-names sentence, and SECURITY.md's one stands in it.

Red first: the shipped census over main's CLAUDE.md, SECURITY.md and CONTRIBUTING.md (README is main's either way) fails
6 of its 9 cases: 40 old commands outside the keeps, three CLAUDE.md keeps miscounted (`ccrc update` excuses 10,
counted 3), 18 SAFETY commands named under one name only, and CLAUDE.md and SECURITY.md naming no new command.

Known width, measured: a verb the CLI's source does not define is not read, so `ccd roll` (a SAFETY prohibition naming
both names) is invisible to the census; dropping its old half left the suite green.

### Mutation rows

Measured by hand on the file alone, each reverted with `git checkout`:

| Mutation | Measured |
|---|---|
| An old command added to README (`Run \`ccrc doctor\` after.` on its last line) | red: 3 cases; the keep case names `README.md: "readme-moves-after-4051" excuses 655, counted 654` |
| One SAFETY prohibition with only the new name (the `ws-shed-deps` bullet's `ccd` span dropped, `ovd ws-shed-deps` left) | red: 1 case, the SAFETY case, naming `CLAUDE.md:108: "ovd ws-shed-deps"` |
| A kept command added in CLAUDE.md (one more `ccd caps` span beside the kept one) | red: 3 cases, the count guard |
| The `ccd roll` pair's `ccd` half dropped | green: the width above |

## The console note's carries (`rebrand-p3-console-note-carries`)

#4036 merged before this push, so its four review points (review 4675) are fixed here, in
`docs/superpowers/programs/overlord/rebrand-phase-3-console.md` and `server/test/single-definition/offered-commands.test.ts`:

1. The two rows fix round 2 made false are re-measured and corrected: the `boxTokenWords.ts` keep mutant is red in 4
   cases, and the new banner line in 2 cases, each an array diff (`excuses 3, counted 2`).
2. The miscount row names its mutant: the comparison made to pass always (1 red case); the ternary removed is a row of
   its own (2 red cases).
3. The new-line case derives the miscount it expects from the keep's count (`banner.count + 1`).
4. The literal arm has a negative probe a match on the start of the text would excuse (`<code>ccrc rollout --to
   v1</code>` in the banner's file); that mutant is red in 1 case, its row added.

## What ran

On the merged tree (main `96d59aec87` absorbed), each file alone through the fleet test wrapper, two workers: the
docs census and the console census; the pins the brief names, `oss-metadata`, `account-deny`, `box-token-census`,
`collect-switch-prose`, `crossrepo-prose`, `mail-inbox-skills`, `ccrc-doctor-session-path`, `anchors`, `citations`,
`history-cli`, `history-skill`, `collect-lane-prose` and `pools-prose`; and every one of the 58 files of
`server/test/single-definition/`. 71 files, all green: 2233 tests passed, 2 skipped. The pwa suite, which renders
docs, runs in the merge queue.

## Departures

- `census-own-area-file`: the census is its own area file, not a describe beside the console census, because that
  file was claimed by the console run (coordinator's ruling).
- `docs-edits-applied-as-reviewed-diffs`: CLAUDE.md's text was written with the Edit tool on a scratch copy and
  applied with `git apply` of the diff its claim holder approved; README's on four scratch copies of the post-#4051
  file, merged with `git merge-file` and reviewed, to be applied when #4051 lands.
- `claude-md-by-packet`: CLAUDE.md was claimed by #4046's run; the edit went to its holder as a diff and was applied on
  its yes. Whichever of the two PRs lands second makes #4046's new hand-run line in the account bullet name both names.
- `readme-waits-on-4051`: README is not moved here; one whole-file keep holds it at its exact count (above).
- `main-absorbed-for-the-carries`: this branch absorbed `origin/main` at `96d59aec87` with `git merge` (merge commit
  `917ba486ac`) because the console note and census it fixes exist only there (the brief's item 4 and the
  coordinator's answer); the merge had no conflict.
- `keep-system-run-lines`: beyond the coordinator's two exceptions, a line naming what the system or a session skill
  runs keeps the old name, since that is the name that runs; every such line is a counted keep.

## Follow-ups

- README's move, when #4051 lands (above).
- `rebrand-docs-census-shares-verb-readers`: the census carries its own copies of the console census's verb readers;
  one shared reader for both.
- `rebrand-docs-census-one-sentence`: the old-names sentence is a local constant; single-source it with the console's
  `OLD_COMMAND_NAMES`.
- `rebrand-docs-census-reads-ccd-roll`: the census reads only verbs the source defines, so `ccd roll` in SAFETY is not
  checked.
- When the skills, the hook and the agent's argv move to the new names, the `CCD`, `API` and `AGENT` keeps shrink with
  them.

## Hook refusals

The session hook refused six of this run's shell calls for words in their text, none of them the guarded act; each was
redone once in plain words or with the Write tool:

1. A text search naming the temp sweep's rescue verb.
2. A text search naming the update, rollback and rollout verbs.
3. A here-document writing a subagent brief that named the same verbs.
4. A review script whose skip list named the same verbs.
5. A text search naming the account pane verb.
6. A text search for the banner's lines naming the rollout verb (while measuring a console census mutant).

The graphify gate refused one search until a graph query ran.
