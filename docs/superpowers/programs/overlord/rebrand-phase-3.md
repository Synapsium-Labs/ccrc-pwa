# The rebrand to Overlord, phase 3, PR A: the guards learn the new command names, notes for the ledger

Run 4537 builds PR A of phase 3 of `docs/superpowers/specs/2026-11-29-overlord-rebrand-design.md`: section 5, rule 2.
Every guard that allows, refuses or classifies a command by its NAME learns the second names `ovd` (for `ccd`), `overlord`
(for `ccrc`) and `overlord-api` (for `ccrc-api`) before any of them is placed on a box. This PR places no name, moves no
text and changes no old name. Those are other pull requests: placement (PR B), the text (C1 and C2) and the constitution
(PR D, run 4539). This note says:

- what each guard matches now, and the test that goes red when its new spelling is removed (measured);
- which guards deliberately do not learn the names, each with its reason;
- where the build departed from the plan, each by a slug.

No deviation number was allocated, so each departure has a slug, and the coordinator mints its number when it folds this
note into the ledger.

This piece adds no dependence on the coding harness. It widens the product's own guards: its classifier, its session hook,
its deny files and its own scripts' readers.

**The default stays.** The approval classifier still answers `escalate` for a command it does not recognise. That is why
this PR exists. A guard that missed a new spelling would not leave the act unguarded; it would turn `forbidden`, which no
approval can rule, into `escalate`, which a parent or the operator can approve. Every forbidden row now refuses the second
name as it refuses the first.

## The one list

`shared/api.ts#commandNames` names each command by every name it answers to, the old name first. It is a function, not a
const, appended at the file's foot (no line above it moves): `CHILD_DENY_RULES` is built at module load, before a const
declared at the foot would leave its temporal dead zone. The TypeScript guards derive from it (`approvalguard.ts#NAMES`,
`childDenyRules`, `ACCOUNT_DENY_RULES`). The bash and jq copies cannot import it, so the census in
`server/test/rebrand-command-names.test.ts` holds each of them equal to it, site by site, by a stable text anchor and never
by a line number.

## The guards that learned the names

| Guard | Matches now | Red-first test | Class |
|---|---|---|---|
| `approvalguard.ts#CCD_HEAD`, which feeds every `FORBIDDEN_CCD_VERBS` row and `ccd account-pane` | `(?:ccd\|ovd)` | `rebrand-command-names.test.ts` (every SAFETY verb in four head shapes), the corpus rows in `approvalguard.test.ts` | Security boundary (the classifier keeps a child's forbidden act out of approval's reach); a text match |
| `approvalguard.ts`, the update, rollback and rollout row | `(?:ccrc\|overlord)` | the same two | Accident guard |
| `approvalguard.ts`, the account rows (`ACCOUNT_DENY_SUBS`) | `(?:ccrc\|overlord)` | the same two | Accident guard |
| `approvalguard.ts`, the approval-surface row | the client under both names, or `$API` | the same two | Security boundary (a session never rules its own approval) |
| `shared/api.ts#childDenyRules` (the children's deny file) | a rule under each name, the old one first | `ccd-spawn-child-settings.test.ts` (exact list), `rebrand-command-names.test.ts`, `session-hook-ws-add-deny.test.ts` | Second layer (a child runs with permissions bypassed) |
| `shared/api.ts#ACCOUNT_DENY_RULES` | each account rule under both of ccrc's names, the pane under both of ccd's; never a bare `ovd`/`overlord account` rule, never a swap path | `rebrand-command-names.test.ts`, `account-deny.test.ts`, `install-session-hooks.test.ts` | Accident guard |
| `ccd/install-session-hooks.sh`, `_child_deny_json` and `_account_deny_json` (the twins of the two lists above) | `for n in ccd ovd`, `for n in ccrc overlord` | `install-session-hooks.test.ts` and `account-deny.test.ts` (held equal by iteration), the census | As their TypeScript lists |
| `ccd/session-hook.sh`, the child gate's prefilter globs | `*ovd*` and `*overlord*` beside `*ccd*` and `*ccrc*`. Without them `ovd ws-rm` never reached the jq program at all | `session-hook-rebrand-names.test.ts` case 1 | Security boundary |
| `ccd/session-hook.sh`, `APPROVAL_FORBIDDEN_JQ`: `def CCD`, the update row, the account rows, the surface row, and `xmatch`'s name gates | both names in each | `session-hook-rebrand-names.test.ts` cases 1 and 3; `session-hook-approval-deny.test.ts` (its parity over the corpus) | Security boundary |
| `ccd/session-hook.sh`, the quiz rows (`QZP`, the `quiz-record` row) | `(?:ccrc\|overlord)-api`, `(?:ccrc\|overlord)` | `session-hook-rebrand-names.test.ts` case 3 | Accident guard |
| `ccd/session-hook.sh`, `CCD_DOOR_RE` and `CCD_WSADD_RE` | `(ccd\|ovd)` before `pr-admin-merge` and `ws-add` | `session-hook-rebrand-names.test.ts` case 4; the derivation cases in `session-hook-ws-add-deny.test.ts` and `session-hook-merge-deny.test.ts` | Accident guard (D-8979) |
| `ccd/lib/mail-hold.jq`, `mh_acts`, `mh_rawacts` and `mh_ack` | `(?:ccd\|ovd) pr-admin-merge`, `(?:ccrc\|overlord)-api … mail` | `session-hook-rebrand-names.test.ts` case 5 | Accident guard |
| `ccd/ccrc-test`, the shell classifier (its program list, `_tprogram`, `_tcmd_heavy`) | `overlord test -- …` is the wrapper; `overlord-api` is a plain program. Without it the hook would refuse a contained `overlord test` run as bare | `session-hook-rebrand-names.test.ts` case 6 | Accident guard (an allow side) |
| `ccd/history/lib.mjs#isHistoryCommand` | an `overlord history …` read is an echo, as a `ccrc history …` read is | `rebrand-command-names.test.ts` | Provenance, not a refusal |
| `server/test/overlord-skill.test.ts#shellShown` | a skill showing `ovd <verb>` is red, as `ccd <verb>` is | its own new case | Test-side guard |
| `server/test/oss-metadata.test.ts`, the verb and `expose` scans | `` `overlord <verb>` `` in the public docs is checked as `` `ccrc <verb>` `` is | its own new case | Test-side guard |
| The fixtures: `account-deny/must-allow.json` (+90 rows) and the guard corpus (+17 rows) | the swap, prefer, ls, caps and roster forms under the new names stay open, in every head form the old rows use; the forbidden forms under the new names are refused | `account-deny.test.ts` and `session-hook-account-deny.test.ts` iterate the first; `approvalguard.test.ts` and `session-hook-approval-deny.test.ts` the second | Test data. The must-allow rows went in first, so an over-match on account switching is a red row |

### Mutation rows

Each mutation took the new spelling out of one site, ran the named suites alone through the fleet wrapper, and was restored
exactly. Restored, every suite was green again. Rows a to g were measured on the hook test by its author, a subagent on
Sonnet.

| Mutation | Red |
|---|---|
| (a) the child prefilter's `*ovd*` and `*overlord*` dropped | `session-hook-rebrand-names` 1 (case 1: six new-name rows) |
| (b) the hook's `def CCD` back to `ccd` | `session-hook-rebrand-names` 2 (cases 1 and 3) |
| (c) the hook's account row back to `ccrc` | `session-hook-rebrand-names` 2 (cases 1 and 3) |
| (d) the hook's `def QZP` back to the old client name | `session-hook-rebrand-names` 1 (case 3) |
| (e) `CCD_WSADD_RE` back to `ccd` | `session-hook-rebrand-names` 1 (case 4) |
| (f) `mh_ack` back to the old client name | `session-hook-rebrand-names` 1 (case 5); `mh_acts` and `mh_rawacts` each red the same case's matching path |
| (g) `ccd/ccrc-test`'s `_tprogram` arm without `overlord` | `session-hook-rebrand-names` 1 (case 6); the `_tcmd_heavy` arm reds its wrapped row |
| M1 `commandNames('ccd')` without `ovd` | `rebrand-command-names` 6, `approvalguard` 6, `ccd-spawn-child-settings` 3 |
| M2 `commandNames('ccrc')` without `overlord` | `rebrand-command-names` 8, `approvalguard` 5, `oss-metadata` 1, `account-deny` 1 |
| M3 `commandNames('ccrc-api')` without `overlord-api` | `rebrand-command-names` 2, `approvalguard` 2 |
| M4 the classifier's `CCD_HEAD` back to a literal `ccd` | `rebrand-command-names` 2, `approvalguard` 6 |
| M5 and M6, together: the surface row back to the old client name, and the installer's child heads without `ovd` | `rebrand-command-names` 2 (one each), `approvalguard` 2 (M5), `install-session-hooks` 4 and `ccd-spawn-child-settings` 1 (M6) |
| M7 the installer's account rules without `overlord` | `rebrand-command-names` 1, `account-deny` 1, `install-session-hooks` 1 |
| M8 `isHistoryCommand` without `overlord` | `rebrand-command-names` 2 |
| M9 `shellShown` back to `ccd` alone | `overlord-skill` 1 |

## The guards that do not learn the names, and why

| Where | Why not |
|---|---|
| The agent's exec whitelist (`agent/src/whitelist.ts#EXEC_COMMANDS`, `['tmux','ccd']`) | A security boundary, the one control between the console and the fleet shell. The server composes `ccd`, which keeps working; a second grantable name would widen it for nothing |
| The server's composition (`resolveSpawnCmd`, `wireCmd`, `cfg.ccdBin`, `timeoutMsFor`, `CcdArgv`, `UPDATE_LAUNCHER_PARTS`) | They compose the old name, which stays. Nothing to learn |
| The registry-path row and every `~/.ccrc` path (the classifier's registry row and `PATH_FORBIDDEN`; the hook's `PATHF`, `TRUST`, `ASEC`, `ARF`, `APSEC` and `*.ccrc*` globs; the account deny's Read and Edit rules) | They name a folder, not a command. The folder moves in phase 4, and design rule 3 teaches these rules the new folder then, before the move |
| The unit row's tail (`claude-session@\|ccrc\|tmux` after `systemctl`, `kill` and the like) | It names units and the tmux scope, which phase 4 renames |
| The helpers (`ccd-account-auth`, `ccrc-quiz-record`, `ccrc-test` and every timer helper named `ccd-*` or `ccrc-*`) | A helper keeps its name until phase 4 renames it with its unit; its row matches the helper's own name |
| The server's parsers of `ccd` output (`^ccd: …`, `usage: ccd …`, `ccd-refusal:`) in `workspaceTitle.ts`, `archiveDoor.ts`, `archivedExpiry.ts`, `childReclaim.ts`, `staleArchive.ts`, `swapguard.ts` and `shared/ccd-refusal.ts` | They read the output of the binary the server runs as `ccd`. The body never learns the name it was called by (its `$0` is always the body), so that output stays byte for byte |
| The `ccrc-mail:` nudge head and the `ccrc history archive entry.` steer line | Markers a program matches, not commands |
| `WRITING_FORMS`, `_ccrc_operator_only`, the prune and build rows, `UPRE`, and the peers and claims readers | They key on a verb, an environment variable or a path, never on the command's name |
| The reasons the hook and the classifier print (`ccd ws-rm`, `ccrc update, rollback or rollout` and the rest) | Labels of the act, shared by both names, and the hook's and the classifier's one vocabulary. A refusal of `ovd ws-rm` reads "this call runs `ccd ws-rm`", which names the same act; the reasons move with the text in C1 |

## Departures

- **`replay-spellings-after-placement`.** The plan listed the history replay driver's allow list
  (`deploy/history-replay.mjs#allowedToolSpellings`) as G14. It is not a guard but an allow list, and each spelling there
  drives a live probe job (`spelling-N`) that asks Claude Code's matcher to run that spelling. An `overlord history`
  spelling can only be probed once `overlord` exists, so it joins C1, after placement.
- **`offered-commands-flip-with-placement`.** The plan's G17, the console's offered-commands guard
  (`server/test/single-definition/offered-commands.test.ts`, `NEW_NAME_IS_A_COMMAND`), already reads the new product name
  since phase 2. Its flip, its three red cases turning clean and the unshaped `overlord <verb>` case carried from phase 2
  are the placement's own switch, so they land in PR B with the command they describe.
- **`census-reads-no-server-source`.** The first census also read `approvalguard.ts` as text, and the literal-pin ratchet
  (`single-definition/advance-switches.test.ts`, ARCH-06) refused a new literal pin over `server/src`. That check was
  dropped: the classifier imports `commandNames`, and the behaviour cases prove every name it lists is refused.
- **`must-allow-twins-one-per-form`.** The must-allow file had 291 rows. Rather than double them (each row runs the hook
  three times), the twins are one row per head form and verb (bare, env-prefixed, chained, `bash -c`, path-qualified,
  `$HOME` and absolute paths, a variable program, the detached swap), 90 rows.
- **`api-key-not-a-kebab-word`.** The first push's fast run found two defects the local runs had not reached. The first
  was a quoted `'ccrc-api'` in `server/src/coord/approvalguard.ts`, which the rejection-table census
  (`mail-routes.test.ts`) reads as an undeclared refusal code. The fix: `commandNames` takes the key `api` for the box
  client. The second was a timed `bash` spawn in the new hook test outside `spawnSyncGroup`, refused by
  `spawn-group-pin.test.ts`. Both are fixed in the same round.
- **Conflict with #3913, by peer packet.** #3913's session held the hook, the installer, `shared/api.ts` and the
  must-allow file. It answered yes to the unified diff before any edit. It measured that every hunk applies to its tip but
  the must-allow file's tail, which both pull requests append to; whichever lands second keeps both row sets and one
  closing bracket.

## Hook refusals met while building

Three of this session's own shell commands were refused by the session hook's forbidden arm. Each was a read, not the
act, and its text named a guarded verb: a smoke test of the hook's jq program, a look at the guard corpus, and a search
pattern. Each was redone once with the words moved into a script file, as the brief allows.
