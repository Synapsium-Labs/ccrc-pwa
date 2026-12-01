# Overlord wave 289, mid-turn mail revision 2: task note

This note records what the pull request of run 4578 ships, the decisions it takes, where it departs from its brief and
what fix round 1 changed, for the coordinator to fold into the programme ledger. No D-number is defined here: departures
are named by slug.

## What ships

- `docs/superpowers/specs/2026-11-19-mid-turn-mail-design.md`, rewritten in place as revision 2: every mail to a busy
  main thread is delivered at its next tool call, as `PreToolUse` `additionalContext`, never by typing into the pane.
  Appendix A keeps revision 1's design text for the hold, its decisions D1 to D15 and its red cases, verbatim.
- This note. No code, no plan, no ledger edit.

## The one thing it still needs from the harness

Claude Code passing a `PreToolUse` hook's `additionalContext` to the model with the next request. That is acceptable: it
is the hook's documented contract, PR 0 (#3063) measured it on four builds, the hook's existing advice arms already rest
on it, a failure falls back to today's idle replay with nothing lost, and the spec's §7 re-proves it on every newer
build before the switch relies on it. Everything else (staging, the claim, the delivery state, the switch) is ccrc's own.

## Decisions, one line each

| # | Decision | Reason |
|---|---|---|
| T1 | Every queued mail to a busy or waiting main thread, not only urgent, but never a fixed-line kind | The direction asks for the mail, not a warning; a held report and a provider retry keep their own rows |
| T2 | Shown only on a `PreToolUse` with no `agent_id` at all | A mail shown to the wrong reader is lost; failing toward the idle nudge loses nothing |
| T3 | Sender, subject and body, masked, fenced with backtick runs cut to eight, body cut at 2,048 bytes, block under 3,200 | Enough to act on at the next tool call, inside the hook's 4,096-byte read and far under the 10,000-character cap |
| T4 | Mail text may enter the delivery block's text, under the one untrusted renderer's fence | Attribution as today, the fence, the reader's skill still weighs it, the masker; the residual (position, forged file, relayed text) is named |
| T5 | Carrier: a staged file in `~/.cc-clips/<id>/mail/` through the agent's `writeB64` | No new op, verb or grant; a route field would copy a body into two logs |
| T6 | The claim is an atomic `mkdir` receipt, made just before the hook's one print | Parallel tool calls cannot both show one mail, and no early exit leaves a receipt |
| T7 | `delivered` with an additive `deliveredVia: 'turn'`, written once from the receipt | No new delivery state, so every reader of the vocabulary is unchanged |
| T8 | Showing delivers; the reader still acks | Skills' ack rules stay as they are |
| T9 | No nudge as new after a shown mail; today's replay stays as a reminder, at rest | One delivery, and the at-least-once backstop stays |
| T10 | Armed by a `turn-mail` row on Settings' Shadow lanes card | The existing session-gated switch for a shadow lane; census unchanged |
| T11 | E and `mailhold-notice-live` retire; `mailhold-refuse-live` stays as built | The mail replaces E's notice; A is out of this revision's scope |
| T12 | The designated Overlord stays on the idle nudge | Its operator messages move through the private store's own table |
| T13 | Typing into a running turn stays out | The rate-limit menu can turn a digit or Enter into a switch to usage credits |
| T14 | coord-deaf's clock starts at the receipt; a shown mail leaves coord-blocked's set | The coordinator's ruling of fix round 1: the mail was read |

## Departures from the brief, by slug

| Slug | What | Why |
|---|---|---|
| `decisions-numbered-t` | The decisions are T1 to T14, beside revision 1's D1 to D15 | Keeps them apart from revision 1's numbers and from ledger D-numbers |
| `measured-section-kept-short` | Revision 1's measured-wait section is kept as §9, cut to its numbers | The brief asked for revision 1's history in one short section; the measurement is the baseline the build re-measures |
| `revision-1-kept-as-appendix` | Revision 1's §3.1 to §3.5, §4 and §6 are kept verbatim as Appendix A, with a section map in §8 | Fix round 1 (F9): about 28 lines of shipped code cite revision 1 by section, and the decisions said to stand must stay in the file |
| `one-mail-per-tool-call` | The hook shows at most one mail per tool call | Fix round 1 (F3): one claim made at the print site, with one fallback envelope, keeps the claim and the print adjacent |
| `figures-parsed-not-rendered` | Both Mermaid figures parse with `mermaid.parse` (mermaid 11, under jsdom, installed in this session's scratch) and a malformed control fails; neither was rendered | No session can screenshot the Docs reader |

## For the plan that follows

- Updating the shipped citations of revision 1's sections (about 28 lines; 17 name the spec and a section on one line) to
  Appendix A's numbers is build work. Until then the spec's Table 7 resolves them.
- A `coord.db` migration for the `turn-mail` seed row and the delivery row's new columns (spec §3.3).
- The rig emitter's new text option and the parallel-calls placement arm of PR 0's reader (spec §7).

## Fix round 1 (review 4582, ruled by call 2663)

| Finding | What changed |
|---|---|
| F1, F2: trust, honestly stated | §4.1 restores revision 1's "attribution, not authentication" sentence and says the standing is as forgeable as the ingress; its residual names the forged file in the clips directory (preface and masker skipped, any standing, mode `live`, a planted receipt), says it is not a new capability class beside typing into a pane, and names the system-message position |
| F15: the harness sentence | Table 2 and §4.1 carry it as measured by review 4582 on 2.1.333 only |
| Q3 and Q1 | §11 adds Q3 (accept a session-writable carrier and a forgeable standing in the system position; recommended yes; the alternative is sender and subject only), and Q1 says a worker's mail to its coordinator is peer mail |
| F3: the claim at the print site | §3.4 steps 5 and 6: the envelope is built with a fallback, and the `mkdir` is the statement right before the hook's one print; the five exits of the hookstate build, re-measured on `main` at `8ff9f4fa5e`, each get a red case |
| F4: the stall watch moves | New §3.6 and T14: coord-deaf's 1-hour clock starts at the receipt, and the mail leaves coord-blocked's queued set; red cases for both |
| F5: renewal and designation | §3.3 tombstones every staged file of a session whose generation starts renewing or that becomes the designated Overlord; both are in §3.5's precedence list and §6. The Shadow lag wording stays |
| F6: the fence bound | §3.2 cuts every backtick run over eight to eight, pins the fixed lines at 900 bytes, and states the invariant: a block under 3,200 bytes, its file under 3,300, inside the 4,096-byte read (which runs under `LC_ALL=C`) |
| F7, F8: the rig and the evidence | §7 names the emitter's missing text option, sets the parallel-calls pass condition and its reader arm, counts five scenarios, drops the receipts-without-a-log-line metric and adds one Live observation (receipt to ack); §3.5 corrects the fallback bound (after the turn in a long one, up to 10 minutes in a short one) |
| F9: citations and decisions | Appendix A keeps revision 1's design text, D1 to D15 and red cases verbatim (diffed against the blob at `0182886823`, blank lines aside); §8's Table 7 maps every revision 1 section |
| F10 | §3.3 names the migration and the workspace verbs' confirmation tokens as a second, fail-closed reader of the clips directory; Table 5 says so too |
| F11 | Figure 2 stages in Shadow and Live and tells the shown receipt from the would receipt; §1.1 and §3.5 use the per-role quiet time (`mailPace`: 15 s for a coordinator, 60 s for a worker); the urgent sentence says the hold refuses only while armed; §3.1 places staging after `pending-ask`, the renewal hold and the designation read |
| F12 | The cost cite is PR 5's Table 3 (about 6 ms, with its load caveat); T4 is scoped to the delivery block, A's texts stay id-only; the retired marker's red case reads "no code line"; §3.1 and §6 cover the fixed-line kinds, with a red case for a held report |
| F13 | The three dropped Later items are back; the header has a Linear field; In short is six bullets; §8 to §11 open with an intro sentence |
| F14 | §3.2 says the subject cut never fires (the ingress refuses a subject over 200 bytes) and states the unstripped control, ANSI, bidirectional and zero-width characters as a gap, listed under Later |
| F16 | §3.3 gives the tombstone's order (after the commit it follows) and re-asserts it each pass, at most once a minute, while the listing shows the file; the preface now says "weigh it as you would the same mail read with mail inbox" |
| F17 | The departure `arm-on-the-shadow-lanes-card` is dropped: the card is Settings |

## Questions only the operator can answer

1. Show the body of mail from a peer session in a turn too (recommended), or only its sender, subject and fetch command?
   A worker's mail to its coordinator is peer mail here.
2. Keep the designated Overlord on the idle nudge only (recommended for revision 2), or show it mail mid-turn too?
3. Accept a carrier any session of the box can write, and a standing as forgeable as the ingress, for text shown in the
   system position (recommended, yes, with the residual named), or show the sender and subject only, for every sender?

## Checks run

- Both Mermaid figures parse; a deliberately broken block fails the same check.
- Appendix A diffs clean against revision 1's text at `0182886823`, blank lines aside.
- The spec holds no D-number, no `file:line` citation and no private name (a grep of the file).
- No test suite: the change is two Markdown files. CI's docs-only run is the arbiter.
