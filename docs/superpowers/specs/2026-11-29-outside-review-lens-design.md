# Outside review lens: a second model reads each review, through a CLI the owner installed

**Spec** · 2026-11-29 · Status: Approved 2026-11-29, amended 2026-12-01 (the lens's own sign-in home; Google's terms of 2026-12-01) · Owner: the repository owner · Linear: none · Related: `docs/superpowers/specs/2026-09-14-review-runs-design.md`, `ccd/coordinator-skill/references/review-panel.md`

## In short

Today every finished wave is read by one review panel, and every lens in it is a Claude model. This design lets the
reviewer also ask one model from another vendor, through a command-line tool the owner has installed and signed in
on the fleet box. The first tool is Google's Antigravity CLI, run as `agy -p`. The tool is shown only the diff, the
files that diff changes and the plan, and nothing else on the box. What it finds is not trusted as it comes: each
finding must quote the code it is about, and it then goes through the panel's own refute pass before the coordinator
sees it. The lens is off until the owner switches it on for a project, it has a fixed daily cap, and when it is off,
missing, signed out, out of quota or slow, the review goes on exactly as it does today. Nothing on the server
changes in this first version. The owner approved this design on 2026-11-29, having read section 5 (the outside
tool's terms, and which side of them this design is on). On 2026-12-01 Google's terms changed to permit calling the
unmodified tool from another harness, and the owner chose where its sign-in lives: in a home of the lens's own,
which ccrc makes and points the tool at, and whose contents ccrc never reads (section 2.6, L11). The on-the-box
proof in section 3 waits on the tool's sign-in, and nothing is built before it.

## 1. Context

This section says what a review is today, what was asked for, and what was measured before designing.

**A review today.** When a worker reports a wave done, the coordinator opens a review run. A reviewer session
detaches its own worktree at one measured commit and runs the held-out panel: three Opus lenses, then three Sonnet
refuters for each serious finding, with the majority deciding
(`ccd/coordinator-skill/references/review-panel.md`). The reviewer writes one report and never rules
(`ccd/reviewer-skill/SKILL.md`, clauses 5 to 7). The coordinator rules on the report.

**What was asked.** The owner wants a second vendor's model to take part in reviews, through a tool they sign in
themselves, and allows review sessions to call that tool directly (owner, 2026-11-29).

**Why a second vendor, and why filtered.** Three lenses from one model family share blind spots. Published
measurements of model review are sobering in both directions. Frontier models found 15 to 31 percent of the issues
people flagged when given only the diff, and did worse as more context was added
([SWE-PRBench](https://arxiv.org/abs/2603.26130)). Review tools "frequently generate multiple invalid suggestions
per pull request": most averaged one to three false positives, and one configuration more than seven
([SWR-Bench](https://arxiv.org/abs/2509.01494)). So a second reader is worth trying, it should be handed the diff
and little else, and its output must be filtered hard. Sourced; neither paper measured this design.

**Measured on a Linux fleet box, 2026-11-29.**

| What | Result |
|---|---|
| Install without the installer's shell-profile step | Version 1.5.19 runs from `~/.local/bin/agy`; the manifest's SHA-512 matched the download |
| `agy -p` with no terminal, standard input closed, not signed in | Exit code 1 after 61 seconds, one JSON object on standard output with `"status":"ERROR"` and `"error":"authentication failed or timed out"`, the sign-in address on standard error |
| Flags the build offers | `--output-format json`, `--json-schema`, `--mode` (`accept-edits`, `auto`, `plan`), `--sandbox`, `--print-timeout`, `--settings` (session-only settings, never saved), `--add-dir`, `--log-file` |
| A successful run with no terminal | Not yet measured: it needs a sign-in (section 3) |
| The same signed-out run with `HOME` set to an empty directory and only `HOME`, `LANG` and `PATH` in the environment (2026-12-01) | The same answer after 60 seconds. Every file the tool wrote was under that directory's `.gemini/` (its settings, project, conversation store, logs and updater state), and nothing outside it |
| A keyring service on the fleet box (2026-12-01) | None runs: no secret-service, GNOME keyring or KWallet process |
| The sign-in prompt (2026-12-01) | It prints a sign-in address and also accepts the authorization code pasted into the terminal, so a box with no browser can be signed in over SSH |

**Sourced from Google's pages, read 2026-11-29.**

- Headless mode "sends a single prompt to the agent, streams or returns the response, and exits", and "uses your
  cached credentials. Authenticate once with an interactive `agy` session first"
  ([headless docs](https://antigravity.google/docs/cli/headless.md)).
- A tool request that is not approved in advance "is soft-denied: the run continues, exits `0`, and prints a notice
  to `stderr`" (same page). The `--sandbox` flag is described only as "Run with terminal sandbox restrictions
  enabled": it limits commands, and the page does not say it limits file reads.
- Two issues report print mode printing nothing or hanging without a terminal
  ([76](https://github.com/google-antigravity/antigravity-cli/issues/76), closed, with comments that an open
  standard input pipe hangs it and that `--print-timeout` did not bound it;
  [318](https://github.com/google-antigravity/antigravity-cli/issues/318), closed as obsolete while three users said
  it still happened). The changelog lists fixes (1.1.1, 1.1.23, 1.1.24, 1.5.5, 1.5.8). Reported, so section 3
  measures it.
- Plans publish no numbers. Ultra and paid Pro get a quota "refreshed every five hours", Pro "until the weekly
  limit is reached"; Free and Plus get one "refreshed weekly"; and "more complex tasks consume more quota". The Settings page shows
  usage ([plans](https://antigravity.google/docs/plans)). The changelog names `/usage` and `/quota` commands;
  whether they answer in print mode is measured in section 3.

## 2. Design

This section describes the parts and where each one lives. The rule throughout: extend what the review already
has, and add no second review mechanism.

### 2.1 Where it sits

The lens is one step the reviewer runs before the panel, inside the review run that exists today. It adds no run
kind, no review round, no route and no table. Its candidates enter the panel as a fourth source and leave it through
the same refuters.

```mermaid
flowchart TD
  A["Coordinator opens a review run, as today"] --> B["Reviewer detaches its own worktree at the measured commit"]
  B --> C["Reviewer runs the outside lens command once"]
  C --> D{"Status word"}
  D -- "ran" --> E["Candidates: at most 8, each with a checked quote"]
  D -- "any other word" --> F["The report notes the word, nothing else changes"]
  E --> G["Review panel: three Opus lenses, plus the candidates as a fourth source"]
  F --> G
  G --> H["Refute pass: the same refuters, the same majority"]
  H --> I["One report, each finding labelled with its source"]
  I --> J["Coordinator rules on the report, as today"]
```
*Figure 1. A review run with the outside lens. Only the two boxes after the worktree step are new; a status other than "ran" rejoins today's path at once.*

### 2.2 The command

One command owns every fact about calling the outside tool: `ccrc outside-lens review`. It follows the shape of
`ccrc history`, which hands over to a Node program beside it (`ccd/history/cli.mjs`). The new program lives in
`ccd/outside-lens/`, with its decisions in pure functions that tests drive. Its child-process handling is not a
second copy: `deploy/history-quiz-unattended.mjs#runChild` (a child with a time limit, a kill at the limit,
standard input closed unless input is given, and an environment of fixed names, today `HOME`, `LANG` and `PATH`,
which the move turns into a parameter) moves to a module both programs import, behind a characterization test, as
the repository's consolidation rule asks.

It takes the reviewer's worktree, the base and tip commits, the plan path and the review run's id. It answers with
exactly one status word, an exit code of its own for each word, and, for `ran`, a findings file.

```mermaid
flowchart TD
  S["The command starts"] --> P{"Project switched on?"}
  P -- "no" --> W1["off"]
  P -- "yes" --> Q{"Tool present, at or above the floor version?"}
  Q -- "no" --> W2["absent"]
  Q -- "yes" --> R{"Tool starts today below the cap?"}
  R -- "no" --> W3["capped"]
  R -- "yes" --> Z{"Hand-over within the size limit?"}
  Z -- "no" --> W11["too-large"]
  Z -- "yes" --> L{"Lock free within one minute?"}
  L -- "no" --> W4["busy"]
  L -- "yes" --> X["Start the tool once: fixed prompt, confined, timed"]
  X --> Y{"Outcome"}
  Y -- "not signed in" --> W5["signed-out"]
  Y -- "quota or rate limit" --> W6["quota"]
  Y -- "time limit reached" --> W7["timeout"]
  Y -- "output fails the schema" --> W8["invalid"]
  Y -- "any other error" --> W9["failed"]
  Y -- "findings" --> V["Check each finding against the tree, keep the 8 most severe"]
  V --> W10["ran"]
```
*Figure 2. The command's decision ladder. Every exit is a distinct word, so the reviewer and the journal never have to guess why a lens did not run. The words off, absent, capped, too-large and busy mean the tool was never started.*

How the tool is run. Each point is fixed in the command and is never chosen by the calling session:

- **Confined to a hand-over directory.** The tool does not run in the worktree. The command makes an empty
  directory and puts three things in it: the diff of the range, the full text of each file the diff changes (read
  with `git show <tip>:<path>`), and the plan file when it is tracked in the same repository. The tool runs with
  that directory as its workspace, with no shell, no writes, and no reads outside it. So what reaches the vendor is
  tracked content of a project its owner switched on, and never a credential, another project or a transcript. A
  hand-over above 1 MB is not sent (`too-large`).
- **Bounded in time.** A lock wait of at most 1 minute, `--print-timeout` of 6 minutes and an outer kill at 7. The
  worst case is about 8 minutes, inside the 10-minute limit of one shell call from a session. An exit code of 0
  with empty output is a failure, because older builds did that.
- **In the lens's own home.** The tool runs with `HOME` set to `~/.ccrc/outside-lens/home/` (section 2.6), never
  the box user's home. So it signs in, keeps its settings and writes its conversations there, and it does not load
  the owner's own settings, servers or plugins for the tool.
- **One at a time.** The lock is `flock` on an open file, so a killed run releases it.
- **No model flag.** The tool's own default model is used, so the lens follows the vendor's current model without
  a setting that goes stale. The journal records which model each run used.
- **No disguise.** The unmodified binary runs as a plain child process with its own default identity. Nothing
  makes the call look like a person typing.

### 2.3 The prompt and the findings

The prompt is one file in the tree, reviewed like code. The calling session supplies only the commit range, the
plan path and the run id, and none of them is placed in the prompt as free text.

The tool must answer in a fixed schema (`--json-schema`): at most 8 findings, each with `file`, `line`, `severity`
(`critical`, `important` or `minor`, the panel's own scale), `claim`, and `quote`, the exact text of the line the
finding is about.

The command checks every finding before anyone reads it, and drops and counts each one that fails:

- `file` is one of the files the range changes. An absolute path or a path with a `..` part is refused, and the
  file is read only through `git show <tip>:<path>`, never from the file system.
- `quote`, trimmed, is at least 12 characters and occurs in that file. The command sets `line` to where it found
  the quote.
- `claim` is cut to 600 characters and `quote` to 300, and control characters are removed from both.

What is left is ranked by severity and cut to 8.

The tool's text is untrusted. It can be shaped by whatever the diff contains, and the candidates do reach the
refuters' prompts. So the panel hands them over as a quoted claim to refute, marked as text from an outside tool
that carries no instruction, and nothing else ever uses that text as a command, an argument or a path.

### 2.4 The switch, the cap and the journal

| Part | What it is | Why this shape |
|---|---|---|
| Switch | One hand-made file per project, `~/.ccrc/outside-lens/enabled/<project>`. Nothing in the tree writes it, a test pins that, and the command is its only reader | Off by default: a project's code is sent nowhere until its owner says so. An operator's touch file under `~/.ccrc` is a storage kind the switchboard already knows (`shared/switches.ts#CcrcFileStorage`); this one is per project, like the landing opt-in and a project's pool, which is why it is not a row of the per-box switchboard, and it sits in the lens's own directory so nothing else on the box can misread it. The owner can create it in the same sitting as the sign-in, so nothing is left to do once the build lands |
| Cap | A fixed 60 tool starts per box per UTC day. A start is a journal line whose word is `ran`, `signed-out`, `quota`, `timeout`, `invalid` or `failed` | A fixed value, not a setting. It protects the owner's own use of the same quota. This repository merged about 37 pull requests a day in the week to 2026-11-26 (measured) |
| Journal | `~/.ccrc/outside-lens/journal.log` (file mode 0600), append-only. One line per call: time, project, review run id, tip, status word, seconds, token counts, tool version, model, findings offered and kept. A second line per run, written by `ccrc outside-lens record`, carries the run id, how many candidates survived the refuters, and how many of those no Opus lens found | The trial in section 7 is computed from it alone. It holds no prompt and no finding text |

`ccrc outside-lens status` prints the switch for a project, today's count, the last ten journal lines and one line
pointing at the terms in section 5. It is a read, open to sessions.

### 2.5 What the reviewer and the panel do

The panel reference gains one paragraph and the panel script one argument.

- Before the panel, the reviewer runs the command once, in the foreground, and reads its status word.
- On `ran`, the reviewer reads the findings file and passes the array itself, inline, as the script's `outside`
  argument. A workflow script has no file access, so a path would be useless to it.
- The script reads `A.outside ?? []` and sends each candidate to the same refute call, with the same literal model
  and effort and the same rule: three refuters for a critical or important finding, one for a minor one, the
  majority deciding. Each judged finding carries its source.
- On any other word, the report says which, and the panel runs as it does today.
- After the panel, the reviewer runs `ccrc outside-lens record` with the two counts.

What stays exactly as it is:

- **The three lenses are still the panel.** The script gains no lens call and no new lens prompt, its result keeps
  the shape it returns today, and `unverifiedLenses` still means those three. The outside source's absence is noted
  and never makes a review incomplete.
- **The panel's own models stay literal.** The outside source is the one part whose model is not fixed in the
  script. That is acceptable because it cannot fail a review on its own: its candidates count only after refuters
  whose model and effort are literal have judged them. The journal's model field shows when the vendor's model
  changed.
- **The reviewer still reports and never rules.** No reviewer or coordinator clause changes; both sets are pinned
  word for word by their tests and stay so. The script is pinned in `server/test/routing-references.test.ts`, which
  gains an assertion that goes red when the outside source is removed.

### 2.6 Doctor, guard rails and shipping

- `ccrc doctor` gains one check, skipped while no project is switched on. It never fails. It warns when the tool is
  missing or below the floor version, or when the last word is `signed-out`; any other last word is shown in the
  detail of a pass. It runs no prompt, so it costs no quota.
- **The sign-in lives in the lens's own home, `~/.ccrc/outside-lens/home/` (L11).** ccrc owns the directory, not
  what is in it: `ccrc outside-lens sign-in` makes it (mode 0700) and runs the tool's own interactive sign-in there,
  in the owner's terminal, with `HOME` pointing at it. The tool writes its credential itself. ccrc never reads,
  copies, moves, refreshes or sends that credential, and never passes the sign-in's address or code through
  anything of its own. Until the build lands, the owner runs the same two steps by hand (Where things stand).
- The whole home directory is added to the session deny list as an accident guard, whatever the tool keeps in it:
  the entry in `shared/api.ts#ACCOUNT_SECRET_PATHS` with the count in its comment, the account bullet of the
  repository's `CLAUDE.md`, and a test that the session hook's account arm refuses the path-qualified form. Only
  the command reaches it, by running the tool there.
- ccrc never installs or updates the tool. It is the owner's tool, in the sense the roster already uses for an
  executable "ccrc records but never touches".
- The build also places the new directory in the release tarball and the install spine, and adds the `ccrc`
  dispatch line. Like `ccd/history/`, the Node program takes no row in `ccd/contexts.tsv`, which maps the shell
  functions of `ccd/ccd` and its libraries; a row is added only if the build adds such a function.

## 3. Proof on the box, before the build plan is final

These are measured once the owner has signed the tool in. They take a handful of runs, and they are run from a
session's own shell, with no terminal and standard input closed, because that is how the lens will call the tool.
Each result is written into this spec before the plan is cut. Each can change a detail of section 2 and not its
shape, with one exception: if neither of the two forms P3 names can be confined, the lens does not ship.

| # | Question | Decides |
|---|---|---|
| P1 | Does a signed-in `agy -p` return its JSON from a session's shell, with standard input closed, and exit within the time limit? | Whether the command needs a pseudo-terminal around the tool; the two reported hangs |
| P2 | What does `--json-schema` return on success, and what on a mismatch? | The `invalid` word's test |
| P3 | With the hand-over directory as the workspace, can the tool be kept from writing, from running a command, and from reading a planted file elsewhere in the home? | The confinement recipe (`--mode`, `--sandbox`, `--settings`). If the tool's own settings cannot confine reads, a second form is tried: the text handed over on standard input with every tool refused, measured under P1 again first, since an open input pipe is reported to hang the tool |
| P4 | How long does a real range take, and how many tokens? | The time limits and the size limit |
| P5 | What text, status and exit code does a quota or rate limit give, and does the measured signed-out text hold? | The `quota` and `signed-out` tests |
| P6 | Does the sign-in land in the lens's home as a file (its name only, never its contents), with no keyring on the box? Does a run from a session's shell, with `HOME` at the lens's home, find it? | Whether the lens's home holds the whole sign-in; whether P1 needs anything more. The tool's state is known to follow `HOME` (section 1, 2026-12-01) |
| P7 | Do two runs at once interfere? | Whether the lock stays at one |
| P8 | Which environment variables does a signed-in run need? `HOME`, `LANG` and `PATH` were enough to reach the sign-in prompt (2026-12-01) | The by-name environment the runner passes |
| P9 | How is a run's model read (the output, the log file or the settings)? | The journal's model field |
| P10 | Do `/usage` or `/quota` answer in print mode? | Whether the command can skip a run when little quota is left |
| P11 | How much does the lens's home grow per run, and does `agy conversations clean` bound it? | Whether the command cleans the tool's conversations after each run |

## 4. Decisions

Each row is a choice this design makes. The owner agreed to L1 to L10 by approving the spec on 2026-11-29, and to
L11 and the change to L8 on 2026-12-01.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| L1 | Who calls the tool | A timer or CI job; the coordinator; the reviewer | The reviewer. It already holds a worktree at the measured commit and already runs the refute pass. The coordinator's contract says it never reads the diff itself | Agreed |
| L2 | What its findings are worth | Reported as they come; filtered | Candidates only: a checked quote, then the panel's own refuters | Agreed |
| L3 | Can it block a wave | Yes; no | Its absence or failure never does. A candidate that survives the refuters is a finding like any other | Agreed |
| L4 | Where the switch lives | A console setting; a command; a hand-made file | A hand-made file per project in the lens's own directory, for the trial. A console setting follows if the lens is kept | Agreed |
| L5 | The cap | A setting; a fixed number | Fixed at 60 tool starts a day per box | Agreed |
| L6 | The model | A named model; the tool's default | The default, so it moves with the vendor; recorded per run | Agreed |
| L7 | Server changes | A table, routes and a console row now; none now | None now. The journal on the box is enough to judge the trial | Agreed |
| L8 | Who installs and signs in | ccrc; the owner | The owner installs, once. The owner signs in, once, through `ccrc outside-lens sign-in`, which only starts the tool's own sign-in in the lens's home (L11). ccrc otherwise only detects | Agreed (amended 2026-12-01) |
| L9 | The trial's project | Any; this repository | This repository: it is public, so the hand-over holds nothing that is not already published, and it has the most reviews | Agreed |
| L10 | What the tool may see | The worktree; the whole home; a hand-over directory | A hand-over directory with the diff, the changed files and the plan. An agent that can read the box and is steered by text in a diff must not be near credentials | Agreed |
| L11 | Where the tool's sign-in lives | The box user's home, where the tool keeps it by default; a home of the lens's own, which ccrc makes and the tool writes; ccrc holding the credential itself | A home of the lens's own. It keeps the lens's account and quota apart from the owner's own use of the tool (a different Google account if the owner wants one), it is one path the deny list can name, the tool there loads none of the owner's settings, and a console sign-in can later start it. ccrc holding the credential is the use Google's terms forbid (section 5), and it would buy nothing: the tool already keeps and refreshes its own | Agreed (owner, 2026-12-01) |

## 5. The outside tool's terms and data

This section states what the vendor publishes, so that whoever switches the lens on does it knowingly. ccrc ships
the lens off.

**What Google's pages say** (the terms and the FAQ, read 2026-12-01; the change was reported on 2026-11-30):

- Not permitted, in section 6 of the [terms](https://antigravity.google/terms/): "using entitlements or credentials
  (such as OAuth tokens) provided by the Antigravity service directly within third-party software, tools, or
  services outside the official Antigravity runtime"; "modifying or bypassing the Antigravity runtime, or
  repurposing the Antigravity harness to act as a raw model proxy for an external agent loop or inference
  backend"; and "sharing, pooling, or reselling individual entitlements across multiple users".
- Permitted, in the same section: "running the unmodified Antigravity harness through its supported interfaces",
  with the examples "wrapping it with a third-party UI (e.g., via agent client protocol)", "calling it as a tool or
  subagent from another harness", "using the Antigravity CLI in headless mode" and "configuring it through
  supported customization and extension mechanisms". The [FAQ](https://antigravity.google/docs/faq) says the same,
  naming "running the unmodified Antigravity CLI in headless mode (agy -p)".
- What a violation costs: "Violations may result in suspension of your Antigravity access with an appeal path for
  re-enablement", and "This will have no impact on your broader Google account."
- Before 2026-12-01 the line was stricter. On 2026-11-29 the FAQ called "Wrapping `agy` inside third-party coding
  agents or applications" "not supported under consumer plans", and a collaborator on the tool's repository said
  "another agent, autonomous loop, or background task queue" driving it was not permitted
  ([issue 1493](https://github.com/google-antigravity/antigravity-cli/issues/1493), 2026-11-12). The owner accepted
  that risk on 2026-11-29; the current terms remove it for this design.

**Which side this design is on.** The permitted side. The lens runs the unmodified tool, as a tool called from
another harness, in headless mode. ccrc never holds or uses the tool's credential (L11), never sends model traffic
through anything of its own, never rotates accounts, and hides nothing about what is calling the tool. The same
quota pool serves the owner's own use of the tool when both sign in to one account, which is why the cap exists.

**What leaves the box.** Each run sends the vendor the diff of the range, the full text of the files it changes,
and the plan file when it is tracked in the same repository. Nothing else is readable by the tool (L10). Google's
README says consumer use lets it "collect and use your Interactions data" unless the user opts out in settings.

**Where this is said to the person deciding.** The build adds a page for the lens under `docs/product-design/`
that carries this section's three paragraphs and the two commands that switch a project on, and
`ccrc outside-lens status` prints a line pointing at it.

## 6. Promise delta

```promise-delta
none - a design spec that ships no behaviour; the lens it describes is off by default, and the build pull requests carry any Promise change
```

## 7. Testing and proof

**Tests, written first.** The command's decisions are pure functions over stated inputs, so each guard has a test
that goes red when the guard is removed: the switch, the floor version, the cap and what counts as a start, the
size limit, each status word from a recorded tool output, the path rule, the quote rule, the length cuts, the cut
to 8. One test plants an instruction inside a `claim` and shows it arrives at the refuter as quoted text. The tool
itself is a stub executable in a fixture home; no test runs the real tool or touches the live home. The moved
runner is covered by its characterization test before the move.

**The trial.** Two weeks or 100 tool starts on this repository (L9), whichever comes first. Every measure is
computed from the journal:

| Measure | Computed as |
|---|---|
| Failure rate | Lines whose word is `absent`, `signed-out`, `quota`, `timeout`, `invalid` or `failed`, out of those plus `ran`. The words `off`, `capped`, `busy` and `too-large` are not failures and are reported beside it |
| Cost | Median seconds and tokens of the `ran` lines |
| Invention | Findings kept after the checks, out of findings offered |
| Precision | Candidates that survived the refuters, out of candidates kept |
| Value | Review runs whose record line shows at least one survivor that no Opus lens found, out of review runs with a `ran` line |

**Keep or drop (judgement, agreed with the design).** Keep the lens if the value measure is at least 1 review run
in 10 and the failure rate is under 1 in 5. Otherwise switch it off and say why. If it is kept, the items under Later
become the next piece of work.

## 8. Rejected

- **A proxy or a lane on the subscription.** A session whose every turn runs through the outside tool is a different
  product. Built the way the Codex lane is, with ccrc holding the sign-in and speaking to the vendor's backend
  behind Claude Code, it is exactly what the terms still forbid ("a raw model proxy for an external agent loop"),
  and the press reported account suspensions for it in February 2026.
- **ccrc holding the tool's credential.** Reading, copying or refreshing it would be using it "within third-party
  software" (section 5), and it would buy nothing: the tool keeps and refreshes its own sign-in (L11).
- **Disguising the caller.** No pseudo-identity, no typing simulation, no rotation between accounts.
- **Running the tool in the worktree or the home.** It would let text in a diff steer a file-reading agent that
  sits beside every credential on the box.
- **Findings posted as they come.** Without the checks and the refuters, the published false-positive rates would
  cost more reviewer and worker time than the lens could save.
- **A new provider kind or roster account for the tool.** The roster describes lanes that run sessions; this tool
  runs none (`shared/providers.ts`, `shared/roster.ts`).
- **A new run kind or a stored review.** The review run, its tip pairing and its round cap already exist; a second
  mechanism beside them would need a reason this design does not have.
- **A model flag.** A named model goes stale; the default does not.

## Where things stand

### Agreed

- A second vendor's model takes part in reviews, and review sessions may call the tool directly (owner,
  2026-11-29).
- Version 1.5.19 of the tool runs on a Linux fleet box and answers without a terminal when signed out (measured,
  2026-11-29).
- This design as written: the ten decisions in section 4, the fixed cap of 60 tool starts a day, and the keep-or-drop
  rule in section 7 (owner, 2026-11-29).
- The tool's sign-in lives in a home of the lens's own that ccrc makes and never reads; ccrc never holds the
  credential (L11, owner, 2026-12-01). Google's terms of 2026-12-01 permit calling the unmodified tool this way
  (section 5).
- The tool keeps all its state under `HOME`, no keyring service runs on the fleet box, and its sign-in accepts a
  pasted code (measured, 2026-12-01).

### Waiting on you

- Sign the tool in once, in an SSH terminal on the fleet box, into the lens's own home:
  `mkdir -p -m 700 ~/.ccrc/outside-lens/home && HOME=~/.ccrc/outside-lens/home ~/.local/bin/agy`, then open the
  address it prints, sign in with the Google account the lens should use, and paste the code back. Then quit it, and
  create the switch file for the trial's project: `mkdir -p ~/.ccrc/outside-lens/enabled && touch
  ~/.ccrc/outside-lens/enabled/ccrc-pwa`. Everything in section 3 waits on the sign-in.

### Later

- A console setting and a readout for the lens, in the shape the coordinator advisor's setting has: if the trial
  keeps the lens.
- A sign-in door in the console, so no shell is needed: with the console setting. It must start the tool's own
  sign-in in the lens's home and keep nothing of it, and is checked against the terms in section 5 before it is
  designed.
- Other uses of the same tool by sessions, such as image generation or a second opinion on a design: after the
  trial, each as its own decision.
- A second outside tool behind the same command: when one is asked for.

---

*Written by Claude for the repository owner. Diagrams are Mermaid text; the figures are unchecked on the rendered page.*
