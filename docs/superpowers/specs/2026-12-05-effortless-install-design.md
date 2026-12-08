# Effortless install: one command to a running first session

**Spec** · 2026-12-05 · Status: Accepted (the operator asked for the programme, 2026-12-05) · Owner: the operator · Linear: none · Related: `README.md` (Quickstart, Requirements, Releases), `install.sh`, `ccd/ccrc` (`cmd_install`), `server/src/coord/caps.ts#deriveCap`, `server/src/accounts/gate.ts`

## In short

Today, getting from nothing to a working Overlord session takes a dozen hand-installed tools, a C++ compiler on Linux,
Homebrew bash on macOS, a signed-in `gh`, a git identity, a hand-made `~/projects`, and knowing where in the console to
start a session. This design makes it **one command on Linux or macOS, ending with the person's first Claude session
running on a project**. The installer grows into a full bootstrap (approach A, chosen by the operator 2026-12-05): it
asks once, installs what is missing through the box's package manager, brings its own Node, installs a prebuilt
per-platform release so nothing compiles on the box, and sizes Overlord's limits to the machine. It then finishes in
the terminal (operator's choice, 2026-12-05): it signs in to Claude, offers GitHub sign-in, adds a first project and
starts the first session, and prints the console's address. The console's first-run screen is only a fallback for a
step the person skipped. Check §2.4 (what the installer may do to the machine), §2.5 (the terminal finish), §2.6 (how
rightsizing treats a box that is already installed) and §5's definition of done.

## Words used here

| Word | Meaning |
|---|---|
| Bootstrap | `install.sh`: the script the one command runs. It prepares the machine, then hands off to `ccrc install`. |
| Converge | `ccrc install`: places the tree, units, hooks and skills, then runs doctor. Unchanged in role. |
| Terminal finish | The bootstrap's last part: Claude sign-in, GitHub sign-in, the first project and the first session, all in the terminal. |
| First-run screen | A console screen shown while no session has ever run on the box; it finishes any step the terminal finish skipped. |
| Platform bundle | A release tarball for one OS and processor, with its runtime dependencies already installed and compiled. |
| Private Node | A Node runtime Overlord downloads into `~/.ccrc/node/`, used by every Overlord process. |
| Derived value | A setting the install computes from the machine's memory and cores. |
| Pinned value | A setting the operator wrote in `~/.ccrc/ccrc.env` or the environment. Always wins. |

## 1. Context

This section says who the work is for, what success is, and what stands in the way today.

**Who.** Someone new to Overlord, on a fresh Mac or a small-to-medium Linux box (about 8 to 32 GiB), installing a
single box. The operator's own large fleet box already works and must keep working (judgement, stated to the operator
2026-12-05 and not corrected).

**Success.** The operator's words (2026-12-05): "Successful install means your first session is up and running." Not
the console answering, not doctor green: a Claude session working on a project.

**Rightsizing.** The operator added (2026-12-05) "rightsizing config automation based on machine resources", and agreed
the approach: measure the machine at install, write settings that fit it, keep any value the operator set, re-derive the
rest on every update.

**What stands in the way today** (sourced: `README.md` Quickstart and Requirements, `install.sh`, `ccd/ccrc`, read
2026-12-05):

| Obstacle | Where it bites |
|---|---|
| About a dozen prerequisites installed by hand: Node ≥ 22.16, git, tmux, jq, rsync, flock, python3 (+ venv), curl, diff, `gh` with `repo` scope | Before the install starts |
| `node-pty` has no Linux prebuilt, so every install and update compiles it (`build-essential`) | Linux, release mode included |
| A Node from nvm is invisible to the systemd user manager, so the service cannot start | Linux |
| macOS ships bash 3.2; `ccd` needs 4.4. Also no tmux, flock or `timeout` | macOS |
| `curl … \| bash` dies under `set -u` (no `BASH_SOURCE`) | The one-line install people expect |
| `npm ci` and a PyPI venv run on the box at every install and update | Speed, and a network dependency |
| Doctor FAILs without `gh` signed in or a git identity, and the install's exit code is doctor's | First install on a clean box |
| `~/projects` is not created; nothing tells the person how to add a project or start a session | After the install |
| Linger needs `sudo`; the install prints the command and carries on | Linux: sessions die at logout |
| Memory and concurrency limits are fixed numbers tuned for one large box | Every other machine (§2.6) |

## 2. Design

The bootstrap does its work in order, asks the person once, and finishes in the terminal.

```mermaid
flowchart TD
  A["curl -fsSL …/install.sh | bash"] --> B["Survey the machine:<br/>OS, processor, package manager,<br/>memory, cores, what is missing"]
  B --> C{"Anything to install<br/>with the package manager?"}
  C -- "yes" --> D["Show the list once,<br/>ask once (one sudo prompt)"]
  D --> E["Install system packages<br/>(Homebrew / apt / dnf)"]
  C -- "no" --> F
  E --> F["Fetch private Node and<br/>the platform bundle; verify both"]
  F --> G["Install Claude Code if absent<br/>(official installer)"]
  G --> H["ccrc install: converge,<br/>rightsize, start the server"]
  H --> J["Sign in to Claude<br/>(skipped if signed in)"]
  J --> K["Offer GitHub sign-in<br/>(device code, optional)"]
  K --> M["First project:<br/>repo URL or empty"]
  M --> L["Start the first session"]
  L --> N["Print the console address<br/>(and the ssh -L line on a remote box)"]
```
*Figure 1. The path from the one command to the first running session. Every step happens in the terminal; the console
is where the person goes next, not a step they must pass.*

### 2.1 The one command

`curl -fsSL https://github.com/<owner>/<repo>/releases/latest/download/install.sh | bash`. The script is served as an
asset of the release it installs, not from `main`, so the script and the build match. It must work when read from a
pipe: no reliance on `BASH_SOURCE`, and every question reads from `/dev/tty`, never stdin. With no terminal at all (CI,
a provisioning tool) it runs unattended only when told to (`--yes`), and otherwise stops with the list of what it would
have done.

The default is the newest stable release. Checkout mode (`git clone` then `bash install.sh`) stays for contributors,
and `--release vX.Y.Z` and `--role` keep working.

### 2.2 Survey before acting

Before anything is touched, the bootstrap measures: the OS and version, the processor, the package manager, memory and
cores, free space on `$HOME`'s filesystem, and each prerequisite (present, missing, or too old). It then prints one
plan: what it will install, through what, and what it will leave alone. A machine it cannot serve (an unsupported OS or
package manager, too little disk) is refused at this step, by name, before any change.

### 2.3 Platform bundles: nothing compiles on the box

The release gains one tarball per platform: `linux-amd64`, `linux-arm64` and `darwin-arm64` (Go's `<goos>-<goarch>`
names, the ones the Go core's `core/build.sh` already uses, §2.9). An Intel Mac installs the
existing platform-free tarball: `node-pty` ships macOS prebuilt binaries, so its `npm ci` needs no compiler there (my
call: Intel macOS runners are scarce, and Apple silicon is the target). Each bundle carries
the server's and the agent's runtime `node_modules`, already installed, with `node-pty` built for that platform by CI.
The box runs no `npm ci`, needs no compiler, and needs no npm registry. The same bundles serve `ccrc update`, so updates
get faster too. The existing platform-free tarball stays for checkout-built and unusual platforms.

Each bundle is checksummed and attested exactly as today's tarball is (`SHA256SUMS`, build provenance). The updater
picks its own platform's asset.

### 2.4 What the installer may do to the machine (operator's choice, 2026-12-05: "probably 1")

The operator chose: install whatever is missing, after asking once.

| Need | Linux | macOS |
|---|---|---|
| Package manager | apt (Debian, Ubuntu) and dnf (Fedora, RHEL family). Others: refused at the survey with the exact package list | Homebrew; installed through its official installer if absent |
| System packages | git, tmux, jq, rsync, curl, util-linux (flock), python3 and python3-venv, diffutils, gh | git, bash, tmux, flock, jq, coreutils, gh, plus the Xcode Command Line Tools |
| Node | Private Node in `~/.ccrc/node/<version>`, from nodejs.org, checksum-verified. Never touches a system Node | Same |
| Claude Code | Official installer, placing `~/.local/bin/claude`, only if absent | Same |
| Linger | `loginctl enable-linger` inside the same `sudo` grant | Not applicable |
| `~/projects` | Created if absent | Same |
| `~/.local/bin` on `PATH` | Added to the shell's profile, with a line saying so | Same; Homebrew's `bin` ahead of `/bin` |

**Private Node on every new install.** Every Overlord unit, LaunchAgent, launcher and shebang that runs Node uses the
private one by absolute path. That removes the nvm and systemd `PATH` failure class, and a system Node of any version
stays as it is. `ccrc update` moves the private Node when a release raises the floor. The private Node is **not** put
on the `PATH` of Claude sessions: sessions work on the person's own projects with the person's own Node (my call).

**A box that is already installed** keeps the Node it runs today across updates, so no update changes the runtime under
live sessions. It moves to the private Node only when the operator asks (`ccrc update --private-node`), at a time of
their choosing (my call).

**Asked once.** One consent covers the whole plan from §2.2, and `sudo` is asked for once (Homebrew's installer may ask
for its own password; that is its rule, not ours). Nothing is installed that the plan did not list.

**No `sudo`.** When the person cannot use `sudo` (a shared box, a managed Mac), the bootstrap does everything that
needs no privilege (private Node, the bundle, Claude Code, `~/projects`) and stops before converging with the exact
package command for an administrator to run; re-running the one command afterwards finishes the install. Linger is a
WARN with its command (my call: one path with a stop, not a second install path).

**Unattended (`--yes`).** `--yes` is consent to the printed plan, profile edit included. It uses `sudo` only when that
needs no password (or the script runs as root); otherwise it stops with the package command, as above (my call).

### 2.5 Accounts and identity, without dead ends

The operator chose (2026-12-05, "the choice is 1") to do every sign-in and the first project in the terminal. Two facts
ruled out the browser: the console's account sign-in is refused `auth-off` while console sign-in is off, which it is on
every fresh install, with no loopback exception (`server/src/accounts/gate.ts`); and many small Linux boxes are remote
servers with no browser, while the console listens on loopback only. The terminal finish works headless, and leaves the
console's security model exactly as it is.

- **Claude.** Signed in in the terminal, through Claude Code's own sign-in for the box's first account home (how the
  roster's first account is seeded is the builder's, through the existing `ccrc account` terminal flow or `claude auth
  login`; the result must be the same roster row the Accounts screen would make). A box where Claude Code is already
  signed in skips this step. `--yes` with no terminal skips it and says so.
- **GitHub.** Offered in the terminal (`gh auth login --web`, device code, so the browser can be on any device) when
  there is a terminal, and offered **before** the project question, so a private repository clones. Skipping it is
  allowed: the first session runs without it. Pull-request features then show what is missing and how to fix it.
- **First project.** The terminal asks for a repository URL, or Enter for an empty project, and adds it through the
  existing door (`ccd project-add --name <n> (--url <url>|--empty)`). A clone that fails for want of access (a private
  repository with GitHub skipped) says so and offers the GitHub sign-in again, then the same question; it never leaves
  a half-added project (my call).
- **First session.** Started on that project through the existing start path, then the bootstrap prints the console's
  address. On a box with no local browser (no `DISPLAY` on Linux, or an SSH session) it also prints the one tunnel line
  to run on the person's own machine, `ssh -L 7788:127.0.0.1:7788 <user>@<this box>`. With a browser it opens the
  console.
- **Git identity.** Taken from the signed-in GitHub account (name and noreply address) when there is one, otherwise
  asked for in the terminal. It is written only when the box has none.

Doctor separates what a first session needs from what later features need. Missing GitHub sign-in becomes a WARN with
its remedy, not a FAIL, so a clean install exits green. A missing git identity stays a FAIL only if the install could
not set one.

### 2.6 Rightsizing: limits that fit the machine

The install measures memory and cores and derives Overlord's resource settings from them. Today these are fixed numbers
tuned for one large box (sourced: `deploy/systemd/app-claude-session.slice.d`, `ccd/ccd-cap-scopes`, `ccd/ccrc`'s knob
defaults):

| Setting | Today | Why it is wrong elsewhere |
|---|---|---|
| All sessions' memory (`CCRC_SESSION_SLICE_MEMORY_MAX`) | 24G | Larger than a 16 GiB machine, so it protects nothing; caps a 128 GiB machine at 8 runs, because the run cap reads it |
| All sessions' swap (`CCRC_SESSION_SLICE_SWAP_MAX`) | 6G | Unrelated to the machine's swap |
| Per-session soft and hard memory (cap-scopes) | 8G / 12G, swap 2G | One session may take most of a small machine |
| Heavy test runs at once (`CCRC_TEST_HEAVY_SLOTS`) | 2 | Too many on 4 cores, too few on 32 |
| Test runs' memory (`CCRC_TEST_SLICE_MEMORY_MAX`) | 6G | One slice for every test run and code-map build on the box: on a large machine a typecheck and a build together pass it and are killed; on a 4 GiB machine it is most of the memory (added by the operator, 2026-12-08) |
| Test runs' CPU (`CCRC_TEST_SLICE_CPU_QUOTA`) | 400% | Four cores on every machine: the whole of a 4-core machine, a quarter of a 16-core one, so on a large machine tests and code-map builds starve while cores sit idle (added by the operator, 2026-12-08) |
| Code-map build workers and per-pass budget (`CCRC_GRAPH_MAX_WORKERS`, `CCRC_GRAPH_BUDGET`) | 4 / 4 | Same |
| Sweep batch (`CCRC_SWEEP_BATCH`) | 5 | Same |

The automatic run cap is already derived from the machine (`server/src/coord/caps.ts#deriveCap`, D-8920) and stays
the model: measured facts in, a pure decider, the deciding term reported. Rightsizing extends that model to the
settings above.

```mermaid
flowchart LR
  E["Environment"] --> W{"Which value wins"}
  P["Pinned: ~/.ccrc/ccrc.env<br/>(the operator's)"] --> W
  S["Derived: ~/.ccrc/sized.env<br/>(Overlord's, rewritten each install)"] --> W
  D["Built-in default"] --> W
  W --> U["Units, knobs, run cap"]
```
*Figure 2. How a setting is resolved, highest first: the environment, then the operator's pinned value, then the derived
value, then the built-in default. The install rewrites only the derived file.*

- **One decider.** A pure function takes memory, cores and OS and returns every derived value, each with the term that
  set it. The bash side and the server read its output; neither recomputes it.
- **Where it lives.** Derived values go in a file Overlord owns (`~/.ccrc/sized.env`), read below the operator's
  `ccrc.env` and above the built-in default. The install and every update rewrite it. The operator's file is never
  written by the sizing.
- **Session and test memory together.** The test slice sits beside the session slice, not inside it, so a cap on one
  leaves no room for the other. The two caps are derived together: their sum never exceeds the machine less its
  reserve, and the test cap is never derived below its built-in default (the key stays unsized instead, as the pane
  keys do). The run cap reads the session slice, so it sees what the test cap takes from it.
- **Test runs' CPU.** The test slice's CPU quota grows with the cores, never above the cores less a reserve for the host
  and the sessions, and never below its built-in 400% (the key stays unsized instead). Its CPU weight is not sized: 20
  against the sessions' 100 already keeps sessions first under contention, so the quota only bounds what tests take of
  idle cores.
- **Shown, not hidden.** `overlord doctor` prints each derived value, its source (derived, pinned, default) and why.
- **macOS.** There are no cgroups, so the memory limits do not apply. Sizing sets the counts: heavy test slots,
  code-map workers and budget, sweep batch.
- **A box that is already installed.** Its updates keep the values it runs today. Doctor shows what sizing would change
  (from, to, and why) and `overlord sizing apply` adopts the derived values; from then on that box is sized like a new
  one. Nothing is written into the operator's `ccrc.env`, so a small box never has a wrong large-box number frozen into
  it (my call). A new install gets derived values from the start.
- **When a new value takes effect.** At the unit's next normal load: the session slice's drop-in and the per-session caps
  on their existing apply paths (`daemon-reload`, the cap-scopes timer), the counts at the next read. Sizing adds no
  restart of its own and never touches `claude-session@*` units outside the update's existing sweep (my call).

The formulas themselves are the builder's (§6), held to these rules: always leave the OS and the server a reserve,
never derive a limit above the machine, keep today's values on a machine about the size of the large box they were
tuned on, and make every number traceable in doctor's output.

### 2.7 The first-run screen: a fallback

The terminal finish is the path. The first-run screen exists for a person who skipped a step there (no terminal, `--yes`,
or a Ctrl-C). While no session has ever run on the box, the console opens on one screen with the same three steps, each
showing its state:

1. **Claude sign-in.** While console sign-in is off, the console's account sign-in is refused, so this step shows the
   one terminal command that finishes it, never a dead button. With console sign-in armed it uses the Accounts screen's
   existing flow.
2. **Add a project**: paste a repository URL, or start an empty one, through the existing add-project door
   (`POST /api/projects`, `ccd project-add`).
3. **Start the session**: one button, then the session view.

The screen goes away once a session has run, and stays reachable from the console's help.

```
┌──────────────────────────────────────────────┐
│  Overlord is installed.                      │
│                                              │
│  ● 1. Sign in to Claude                      │
│       Run in a terminal on this box:         │
│       overlord setup --claude                │
│  ○ 2. Add a project                          │
│  ○ 3. Start your first session               │
└──────────────────────────────────────────────┘
```
*Sketch of the first-run screen with step 1 still open (layout and the command's exact name are the builder's).*

The terminal finish is also re-runnable on its own (`overlord setup`, name the builder's), so the fallback's remedy is
one command and never the whole install again.

### 2.8 Speed

Install time is measured, not assumed. The platform bundle removes the on-box `npm ci` and compile, and the code-map
engine's PyPI venv moves out of the install's path: it is built by a background job after the install, and the code
map is simply absent until it is ready. The target is stated in §5.

### 2.9 Relation to the Go core

A separate piece of work rewrites Overlord's bash in Go (`2026-11-24-ccrc-go-core-design.md` on the `feat/go-core`
branch, not yet on `main`; read 2026-12-05). It builds one static binary, `ccrc-core`, per platform, with no runtime, and
switches entry points from bash to Go one at a time behind a parity harness. At that reading its waves 1 and 2 of 12 are
built (the skeleton, `ccd caps` and the session hook), switched on for Windows only, and the installers are its wave 11.

It helps install in the long run and does not block it now:

- **What it will remove.** When `ccd` and `ccrc` run in Go, a Mac no longer needs Homebrew bash, flock or coreutils,
  and the bootstrap's package lists shrink. The bundles of §2.3 are where `ccrc-core` will ride, so a box still compiles
  nothing.
- **What it will not remove.** Node (the server and agent are TypeScript), `node-pty`, Claude Code, tmux, git and
  Python stay, so §2.3's bundles, §2.4's private Node and the terminal finish are needed either way.
- **How this work stays compatible with it.** Bundle names follow its `<goos>-<goarch>` names (§2.3). Each bundle keeps
  a place for `ccrc-core` that the release fills once the Go core ships. The sizing decider (§2.6) is one pure function
  with a table test of machines in and values out, which is the shape the Go core's parity harness ports against. New
  bash is kept to the bootstrap and the converge path the Go core will port in its own wave 11 (my call).

## 3. Decisions

The operator ruled the approach, the installer's reach and the terminal finish. D5 to D13 and D15 are my calls; the
operator asked for this to become a programme on 2026-12-05, which I read as accepting them, and each stays open to
correction.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | How to deliver one-command install | A grow the bootstrap; B native packages (Homebrew tap, deb, rpm); C self-contained bundle per platform | A: reuses the installer, release pipeline, doctor and console; fastest to install | Agreed |
| D2 | What the installer may do to the machine | 1 install what is missing after one ask; 2 home folder only, no sudo; 3 check and tell | 1, plus 2's private Node and prebuilt bundle | Agreed |
| D3 | Where success ends | Console up; first session running; phone access | First session running | Agreed |
| D4 | Rightsizing | Fixed defaults; derive at install, keep pinned values, re-derive on update | Derive, keep pinned, re-derive | Agreed |
| D5 | Node | Use a system Node at or above the floor; always private | Always private: one known version, no PATH failure class | Accepted |
| D6 | Release form | One tarball plus on-box npm ci; per-platform bundles | Per-platform bundles; the platform-free tarball stays | Accepted |
| D7 | GitHub sign-in | Required (FAIL); optional (WARN), offered in the terminal | Optional for a first session | Accepted |
| D8 | Already-installed boxes under rightsizing | Re-derive at once; pin today's values in ccrc.env; keep today's values and offer adoption | Keep and offer: a running fleet sees no change, and no wrong value is frozen | Accepted |
| D9 | Linux package managers in the first pass | apt only; apt and dnf; every manager | apt and dnf; others refused at the survey with the package list | Accepted |
| D10 | Code-map engine venv | Built during install; built in the background after | Background: off the first session's path | Accepted |
| D11 | Where install.sh is served from | `main` raw; the release's own assets | Release assets: script and build match | Accepted |
| D12 | Already-installed boxes and private Node | Move on update; move only when asked | Only when asked: no runtime change under live sessions | Accepted |
| D13 | No sudo available | Refuse; second home-only path; do the unprivileged part and stop with the package command | Do the unprivileged part, stop, re-run finishes | Accepted |
| D14 | Where sign-ins and the first project happen | 1 terminal finish; 2 browser, bootstrap arms console sign-in; 3 browser, a first-run gate exception | 1: works headless, console security unchanged (the operator, 2026-12-05) | Agreed |
| D15 | Relation to the Go core | Wait for it; ignore it; build now and stay compatible | Build now and stay compatible (§2.9): it ports the installers last | Accepted |

## 4. Out of scope

Each of these is a separate piece of work, not needed for a first running session.

| Item | Why not now |
|---|---|
| Reaching the console from a phone (`overlord expose`, notifications keys) | Success ends at the first session on the box |
| The two-box layout (server box plus fleet box) | The target is one box; the fleet's operator already runs it |
| macOS keeping running after logout, and macOS periodic jobs | A first session does not need them |
| Package managers other than apt, dnf and Homebrew | Refused clearly at the survey; added on demand |
| A Homebrew tap or distro packages in front of the bootstrap | A later nicety over approach A |
| Windows, WSL | Not a supported platform today |

## 5. Testing and proof

The definition of done is behavioural, on clean machines.

**Definition of done.** On each of a clean Ubuntu 24.04 LTS, Debian 12, Fedora (current) and macOS (current, Apple
silicon), the one command, one consent and the terminal finish's answers end with a session running on a project, with
no other command typed. On a remote box reached by SSH, the same holds, and the printed tunnel line opens the console. Doctor exits green apart from any WARN the person chose (for example, skipping GitHub).

**Speed target.** From the command to the terminal finish's first question in under 5 minutes on a 50 Mbit/s link, not
counting the time the person spends answering. Measured on each platform above and recorded with the release.

**Proof that runs without a human.**

- An end-to-end install job on clean Linux images with a systemd user manager, and on a macOS runner, through the
  terminal finish driven by a pseudo-terminal, with a stub `claude` standing in for sign-in, ending with a session
  started against a fixture project and the console answering.
- The fallback: an install run with `--yes` and no terminal ends with the first-run screen served, step 1 showing its
  terminal command, and `overlord setup` finishing it.
- The pipe case: the script run as `curl … | bash` and with stdin closed.
- Platform bundles: each one starts the server and the agent on its own platform without npm or a compiler present.
- Rightsizing: the decider's table of machines in, values out, including a 4 GiB, a 16 GiB, a 64 GiB and a 128 GiB
  machine and the large box today's numbers were tuned on, and on every Linux row the session and test memory caps
  summing within the machine less its reserve; an upgrade test proving an installed box's effective
  values do not change until `overlord sizing apply`; and an upgrade test proving an installed box keeps its Node.
- Doctor: a clean box with no GitHub sign-in exits 0 with a WARN.

## 6. Left to the builder

- The sizing formulas, within the rules in §2.6.
- The exact package names per distro and Homebrew formula, and the minimum OS versions.
- How the private Node is referenced by each unit, LaunchAgent and launcher.
- The first-run screen's layout, inside the design system.
- How the release workflow builds the three bundles (native runners or cross-builds).
- How the terminal finish seeds the roster's first account, and the re-runnable command's name (§2.5, §2.7).
- How the plan splits into waves.

## 7. Promise delta

This section is the design's Promise change, in the grammar the review judge parses.

```promise-delta
none - a design spec that ships no behaviour; the build pull requests of the effortless-install programme carry any Promise change
```

## Where things stand

### Agreed

- Approach A, growing the bootstrap (the operator, 2026-12-05).
- The installer installs what is missing after one ask, with a private Node and prebuilt bundles (the operator,
  2026-12-05).
- Success is the first session running (the operator, 2026-12-05).
- Rightsizing: derive from the machine, keep pinned values, re-derive on update (the operator, 2026-12-05).
- The terminal finish: sign-ins and the first project happen in the terminal; the first-run screen is a fallback (the
  operator, 2026-12-05, "the choice is 1").
- Build this as a programme (the operator, 2026-12-05). My calls D5 to D13 and D15 and the speed target in §5 are
  accepted with it, open to correction.
- Rightsizing also derives the test runs' memory cap, `CCRC_TEST_SLICE_MEMORY_MAX` (the operator, 2026-12-08: "Yes,
  add test run mem cap"), after a large fleet box's test runs were measured being killed at a pinned cap. The session
  and test caps are derived together (§2.6, my call).
- Rightsizing also derives the test runs' CPU quota, `CCRC_TEST_SLICE_CPU_QUOTA` (the operator, 2026-12-08: "Yes it
  should"), after code-map builds on the large box were measured starving in the test slice and timing out.

### Waiting on you

- Nothing at the moment.

### Later

- Phone access as part of setup, once a first session is effortless.
- The two-box layout's install, after this lands.
- macOS persistence across logout and its periodic jobs.
- A Homebrew tap and distro packages over the bootstrap.
- Shrinking the package lists as the Go core's waves switch `ccd` and `ccrc` to Go on Linux and macOS (§2.9).

---

*Written by Claude for the operator. Diagrams are Mermaid text; the Copy Mermaid button on the docs reader copies the
source.*
