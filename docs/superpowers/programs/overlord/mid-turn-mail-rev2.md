# Overlord wave 289, mid-turn mail revision 2: task note

This note records what the pull request of run 4578 ships, the decisions it takes and where it departs from its brief,
for the coordinator to fold into the programme ledger. No D-number is defined here: departures are named by slug.

## What ships

- `docs/superpowers/specs/2026-11-19-mid-turn-mail-design.md`, rewritten in place as revision 2: every mail to a busy
  main thread is delivered at its next tool call, as `PreToolUse` `additionalContext`, never by typing into the pane.
- This note. No code, no plan, no ledger edit.

## The one thing it still needs from the harness

Claude Code passing a `PreToolUse` hook's `additionalContext` to the model with the next request. That is acceptable: it
is the hook's documented contract, PR 0 (#3063) measured it on four builds, the hook's existing advice arms already rest
on it, a failure falls back to today's idle nudge with nothing lost (the shown mail stays unacked and replays at idle),
and the spec's §7 re-proves it on every newer build before the switch relies on it. Everything else (staging, the claim,
the delivery state, the switch) is ccrc's own.

## Decisions, one line each

| # | Decision | Reason |
|---|---|---|
| T1 | Every queued mail to a busy or waiting main thread, not only urgent | The direction asks for the mail, not a warning |
| T2 | Shown only on a `PreToolUse` with no `agent_id` at all | A mail shown to the wrong reader is lost; failing toward the idle nudge loses nothing |
| T3 | Sender, subject and body, masked, fenced, body cut at 2,048 bytes, block at most 3,000 | Enough to act on at the next tool call, far under the 10,000-character cap |
| T4 | Mail text may enter hook text, under the one untrusted renderer's fence with a mail preface | Attribution as today, the fence, the reader's skill still weighs it, the masker; the system-message residual is named |
| T5 | Carrier: a staged file in `~/.cc-clips/<id>/mail/` through the agent's `writeB64` | No new op, verb or grant; a route field would copy a body into two logs |
| T6 | The claim is an atomic `mkdir` receipt beside the file | Parallel tool calls cannot both show one mail, and the server reads the receipt back |
| T7 | `delivered` with an additive `deliveredVia: 'turn'`, written once from the receipt | No new delivery state, so every reader of the vocabulary is unchanged |
| T8 | Showing delivers; the reader still acks | Skills' ack rules stay as they are |
| T9 | No nudge as new after a shown mail; today's replay stays as a reminder | One delivery, and the at-least-once backstop stays |
| T10 | Armed by a `turn-mail` row on the Shadow lanes card | The existing owner of shadow-lane switches; no new door, census unchanged |
| T11 | E and `mailhold-notice-live` retire; `mailhold-refuse-live` stays as built | The mail replaces E's notice; A is out of this revision's scope |
| T12 | The designated Overlord stays on the idle nudge | Its operator messages move through the private store's own table |
| T13 | Typing into a running turn stays out | The rate-limit menu can turn a digit or Enter into a switch to usage credits |

## Departures from the brief, by slug

| Slug | What | Why |
|---|---|---|
| `arm-on-the-shadow-lanes-card` | The brief named the coordination switches' pattern (a session-gated route, a store row, the census). The spec uses a row on the existing Shadow lanes card instead, whose door (`POST /api/coord/lane-arm`) is already in the census | CLAUDE.md's consolidate rule: the card is the existing owner of a shadow lane's switch, and a door of its own would be a parallel mechanism. The census sentence does not change |
| `decisions-numbered-t` | The decisions are T1 to T13, beside revision 1's D1 to D15 | Keeps them apart from revision 1's numbers and from ledger D-numbers |
| `measured-section-kept-short` | Revision 1's measured-wait section is kept as §9, cut to its numbers | The brief asked for revision 1's history in one short section; the measurement is the baseline the build re-measures |
| `peer-body-is-an-operator-question` | The spec shows every sender's body, as the brief scopes, and asks the operator whether a peer's body should show | A peer's text now arrives as a system message, a trust posture only the operator can set |
| `figures-parsed-not-rendered` | Both Mermaid figures parse with `mermaid.parse` (mermaid 11, under jsdom, in scratch) and a malformed control fails; neither was rendered | No session can screenshot the Docs reader |

## Questions only the operator can answer

1. Show the body of mail from a peer session in a turn too (recommended), or only its sender, subject and fetch command?
2. Keep the designated Overlord on the idle nudge only (recommended for revision 2), or show it mail mid-turn too?

## Checks run

- Both Mermaid figures parse; a deliberately broken block fails the same check.
- The spec holds no D-number, no `file:line` citation and no private name (a grep of the file).
- No test suite: the change is two Markdown files. CI's docs-only run is the arbiter.
