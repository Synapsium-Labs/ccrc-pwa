<div align="center">

# Overlord ADE

**The ultimate tool for an agentic solo developer.**

Built for work that takes days, weeks or months, not minutes or hours.

[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](#license)
[![Self-hosted](https://img.shields.io/badge/self--hosted-8b5cf6.svg)](#quickstart)
[![No telemetry](https://img.shields.io/badge/telemetry-none-64748b.svg)](docs/manual/README.md#privacy)
[![Installable app](https://img.shields.io/badge/installable%20app-f59e0b.svg)](#quickstart)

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

**Work stays on the right account.** Each account you sign in with is a lane. Put a project
and its accounts in a pool, and its sessions never leave it: your employer's work stays on
your employer's account, a client's work on that client's. When a pool runs out of room, the
session stops and tells you. It never crosses over.

**Your fleet in your pocket.** An installable app, served by your own box. Answer a
question from the lock screen, read a transcript as it is written, open a terminal on the
real session.

As of December 2026 we found no other tool that puts every wave of a plan past an
independent reviewer.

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

Overlord was called ccrc until 2026-12. The old names keep working: `ccrc`, `ccd` and
`ccrc-api` run wherever they are installed, and where `overlord`, `ovd` or `overlord-api` is
placed beside one, the two names run the same installed file.

## Learn more

- [The manual](docs/manual/README.md): install, accounts and pools, programmes, security
  and architecture.
- [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Code of conduct](CODE_OF_CONDUCT.md)

## License

AGPL-3.0. Run it for yourself and your own fleet freely. If you change it and let other
people use it over a network, share your changes. See [LICENSE](LICENSE), and the
manual for third-party notices.
