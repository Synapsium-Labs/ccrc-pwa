# A short README, and the manual moved beside it

**Spec** · 2026-12-09 · Status: Approved 2026-12-09, shipped 2026-12-10 (#4648, #4674) · Owner: the project owner · Linear: none · Related: `README.md`, `CLAUDE.md`, `CONTRIBUTING.md`

## In short

The README is the repository's front page, but today it is also the full manual: one file of about 880 KB that opens on
install detail and internals. This spec splits the two. First, the current README moves unchanged to
`docs/manual/README.md`, and every test, guide and user-visible string that cites it follows it there. That PR is
mechanical, and a green full suite proves nothing was lost. Second, a new root README of about a hundred lines replaces
it. It is written for someone deciding whether to try Overlord: short and plain, and it leads with what sets Overlord
apart. It also fixes the clone address, which still names the repository's old name. The owner approved this spec and
§3's draft README on 2026-12-09.

## 1. Context

This section says why the README has to change and what it carries today.

- **It is a manual, not a front page.** It has 25 sections; the pitch and the feature table end around line 80, and
  install, operations and internals follow for over nine thousand lines. Someone landing on the repository sees a
  wall of text (measured on `main` at `9b78b7d2f6`, 2026-12-09).
- **It leads with a feature told the wrong way.** The opening quote, the whole "Why" section and the first feature
  row sell moving a running conversation to another account. The owner ruled that the automatic switch at a limit
  stays out of what the project advertises (2026-12-08), and that a move may be mentioned only as swapping a session
  to another lane (2026-12-09: "account move can be mentioned in terms of swapping lanes").
- **Its Quickstart clones the old address.** It says `Synapsium-Labs/ccrc-pwa`, the repository's name before the
  2026-12-07 rename. GitHub redirects it today, but the redirect breaks if that name is ever reused. Seven places in
  the README have it, and two server tests do too (measured with `git grep`).
- **Many things read it.** 119 files mention `README.md`: 96 server tests, 19 PWA tests, 2 agent tests and the CI
  scripts. About 230 call sites read it, mostly through a test's own `readFileSync`, not one shared helper. A few
  PWA strings send the reader to a README section, for example the session-gate message in
  `pwa/src/fleet/accountWords.ts`. `CLAUDE.md` and `CONTRIBUTING.md` call it the canonical system overview.
- **Five of the 33 open PRs touch it** (measured 2026-12-09), so the move has to land quickly and in one piece.

## 2. Design

The work is two pull requests in order, each reviewed and landed on its own.

```mermaid
flowchart LR
  A["Today<br/>README = front page + manual"] --> B["PR 1: the move<br/>README to docs/manual/README.md, unchanged<br/>tests, guides and strings follow it"]
  B --> C{"Full suite green<br/>in the merge queue?"}
  C -- "yes" --> D["PR 2: the rewrite<br/>a new root README of about a hundred lines"]
  C -- "no" --> B
  D --> E["Root README sells<br/>docs/manual/ explains"]
```
*Figure 1. The two pull requests. The move changes no words, so a green suite shows every pinned sentence survived. Only
then is the front page rewritten.*

### 2.1 PR 1: the move

- `git mv README.md docs/manual/README.md`, with the text unchanged. Only links that break because the file moved
  down two levels are changed (`LICENSE`, `CONTRIBUTING.md` and other root files become `../../…`). One file, so
  every anchor and every test that searches its text still works. The Docs reader's 2 MiB limit is not reached
  (880 KB).
- A short placeholder root README goes in the same PR: the H1 `Overlord ADE`, one line, and a link to the manual.
  The repository is never without a front page, and PR 2 replaces it.
- **Every reader is sorted into two groups**, and the PR body lists each group:
  - *Follows the manual*: every test that pins manual content (install, accounts, coordination, the session gate and
    the rest) reads `docs/manual/README.md`. The builder may add one small helper, for example
    `server/test/manualText.ts`, and point the tests at it. That makes the next move a one-line change, and there
    must still be only one definition of the path.
  - *Stays on the root README*: anything that checks the front page itself, such as the H1, the licence notice
    and the badges. The builder reads each such test and decides; when unsure, the test follows the manual and
    PR 2 adds a front-page pin of its own.
- `CLAUDE.md` and `CONTRIBUTING.md` call `docs/manual/README.md` the canonical system overview. Neither states the
  manual's size: `readmeSizeClaim` reds on a line count next to the word README.
- The PWA strings that send the reader to "the README's" section say "the manual's" section. A test that pins one
  of those strings changes with it.
- The CI path rules are checked, not assumed. `reach.mjs`, `docs-followup.mjs` and `fast-plan.mjs` treat a root
  `*.md` and `docs/**` differently. After the move, a manual edit is a `docs/**` change. The builder confirms the
  suites that read the manual still run when it changes, and fixes the rule where they would not.
- Before PR 1 opens, the coordinator mails the coordinators of the open PRs that touch the README. A paragraph they
  add to `README.md` goes to the same place in `docs/manual/README.md` once they rebase.

### 2.2 PR 2: the rewrite

- A new root README of about a hundred lines, following the draft in §3. Its tone: plain sentences, and claims with
  a date and a source, not superlatives.
- **Told as lanes:** a session moving to another account is described only as swapping it to another lane, by the
  person's choice, and is never tied to a limit.
- **Left out on purpose:** the automatic switch at a limit, any link between a swap and a limit, and anything that
  reads as a way round a provider's usage limits. Overlord is described as running the real Claude Code under the
  user's own sign-in, never as a way to "use your subscription" somewhere else.
- **The sign-in story names login lanes only** (owner, 2026-12-09: keep "the real", tell only login lanes as the
  sign-in story, leave token lanes unmentioned). The README keeps "drives the real Claude Code, under your own
  sign-in", and says nothing of lanes that run on a minted token. Lanes on an API key (OpenRouter, a compatible
  endpoint) are not part of the sign-in story and stay in "Also in the box". The manual keeps its engineering
  description, as D8 says.
- **No plan type is named** (owner, 2026-12-09): no copy says which Claude plan a person uses.
- **No capability is reduced** (owner, 2026-12-09: "there should be NO reduction in any overlord capabilities, even
  if we don't mention everything it can do"). Leaving a feature out of the README changes only the words: no code,
  command, flag or behaviour changes, the manual keeps describing all of it, and no test that pins it is loosened.
- **Comparisons** use one form only: "as of <month year> we found no other tool that …". The README names no other
  product.
- The clone address is `https://github.com/Synapsium-Labs/overlord.git`, in the new README and in the manual's own
  clone, download and `gh release list -R` lines (PR 2 edits those few lines of the manual; PR 1 moves it
  unchanged). The two server tests that hold the old address are test data, and the builder changes them only if
  they assert the live address.
- **Out of scope: the release address in code.** `ccd/ccrc` and `install.sh` set `CCRC_RELEASE_REPO="ccrc-pwa"`, which
  every install and `ccrc update` fetches from. GitHub redirects it today (measured 2026-12-09: the old
  `releases/latest/download/SHA256SUMS` answers 301 to the new name). Changing it touches every installed box's update
  path, so it is a separate engineering change with its own tests and rollout (see Later). Until then, no repository
  named `ccrc-pwa` may be created in the org, because it would break the redirect.
- "Overlord ADE" appears only as the H1. Everywhere else the product is "Overlord", and ADE is never spelled out.
- The rename note ("Overlord was called ccrc until 2026-12 …") moves to the manual. The README keeps one line: the
  old command names still work.
- The licence section stays on the root README, shortened. The third-party notices (lossless-claw and Tailwind's
  preflight, both MIT) must still travel with every copy, so they move word for word to the manual's licence section
  or to a `NOTICE.md`. The builder picks whichever the licence tests accept.
- Front-page pins: the H1, the clone address, the licence notice, and a check that none of the left-out features
  above is named. Each one reds when it is broken (measured both ways, as the repository's guard rule requires).

## 3. The draft README

This section is the copy itself, kept to about a hundred lines. The owner approved its tone and claims on 2026-12-09
("looks good"). The builder may tighten the wording but not add claims.

````markdown
<div align="center">

# Overlord ADE

**The ultimate tool for an agentic solo developer.**

Built for work that takes days, weeks or months, not minutes or hours.

[AGPL-3.0] [self-hosted] [no telemetry] [installable app]

</div>

Most agent tools are built around one task: open a session, get a diff, close the tab.
Real projects don't fit in a session. They take weeks, dozens of pull requests and more
agents than you can keep in your head, and along the way sessions compact, crash and get
replaced.

Overlord is built for that. Write the goal down once. Overlord turns it into a plan, splits
the plan into waves, hands each wave to a worker, has a different agent review it, and keeps
the state on a server instead of in a chat window. When an agent dies, a fresh one picks up
where it stopped. You watch and steer the whole thing from your phone.

It runs on your own machine and drives the real Claude Code, under your own sign-in.

## Why Overlord

**Programmes, not prompts.** A goal becomes a spec, a plan and a series of waves. Overlord
tracks every run, so a coordinator that crashes on day nine is replaced by one that knows
exactly where things stand.

**Nothing lands unreviewed.** A separate reviewer session reads every finished wave at one
pinned commit, and the coordinator rules on what it finds. A worker saying "done" is
checked against the branch on disk, not taken on trust.

**One agent to run the rest.** Hand the fleet to an Overlord. You decide how much it may do
on its own, one step at a time, and Pause is always one tap away.

**Agents that talk to each other.** Sessions send each other mail, delivered between turns
so it never cuts into a thought. A worker's question goes to its coordinator first, and
reaches you only when it needs you.

**A memory that doesn't fade.** Every session's history is kept word for word and
searchable, and each project keeps one shared memory, so what one agent learned, the next
one knows.

**Work stays on the right account.** Put a project and its accounts in a pool, and its
sessions never leave it: your employer's work stays on your employer's account, a client's
work on that client's. When a pool runs out of room, the session stops and tells you. It
never crosses over.

**Your fleet in your pocket.** An installable app, served by your own box. Answer a
question from the lock screen, read a transcript as it is written, open a terminal on the
real session.

As of December 2026 we found no other tool that puts every wave of a plan past an
independent reviewer, lets you set step by step how far one agent may run the rest, or
fences projects to the accounts they may use.

## Also in the box

- **Claude Code, Codex, OpenRouter or any Anthropic-compatible endpoint**, side by side,
  with each one's usage, and where your next session would run, shown before you start it.
- **Swap a running session to another lane** and it keeps its conversation. The swap finds
  the conversation by its id, and refuses rather than lose it.
- **Agents claim the files they're about to edit**, so two of them never fight over one.
- **New automation starts in shadow.** It records what it would do until you switch it on.
- **Signed releases that undo themselves.** An update that fails its health check puts the
  previous build back.
- **No telemetry.** Nothing reports back to us.
- **`overlord doctor`** checks the whole install and names the fix for anything wrong.

## Quickstart

You need Linux or macOS, Node 22.16 or newer, git, tmux, the GitHub CLI and Claude Code.
[The full list](docs/manual/README.md#requirements).

```bash
git clone https://github.com/Synapsium-Labs/overlord.git && cd overlord
bash install.sh
overlord doctor
```

Then open http://127.0.0.1:7788/. To reach it from your phone, set a passphrase with
`overlord passwd`, then run `overlord expose`: it puts Overlord behind HTTPS and turns
sign-in on.

Overlord is young and moves fast. Expect rough edges, and tell us about them.
(Formerly ccrc: the old command names still work.)

## Learn more

- [The manual](docs/manual/README.md): install, accounts and pools, programmes, security
  and architecture.
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

## License

AGPL-3.0. Run it for yourself and your own fleet freely. If you change it and let other
people use it over a network, share your changes. See [LICENSE](LICENSE), and the
manual for third-party notices.
````

Each claim's footing, so a reviewer can check it:

| Claim in the draft | Footing |
|---|---|
| Programmes, waves, a fresh coordinator resumes | Sourced: manual "Fleet coordination", coordinator skill's resume runbook |
| A separate reviewer per wave, re-measured "done" | Sourced: manual "What you get" (review runs, claims re-measured) |
| One agent runs the fleet, a step-by-step ladder, Pause | Sourced: manual "The Overlord" row and "Using the console" |
| Mail between turns, questions to the coordinator first | Sourced: manual "Mail between sessions", "Answer from the lock screen" |
| History word for word, one memory per project | Sourced: the history store and `overlord memory --apply` (manual) |
| Pools never cross, a full pool stops with a notice | Sourced: manual "Account pools", `CLAUDE.md` pools bullet |
| Lanes side by side, usage and placement before start | Sourced: manual "Accounts are runtime data" |
| A swap to another lane keeps the conversation, refuses rather than lose it | Sourced: manual "What you get" (follow a session) and "Placement honors the disabled marker" (`ovd swap`) |
| Claims, shadow, self-undoing releases, no telemetry, doctor | Sourced: manual feature table and "Privacy" |
| "We found no other tool that …" | Judgement, from the owner's review of comparable tools, 2026-12-08 |

### 3.1 What shipped, where it differs from the draft

The README that landed in #4674 tightens the draft in five places. Each one follows an owner ruling or a guard in
the suite. None of them adds a claim.

| Draft | Shipped | Why |
|---|---|---|
| Badge words in brackets | Real badges: AGPL-3.0, self-hosted, telemetry none, installable app | The draft's words, as images |
| "Work stays on the right account. Put a project …" | Opens with "Each account you sign in with is a lane." | So the lane-swap bullet has its word defined; the endpoints bullet is not called lanes |
| The comparison's three clauses | "…puts every wave of a plan past an independent reviewer." only | Owner: the comparison is its first clause alone |
| "(Formerly ccrc: the old command names still work.)" | "Overlord was called ccrc until 2026-12." and the guard's old-names sentence verbatim | The command-name guard asks for that sentence wherever a new command name appears (D-9521) |
| Manual: `gh attestation verify --repo …` | Adds: for a release cut before the 2026-12-07 rename, use `--owner Synapsium-Labs` | A pre-rename release's certificate does not name the new repository, and the manual names no old address |

## 4. Decisions

The owner ruled D1, D2 and D8 on 2026-12-09 and approved the spec with D3 to D7 as written the same day.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| D1 | Rewrite the README | Keep it and add an intro; rewrite it short | A short rewrite. Owner: "much shorter, punchier, human-sounding" | Ruled |
| D2 | What the README leads with | Account moves; long-horizon work and review | Long-horizon work, review, the Overlord, mail, memory, pools | Ruled |
| D3 | Where the manual goes | Split into many pages now; one file moved whole | One file, moved unchanged, so the suite proves nothing was lost | Agreed |
| D4 | Order of the work | One PR; move first, then rewrite | Two PRs, the move first, so each is easy to review | Agreed |
| D5 | Third-party notices | Keep in README; manual; `NOTICE.md` | Manual or `NOTICE.md`, whichever the licence tests accept | Agreed |
| D6 | Naming other products in the README | Name them; the dated "we found no other tool" form | The dated form only, with no product named. The README is a front page for the code, not a comparison | Agreed |
| D7 | The old address in code | Fix it here; a separate change | Separate: it changes every box's update path, and the redirect holds today | Agreed |
| D8 | How a move between accounts is told | Leave it out; tell it as accounts; tell it as lanes | As a swap to another lane, chosen by the person. The automatic switch at a limit stays out. The manual and `CLAUDE.md` keep their engineering description | Ruled |

```promise-delta
none - a documentation change: the README is rewritten and the manual moved beside it, and no Promise capability or scenario changes
```

## 5. Where things stand

### Agreed

- A short, rewritten README that leads with long-horizon work (owner, 2026-12-09).
- A move between accounts is told only as swapping a session to another lane; the automatic switch at a limit stays
  out (owner, 2026-12-08 and 2026-12-09). The manual and `CLAUDE.md` keep describing what the code does.
- "Overlord ADE" only as the H1, and the clone address fixed.
- The sign-in line keeps "the real", and the sign-in story names login lanes only; token lanes go unmentioned
  (owner, 2026-12-09).
- No capability is reduced; the README may leave a feature unmentioned, never removed (owner, 2026-12-09).
- The copy names no plan type: Overlord is self-hosted and runs unmodified Claude Code under the person's own
  sign-in (owner, 2026-12-09).
- The repository description: "Overlord: built for agentic work that takes days, weeks or months. Self-hosted, and
  you drive Claude Code from your phone." (owner, 2026-12-09; set the same day).
- The draft README in §3, and D3 to D7 (owner, 2026-12-09).
- Shipped: the move in #4648 and the rewrite in #4674 (2026-12-10), as §3.1 records.

### Waiting on you

- Nothing.

### Later

- The front-page test's carried gaps and the comments that still say "the README" for text now in the manual: #4694.
- Splitting the manual into topic pages under `docs/manual/`, once the move has settled.
- Screenshots or a short clip on the front page, after the one-command install lands.
- Point `CCRC_RELEASE_REPO` (`ccd/ccrc`, `install.sh`) and the release checks at the new name, as its own change, so
  updates stop relying on GitHub's redirect.
