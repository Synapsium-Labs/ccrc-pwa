# The rebrand to Overlord: one name, one mark, and the commands with it

**Spec** · 2026-11-29 · Status: Approved (operator, 2026-11-29) · Owner: the repository owner · Linear: none · Related: `docs/design/briefs/2026-11-11-overlord-brand.md`, `ui/src/primitives/wordmark.tsx`, `shared/face.ts`

## In short

The product is renamed from ccrc to Overlord. The operator decided the name, the wordmark `> Overlord_`, its weight
and timings, the lockup, the dark lord as the default character, that the icons stay as they are, the names "The
Overlord" and "the Throne Room", and that the commands rename too. Everything else in this design is the
coordinator's call and is labelled so: the exact command names, how long the old names keep working, where the
settings folder goes, and the order of the work. The rename lands in five phases, each one wave a worker can build
and a reviewer can check. The first phase is what a person sees (the character, the wordmark, the lockup, the app's
name), and it lands only after the operator has looked at it on a phone and a desktop. No old command name stops
working in this design. The repository rename, any domain and any package registry name are outward-facing, and
the operator confirms each before it happens. The operator approved this design as written on 2026-11-29, with the
command names `overlord`, `ovd` and `overlord-api` and the repository renamed to `Synapsium-Labs/overlord` in phase 5.
On 2026-12-04 the operator ruled that the full product name is "Overlord ADE", and that it appears in one place only,
the README's title on GitHub: the README's prose, every other doc, the app's name and title, the wordmark and the logo
all say "Overlord" (section 4.1).

## 1. Context

This section says why the rename exists and what was already in the tree when it was designed.

**The ask.** On 2026-11-25 the operator asked, as the last task of the Overlord programme, to rename and rebrand
the product as Overlord, "the application, the repository, etc.", and to brainstorm the logo. The brainstorm ran
from 2026-11-25 to 2026-11-29, one question at a time, with a mockup board for the visual choices. The board itself
is not part of this design.

**The message.** In the operator's words, Overlord is "the ultimate tool for an agentic solo developer". The brand
must also stay acceptable to a larger organisation: cool, geeky and different for a solo developer, and sober
enough for a company's room.

**What the tree already has.** Measured on `main` on 2026-11-29:

| What | Where | State today |
|---|---|---|
| The characters | `shared/face.ts#CHARACTERS` | `orb` and `dark-lord`, fourteen moods each |
| The default character | `shared/face.ts#DEFAULT_CHARACTER` | `orb` |
| The dark lord's art | `docs/design/overlord/svg/dark-lord-*.svg`, built by `ui/design/make-characters.mjs` | All fourteen moods drawn |
| The wordmark | `ui/src/primitives/wordmark.tsx#Wordmark` | Two arms: `❯ ccrc` in every bar, and `overlord_` (lower case, weight 800, typed in 1.2 s, cursor blinking at 1 s) on the splash screen |
| The live face in the bars | `pwa/src/face/FaceMark.tsx` | Drawn beside the wordmark in both skins |
| The app's name | `pwa/vite.config.ts` (manifest) and `pwa/index.html` (`<title>`) | `ccrc` |
| The icons | `pwa/public/icons/` | The Orb on a near-black tile |
| The top-level session's home | `pwa/src/overlord/OverlordPlace.tsx` | Called "the place" in code |
| The release source | `ccd/ccrc` and `install.sh` (`CCRC_RELEASE_OWNER`, `CCRC_RELEASE_REPO`) | Held equal by `server/test/ccrc-update-kept.test.ts` |
| The provenance check | `deploy/verify-provenance.mjs` | Accepts exactly two workflow identities, each built from owner and repository name |

**The name is taken elsewhere, and stays.** On the public npm registry the bare names `overlord` and
`overlord-cli` belong to other, unrelated projects (measured 2026-11-26). The operator knew this and ruled that the
name stays. So any package name this product ever publishes is picked from free names, and the product sets itself
apart in its wording, not by its name.

## 2. The brand

This section describes what a person sees: the wordmark, the lockup, the character and the icons.

```mermaid
flowchart TD
  B["The brand: Overlord"] --> W["Wordmark: > Overlord_"]
  B --> C["Character: the dark lord, by default"]
  B --> I["Icons: unchanged"]
  W --> L["Lockup L1: the character beside the word"]
  C --> L
  L --> S["Sign-in and splash: typed, cursor blinks"]
  L --> R["App bars: still, cursor holds"]
  I --> T["Browser tab and installed app icon"]
```
*Figure 1. The brand's pieces. The wordmark and the character meet in the lockup; the icons stand apart and do not change.*

### 2.1 The wordmark

The wordmark is `> Overlord_`, the operator's choice W1. Its rules:

| Part | Rule | Decided by |
|---|---|---|
| The prompt | A plain ASCII `>`, drawn by Geist Mono, in the accent colour | Operator (W1) |
| The word | `Overlord`, capital O, Geist Mono at weight 800, in the primary ink | Operator (W1) |
| The gap | 0.4em between the prompt and the word, a box gap and not a text space, so it never wraps | Coordinator's call |
| The cursor | An `_` in the accent colour, against the last letter with no gap | Operator (W1) |
| Typing | The word types in over 1.2 s, eight stepped frames, once | Operator (T2) |
| The prompt while typing | The `>` shows from the first frame; only the word types | Coordinator's call |
| Blink | When typing ends, the cursor blinks once a second, a hard cut | Operator (B2) |
| Where it blinks | On the sign-in screen and the splash screen only; in the app's bars the word is whole and the cursor holds still | Coordinator's call |
| Reduced motion | The word shows whole and the cursor holds still, everywhere | Coordinator's call |
| Accessible text | "Overlord"; the prompt and the cursor are hidden from screen readers | Coordinator's call |

The `ccrc` arm and the lower-case `overlord_` arm retire. `Wordmark` keeps one arm, so every bar and screen draws
the same mark (coordinator's call; it follows the primitive's own "one primitive" rule).

```mermaid
flowchart LR
  O["Screen opens"] --> M{"Reduced motion?"}
  M -- "yes" --> W["Word whole, cursor still"]
  M -- "no" --> P{"Sign-in or splash?"}
  P -- "no, an app bar" --> W
  P -- "yes" --> T["The prompt shows, the word types in 1.2 s"]
  T --> K["Cursor blinks every 1 s"]
```
*Figure 2. When the wordmark moves. Only the sign-in and splash screens type and blink; every other place, and every reduced-motion setting, shows it still.*

### 2.2 The lockup

The lockup is L1: the bare character beside the word, with no tile behind it (operator). The rest is the
coordinator's call, from the mockup board:

- The character stands to the left of the word.
- The character is 1.6 times the type size (32 px beside 20 px, 64 px beside 40 px), so it lands on whole pixels at
  the art's scales of 1, 2 and 4.
- The character's centre sits on the midline of the word's capitals, snapped to a whole pixel.
- In the bars the lockup's character is the `FaceMark` that is there today, which already wears the console's
  mood. There is one mark, not a second, static one beside it.
- On a ground the product does not control (a slide, a page elsewhere), the icon tile stands beside the word
  instead (the board's L2).

### 2.3 The character

The default character becomes the dark lord (operator, 2026-11-29). The change is one constant,
`shared/face.ts#DEFAULT_CHARACTER`, from `orb` to `dark-lord`. Both the console (`pwa/src/lib/character.ts`) and the
server's stored-choice read (`server/src/coord/store.ts`) take the default from it.

A person's stored choice is never overwritten. Only someone who never chose sees the change (coordinator's call).
The Orb stays a choice in Settings.

### 2.4 The icons

The browser tab icon and the installed app icon in `pwa/public/icons/` stay exactly as they are today (operator,
2026-11-29). Only the in-app character and the lockup change.

### 2.5 Two registers, one brand

One name and one mark serve two registers (operator, 2026-11-26). The geeky one is `> Overlord_`, with the prompt,
the cursor and the typing. The plain one is the word "Overlord" in Geist with the same mark and no animation, for
settings where a larger organisation reads it. Theme words stay few: "The Overlord" and "the Throne Room". Every
functional word stays plain (sessions, runs, coordinators), which is what keeps the brand acceptable in a company's
room (coordinator's call).

## 3. The names inside the product

This section says what the top-level session and its screen are called.

| Thing | Name | Decided by |
|---|---|---|
| The product | Overlord | Operator |
| The designated top-level session | The Overlord, with a capital T and a capital O wherever it is named | Operator |
| Its home screen (`OverlordPlace` in code) | The Throne Room | Operator |
| "the" before the Throne Room | Lower case inside a sentence ("the Throne Room") | Coordinator's call |

The console's words do not all follow the rule yet ("Start the Overlord" becomes "Start The Overlord"), so phase 1
sweeps the console's words for it. Screens that say "the place" today say "the Throne Room". Code identifiers such as
`OverlordPlace` keep their names (section 4.3).

## 4. What the rename reaches

This section lists every surface the rename touches, the names proposed for what people type, and what stays.

### 4.1 The surfaces

| Surface | What changes | Phase | Decided by |
|---|---|---|---|
| The app's name and title | Manifest `name` and `short_name`, and `<title>`, become "Overlord"; the manifest's `start_url` and `scope` stay, so an installed app stays the same app | 1 | Operator (rename); coordinator (how) |
| The app's description | The manifest description carries the message, "the ultimate tool for an agentic solo developer" | 1 | Coordinator's call |
| The wordmark and lockup in the app | Section 2 | 1 | Operator |
| The default character | Section 2.3 | 1 | Operator |
| The icons | Nothing | none | Operator |
| The README and docs | Product prose says Overlord; command names change in docs in the same phase as the commands, so a doc never names a command that does not exist yet | 2 and 3 | Operator (rename); coordinator (order) |
| The README's title | The title, and only the title, carries the full product name: `# Overlord ADE`. The README's prose, every other doc, the manifest's name and `<title>`, the wordmark and the logo keep "Overlord"; a test refuses the full name in shipped source and on any other README line | After 3 (the operator's ruling of 2026-12-04) | Operator (the name); coordinator (the test) |
| History | Merged PRs, old plans, old specs and ledger entries stay as written; they were true when written | none | Coordinator's call |
| The commands | Section 4.2 | 3 | Operator (rename); coordinator (names) |
| The install and update tooling | Places the new names beside the old ones, then moves the settings folder | 3 and 4 | Coordinator's call |
| The settings folder | Section 4.2 | 4 | Coordinator's call |
| The `@ccrc/ui` package | Becomes `@overlord/ui`; it is private and never published, so no registry scope is needed | 2 | Coordinator's call |
| The skills (`ccrc-coordinator` and the rest) | Keep their names for now: every brief and every running session invokes them by name | Later | Coordinator's call |
| The repository | `Synapsium-Labs/ccrc-pwa` to a new name, proposed `Synapsium-Labs/overlord`; brought forward ahead of phase 4 (section 6.1) | 5, before 4 | The operator confirms before the act |
| A domain | None is proposed here | none | The operator confirms before any act |
| A package registry name | None is published in this design (see Later) | Later | The operator confirms before any act |

### 4.2 The commands and folders

The operator ruled that the commands rename too ("Commands should rename too", 2026-11-26). Every name below is
the coordinator's proposal.

| Today | Proposed | Who types it | During the transition | Decided by |
|---|---|---|---|---|
| `ccrc` | `overlord` | The operator | `ccrc` keeps working, as a second name for the same file | Operator (rename); coordinator (name) |
| `ccd` | `ovd` | Sessions, the operator, the agent | `ccd` keeps working, the same way | Coordinator's call |
| `ccrc-api` | `overlord-api` | Every skill | `ccrc-api` keeps working, the same way | Coordinator's call |
| `ccrc <sub>`, `ccd <verb>` | The same subcommands and verbs under the new names | Everyone | Unchanged | Coordinator's call |
| Helpers run by timers (`ccd-*`, `ccrc-*`) | `ovd-*` and `overlord-*`, renamed with their units | Nobody types them | Old names removed with their old units | Coordinator's call |
| `ccrc.service`, `ccrc-agent.service` | `overlord.service`, `overlord-agent.service` | The operator reads them | The updater stops the old unit and starts the new | Coordinator's call |
| `ccrc-*.timer`, `ccd-*.timer` | `overlord-*.timer`, `ovd-*.timer` | The operator reads them | The same | Coordinator's call |
| `claude-session@.service` | Unchanged | Nobody | It names Claude Code, and the session units are never touched out of band | Coordinator's call |
| `~/.ccrc` | `~/.overlord` | The operator reads it | `~/.ccrc` stays, as a link to the new folder | Coordinator's call |
| `~/ccrc`, `~/ccrc-versions`, `~/ccrc-backups` | `~/overlord`, `~/overlord-versions`, `~/overlord-backups` | The operator reads them | Each old name stays, as a link | Coordinator's call |
| `~/.cc-sessions`, `~/.cc-limits`, `~/.cc-secrets` | Unchanged | Nobody | They name Claude Code's sessions and limits, not the product | Coordinator's call |
| `CCRC_*` environment names | Unchanged in this design | The operator, in env files | A second spelling of every switch would double every reader | Coordinator's call |

`ovd` was chosen over the other options because sessions and the operator type it many times a day:

| Option for `ccd` | For | Against | Status |
|---|---|---|---|
| `ovd` | Three letters, like `ccd`; reads as The Overlord's daemon | A new short word to learn | Proposed |
| `overlordd` | Plainly part of the family | Long, and easy to mistype as `overlord` | Rejected |
| `overlord session …` | One command for everything | Folds two programs with two owners into one; every verb and guard changes shape | Rejected |

### 4.3 What does not change

Code identifiers nobody types keep their names, unless a reader sees them (coordinator's call). So symbols such as
`OverlordPlace`, `CcdArgv` and `CcrcConfig`, the tables in `coord.db`, the wire's fields and `FLEET_PROTO` stay as
they are. A word a person reads on a screen, in a doctor line or in a doc changes; a word only code reads does not.

## 5. How the old names keep working

This section explains the transition: new names arrive first, every guard learns them first, and no old name stops
working inside this design.

```mermaid
flowchart LR
  A["overlord"] --> F["The one installed file"]
  B["ccrc"] --> F
  C["ovd"] --> G["The one installed launcher pair"]
  D["ccd"] --> G
  E["overlord-api"] --> H["The one installed client"]
  X["ccrc-api"] --> H
```
*Figure 3. Two names, one file. Each old name and its new name reach the same installed file, so no behaviour can differ between them.*

The rules (all the coordinator's calls):

1. **Both names reach one file.** The new name is placed as a second name for the installed file, never as a copy.
   For `ccd`, which is a pair (a launcher on the path and a body under `~/.local/libexec/`), both names reach the
   same pair, and the plan measures whether the launcher reads its own name before choosing how.
2. **Every guard learns the new names before they are placed.** The guards that stop a session running a forbidden
   act match on the command's name: `server/src/coord/approvalguard.ts#FORBIDDEN_CCD_VERBS`, the session hook's
   forbidden patterns in `ccd/session-hook.sh` (`APPROVAL_FORBIDDEN_JQ`), `shared/api.ts#ACCOUNT_DENY_RULES` and
   `shared/api.ts#childDenyRules`. If `ovd` arrived before them, `ovd ws-rm` would slip past every one. So the phase that places a new name first teaches each guard that name, with a test that goes red when the
   new spelling is removed.
3. **Every guarded path learns the new folder first.** The deny rules name paths under `~/.ccrc`. Once
   `~/.overlord` exists, a read through it would pass a rule that names only the old path. So both spellings are in
   every rule before the folder moves.
4. **The installer never overwrites a file it did not place.** A box may already have an unrelated `overlord` or
   `ovd` in `~/.local/bin`. The installer refuses and says so, rather than replace it.
5. **The old names stay until the operator says otherwise.** Removing them is not in this design. When it comes,
   doctor first counts every unit, hook, skill, settings file and session prompt on a box that still names an old
   command, and the removal waits for zero.

## 6. The rollout

This section gives the order. Each phase is one wave: a worker builds it, a reviewer checks it, and a running box
gains something when it merges.

```mermaid
flowchart TD
  P1["Phase 1: in-app brand<br/>character, wordmark, lockup, app name, the Throne Room"] --> V{"The operator looks<br/>on a phone and a desktop"}
  V -- "not yet right" --> P1
  V -- "right" --> P2["Phase 2: README, docs, the ui package"]
  P2 --> P3["Phase 3: new command names beside the old,<br/>guards first"]
  P2 --> R["Rename made safe: every box's verifier<br/>and catalogue know both names"]
  R --> Q{"On stable and on every box,<br/>and the operator says rename"}
  Q -- "yes" --> P5["Phase 5: the repository rename,<br/>then the flip"]
  Q -- "not yet" --> W["Wait; nothing breaks"]
  P5 --> P4["Phase 4: units and the settings folder move,<br/>old paths left as links"]
  P3 -. "on stable for a release" .-> P4
```
*Figure 4. The rollout, as amended on 2026-12-03. Phase 1 loops until the operator accepts what they see; the
repository rename now comes before phase 4, and happens only on the operator's word. The rename made safe does not
wait for phase 3, and phase 3 is not a precondition of the rename. The dotted edge from phase 3 to phase 4 marks
the phase 4 rule stated below the table: phase 4 starts only once phase 3 has been on stable for a release.*

| Phase | What it builds | What a running box gains at its merge | Gate |
|---|---|---|---|
| 1. In-app brand | `DEFAULT_CHARACTER` set to the dark lord; one `Wordmark` arm, `> Overlord_`; the lockup in the bars, the splash and the sign-in screen; the manifest and title; "the Throne Room" in the console's words | The next page load shows the new mark and name, and the dark lord for anyone who never chose | The operator's visual acceptance (section 7) |
| 2. Docs | README and docs prose say Overlord and carry the message; `@ccrc/ui` becomes `@overlord/ui` | Nothing on the box; the docs read as one product | Review |
| 3. Commands | Guards learn the new names; `overlord`, `ovd` and `overlord-api` placed beside the old; skills, briefs, doctor lines and docs use the new names | The operator can type `overlord`; every old name still works | Review, and every guard's red-first test |
| 4. Folders and units | The updater renames the units and moves `~/.ccrc`, `~/ccrc`, `~/ccrc-versions` and `~/ccrc-backups`, leaving each old path as a link | `systemctl` and the folders read as Overlord; every old path still works | Review, and a rollback test (section 8) |
| 5. Repository | The repository's name, then the flip: the release source pair in `ccd/ccrc` and `install.sh` names the new repository, and the old name stays accepted. It builds on the rename made safe, a wave of its own before this phase (figure 4; section 6.1 step 1), in which the provenance verifier accepts the release workflows of both names and the release catalogue asks the other name when the first answers with a redirect | A box keeps updating across the rename; after the flip, links and release downloads name the new repository | The operator's word, and the rename-made-safe build on stable and on every box first (section 6.1) |

Phases 3 and 4 move the fleet in the usual order, fleet box first. Phase 4 starts only after phase 3 has been on the
stable channel for at least one release, so a rollback from phase 4 lands on a build that already knows both names
(coordinator's call).

### 6.1 The rename comes before phase 4 (amended 2026-12-03)

This section records why the repository rename moved ahead of phase 4, and what has to hold before the operator
says the word. The operator ruled it on 2026-12-03 (item 895): bring the GitHub rename forward, build the piece that
lets every box keep updating across it now, and rename once that piece is on every box.

What blocked a rename was the update path, not the download. A release workflow signs its release under the
repository's name as it is when the job runs, and every box's provenance verifier accepted exactly two workflow
identities built from one name. After a rename every new release carries the new name, so a box on the older build
would refuse every update. GitHub redirects the old release links, so the download itself keeps working. The
console's release catalogue had the same shape: it asks the GitHub API under the source name and never follows a
redirect, so after a rename it would stop seeing releases.

| Step | What happens | Who | Gate |
|---|---|---|---|
| 1. Rename made safe (before phase 5) | The verifier accepts the same two exact identities for each of the two names, four in all, never a pattern; `ccd/ccrc` passes the other name beside the release source, and `install.sh` spells the same line; the catalogue asks the other name when the first answers a redirect | This wave (rebrand-rename-ready) | Review, and red-first tests for both names, a third repository, another workflow and a wildcard |
| 2. Everywhere | The step 1 build is promoted to stable and moved onto every box. The test box's installed tools tree counts as a box: its sync verifies with the verifier of the tree it has installed | The operator's usual promotion and the fleet move | Every box reports the step 1 build, measured: the console's per-node inventory (`GET /api/updates`) shows each node's measured stamp at or above the step 1 tag, or `ccrc version` on each box says so; the test box's tools tree has synced once at or above that tag (its own release line); and no box's `ccrc.env` sets `CCRC_RELEASE_OWNER` and `CCRC_RELEASE_REPO` to the old name (it names one repository and carries no other name, and the server reads it only at start: drop it on the server box and restart the server, or drop it before the step 2 move, whose install restarts the server) |
| 3. The rename (phase 5) | `Synapsium-Labs/ccrc-pwa` becomes `Synapsium-Labs/overlord` | The operator | Every node's default rollback target is at or above the step 1 tag, or there is none. Read each node's row in `GET /api/updates` just before the operator's word is asked; a row passes only when all three hold: (1) its running tag, `current.version`, is at or above the step 1 tag; (2) `previousRead` is `absent` (a bare rollback refuses, so there is nothing to cross), or `measured` with `previousVersion` at or above the step 1 tag; (3) the row is reachable and current: `reachable` is true, and `measuredAt` is recent and comes after the node's last move. A row fails when its running tag is below the step 1 tag or cannot be read, when `previousRead` is `unmeasured` or is `measured` below the step 1 tag, or when the node is unreachable or its row is stale. The console shows that value as the node's Roll back target when it is below the running tag. Without the console, the same read is line 1 of the box's `~/.ccrc/previous` against the tag `ccrc version` prints. A line 1 of `untagged` reads as `absent` (a bare rollback refuses it), as does a missing or garbled file; a file that cannot be read fails. A node that fails takes one update to a release newer than the one it runs, then is read again: an update to the tag it already runs, or a `--force` reinstall of it, keeps the previous build and so passes nothing. Then the operator's word |
| 4. The flip (phase 5) | The release source becomes the new name, and the old name becomes the other name, still accepted, so an older release fetched on a rollback still verifies | The ticket rebrand-rename-flip | Review |
| 5. Phase 4 | The units and folders move, as section 6 says | Phase 4's wave | As section 6 |

Between steps 3 and 4 updates, downloads and the catalogue keep working: updates verify under either name, downloads
follow GitHub's redirect, and the catalogue, after one redirected request per server start, asks the new name. The
wave's note lists what does not: an env override naming the old name (removed at the step 2 gate), the README's
attestation line, and ccd's GraphQL reads (unmeasured). That census of every other place that names the repository,
with what a rename does to each, is in `docs/superpowers/programs/overlord/rebrand-rename-ready.md`.

After step 3, never roll a box below the step 1 build; one that is stops updating until it is flipped forward to a
kept newer tree or reinstalled. Both default rollbacks cross that floor for a box whose last move was step 2's: a bare
`ccrc rollback` and the console's Roll back with no target each go to the box's previous build, which is from before
step 1. A rollback with `--to` does not move that previous-build record: a later bare `ccrc rollback`, and the console's
Roll back with no target, still go to the same pre-step-1 build, so the default rollback stays below the step 1 build
until a later update to a newer release moves the record. The step 3 gate closes that window before the rename: it
is closed once every node reads as the gate says.

## 7. Visual acceptance

The operator named what would make them wince: "If it doesn't look great, animations are too short or too long, bad
screen fit, bad alignment etc." (2026-11-28). So the failure to fear is visual craft, not naming. This section turns
that into a gate (the gate is the coordinator's call).

| Check | Rule |
|---|---|
| Looks great | The operator looks at the real build, not a mockup, on a phone and on a desktop, before phase 1 merges. Nothing visual lands on the coordinator's eye alone. |
| Animation length | Typing 1.2 s, blink 1 s, as decided; the review measures the computed durations in the build, not the source |
| Screen fit | No overflow and no wrap at 320, 390, 768 and 1280 px wide, in both skins, light and dark |
| Alignment | The character's centre on the capitals' midline, on whole pixels, at every size the lockup is drawn |
| Reduced motion | The word whole and the cursor still, everywhere |
| An installed app | The installed app keeps its icon and stays the same app; its name on the home screen is checked on each platform, because some platforms only take a new name from a fresh install |

## 8. Risks

This section lists what could go wrong and what each phase does about it.

| Risk | What could happen | What the design does |
|---|---|---|
| The live fleet names the old commands | Units, hooks, skills, settings files and every running session's habits say `ccd`, `ccrc` and `ccrc-api`; removing one would break them mid-turn | No old name stops working in this design (section 5) |
| A guard knows only the old name | A forbidden act runs under the new name with nothing refusing it | Guards learn the new names before they are placed, red-first (section 5, rule 2) |
| A deny rule knows only the old folder | A protected file is read through `~/.overlord` | Both spellings in every rule before the move (section 5, rule 3) |
| A name already on the box | Placing `overlord` overwrites another tool's file | The installer refuses a file it did not place (section 5, rule 4) |
| The folder move leaves a gap | A session's hook or a timer reads `~/.ccrc` at the instant it is absent | The move leaves no instant without the old path; the plan measures how on Linux and on macOS, and the move refuses rather than leave a gap |
| A rollback across the unit rename | An older build installs `ccrc.service` while `overlord.service` stands, and two servers want the same port | The rollback removes the newer unit names; a test proves an older build comes up with exactly one server |
| The repository rename and downloads | GitHub redirects the old repository's URLs, but a redirect is not a guarantee, and it ends if anyone creates a repository under the old name | Downloads lean on the redirect only between the rename and the flip (section 6.1, steps 3 and 4); the flip names the new repository in every release URL; the old name is never reused |
| The repository rename and provenance | `deploy/verify-provenance.mjs` accepts identities built from the repository's name. New releases carry the new name, old releases the old one. A box that knows only one name refuses the other | The check accepts both names, in a build that every box runs before phase 5 |
| The old name re-created between the rename and the flip | The verifier still accepts releases signed under the old name, and the release URLs still name it, so a repository re-created under that name could sign and serve a release | Only the owner organisation can create a repository under its own name; the flip follows the rename soon after; pinning the repository's numeric id in the check is the follow-up ticket rename-repo-id-pin |
| Tests and censuses pin the old names | The single-definition scans, the install census, the skill clause pins, `ccrc-update-kept.test.ts` and others go red | Each phase changes the pins that read the names it changes, in the same PR; no pin is deleted to make a phase green |
| An installed app's name | Some platforms keep the old name on the home screen until the app is reinstalled | Checked in section 7; the app's identity (`start_url`, `scope`) never changes |

## Words used here

| Word | Meaning |
|---|---|
| Wordmark | The product's name drawn as type: `> Overlord_` |
| The prompt | The `>` before the word |
| The cursor | The `_` after the word |
| Lockup | The character and the wordmark set together as one unit |
| Character | The pixel-art figure the console shows, wearing a mood: the dark lord or the Orb |
| The Overlord | The designated top-level session |
| The Throne Room | The Overlord's home screen in the console |
| Register | The tone the brand takes in a setting: geeky, or plain |
| Alias | An old command name that reaches the same installed file as its new name |

## Where things stand

### Agreed

- The product is named Overlord, and the name stays although the bare npm names `overlord` and `overlord-cli` are
  taken by unrelated projects; any published package takes a free name (operator, 2026-11-26).
- The message: "the ultimate tool for an agentic solo developer"; one brand, which stays acceptable to a larger
  organisation, in two registers with one name and one mark (operator, 2026-11-26).
- The wordmark `> Overlord_`: W1, the plain `>` drawn by Geist Mono, at weight 800; typing T2, 1.2 s; cursor blink
  B2, 1 s; lockup L1, the character beside the word (operator, 2026-11-29).
- The default character becomes the dark lord (operator, 2026-11-29).
- The browser tab icon and the installed app icon stay exactly as they are today; only the in-app character and the
  lockup change (operator, 2026-11-29).
- The designated top-level session is named The Overlord, with a capital T and a capital O; its home screen is the Throne Room
  (operator, 2026-11-26).
- The commands rename too (operator, 2026-11-26).
- What would make the operator wince: if it does not look great, animations too short or too long, bad screen fit,
  bad alignment (operator, 2026-11-28).
- The design as written, with the command names `overlord`, `ovd` and `overlord-api` (operator, 2026-11-29).
- The repository is renamed to `Synapsium-Labs/overlord` (operator, 2026-11-29). The act itself waits for the
  operator's word.
- The rename comes before phase 4 (operator, 2026-12-03, item 895), amending the order of 2026-11-29, which put it
  after phase 4 was on every box. It is gated on the rename-made-safe build being on stable and on every box, and on
  the operator's word; the flip follows it, and phase 4 follows the flip (section 6.1).
- The README and vision docs keep their fleet and team wording beside the new message: the operator approved the
  design as written and did not ask for that wording to give way (coordinator's call, 2026-11-29).
- The coordinator's calls, which the operator approved with the design: the cursor blinks on the sign-in and
  splash screens only and holds still in the bars; reduced motion shows the word whole and the cursor still; the
  lockup's geometry (section 2.2); a stored character choice is never overwritten; the command and folder names
  (section 4.2); old names kept as second names for the same file, with no removal in this design; guards first;
  the five phases, in the order amended on 2026-12-03; the visual acceptance gate.

### Waiting on you

- **The go for the repository rename.** Asked once, when the rename-made-safe build is on stable and on every box
  and every node's default rollback target is at or above the step 1 tag, or there is none, as section 6.1 step 3 reads it.
- **The light theme's eye.** In the light theme the bare character's eye inverts: a dark eye with a pale pupil. It
  was found on the Orb, and the dark lord is checked in phase 1. The coordinator proposes a white eye in both
  themes, as the icon tile has; you judge it on the phase 1 build.
- **Phase 1's look.** You look at the real build on a phone and a desktop before it merges (section 7).

### Later

- **npm as a front door.** Once releases are public, a small package under a free name whose command fetches the
  attested release and hands over to the existing installer and updater. It is not a second release channel and not
  a global install of the tree, because the box's tree is a link to a kept version, which is what makes a rollback
  a flip. Brought back when you want public distribution; the package name is yours to confirm.
- **Removing the old command names and folder links.** Brought back when doctor counts no reference to an old name
  on any box, and only on your word.
- **Renaming the skills.** Brought back with the alias removal, since every brief invokes the skills by name.
- **A second outfit for the character** in the plain register, as new pixel art through
  `ui/design/make-characters.mjs`. Brought back after phase 1, on a mockup board of its own.
- **The `CCRC_*` environment names.** Brought back only if a reader is confused by them.

---

*Written by Claude for the repository owner. Diagrams are Mermaid text; the Copy Mermaid button on the docserver or the spec viewer copies the source, which pastes into Lucid as editable shapes.*
