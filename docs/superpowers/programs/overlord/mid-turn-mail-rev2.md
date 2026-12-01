# Overlord wave 289, mid-turn mail revision 2: task note

This note records what the pull request of run 4578 ships, the decisions it takes, where it departs from its brief and
what each fix round and the operator's answers changed, for the coordinator to fold into the programme ledger. No D-number is defined here: departures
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
| T3 | Sender, subject and body, masked, then cut (subject 200 bytes, body 2,048), fenced with backtick runs cut to eight, block under 3,300 | Enough to act on at the next tool call, inside the hook's 4,096-byte read and far under the 10,000-character cap |
| T4 | Mail text may enter the delivery block's text, under the one untrusted renderer's fence | Attribution as today, the fence, the reader's skill still weighs it, the masker; the residual (position, forged file, relayed text) is named |
| T5 | Carrier: a staged file in `~/.cc-clips/<id>/mail/` through the agent's `writeB64` | No new op, verb or grant; a route field would copy a body into two logs |
| T6 | The claim is an atomic `mkdir` receipt, made just before the hook's one print | Parallel tool calls cannot both show one mail, and no early exit leaves a receipt |
| T7 | `delivered` with an additive `deliveredVia: 'turn'`, written once from the receipt | No new delivery state, so every reader of the vocabulary is unchanged |
| T8 | Showing delivers; the reader still acks | Skills' ack rules stay as they are |
| T9 | No nudge as new after a shown mail; today's replay stays as a reminder, at rest | One delivery, and the at-least-once backstop stays |
| T10 | Armed by a `turn-mail` row on Settings' Shadow lanes card | The existing session-gated switch for a shadow lane; census unchanged |
| T11 | E and `mailhold-notice-live` retire; `mailhold-refuse-live` stays as built | The mail replaces E's notice; A is out of this revision's scope |
| T12 | The designated Overlord is staged and shown mail mid-turn like any session (the operator's answer, reversing the recommendation), once its `inbox` door is extended to read and ack generic mail and the Overlord design's §3.8 is amended; its operator messages and the other fixed-line kinds are never staged | The operator's answer to §11 Q2; operator messages move through the private store's own table |
| T13 | Typing into a running turn stays out | The rate-limit menu can turn a digit or Enter into a switch to usage credits |
| T14 | coord-deaf's clock starts at the receipt; a shown mail leaves coord-blocked's set | The coordinator's ruling of fix round 1: the mail was read |

## Departures from the brief, by slug

| Slug | What | Why |
|---|---|---|
| `decisions-numbered-t` | The decisions are T1 to T14, beside revision 1's D1 to D15 | Keeps them apart from revision 1's numbers and from ledger D-numbers |
| `measured-section-kept-short` | Revision 1's measured-wait section is kept as §9, cut to its numbers | The brief asked for revision 1's history in one short section; the measurement is the baseline the build re-measures |
| `revision-1-kept-as-appendix` | Revision 1's §3.1 to §3.5, §4 and §6 are kept verbatim as Appendix A, with a section map in §8 | Fix round 1 (F9): about 28 lines of shipped code cite revision 1 by section, and the decisions said to stand must stay in the file |
| `one-mail-per-tool-call` | The hook shows at most one mail per tool call | Fix round 1 (F3): one claim made at the print site, with one fallback envelope, keeps the claim and the print adjacent |
| `in-short-longer-than-template` | "In short" is six bullets of about thirteen sentences, against the template's three to six sentences | The revision decides a trust posture, a carrier, a delivery rule and a switch; each bullet is one of those, and cutting further would drop what the operator approves |
| `appendix-after-where-things-stand` | Appendix A follows "Where things stand", which the template makes the closing section | Fix round 1 (F9) asked for revision 1's text to stay in the file; putting it last keeps revision 2's reading order intact |
| `figures-parsed-not-rendered` | Both Mermaid figures parse with `mermaid.parse` (mermaid 11, under jsdom, installed in this session's scratch) and a malformed control fails; neither was rendered | No session can screenshot the Docs reader |

The base note's slug `peer-body-is-an-operator-question` is no longer listed: showing every sender's body is the brief's
own scope, so it was never a departure, and asking the operator about it is §11 Q1, not a change to the brief.

## For the plan that follows

- Updating the shipped citations of revision 1's sections (about 27 lines, by a plain search outside `docs/`) to Appendix
  A's numbers is build work. Until then the spec's Table 7 resolves them.
- A `coord.db` migration for the `turn-mail` seed row and the delivery row's new columns, `shownAt` among them (spec
  §3.3).
- The rig emitter's new text option and the parallel-calls placement arm of PR 0's reader (spec §7).

Round 3's carries (review 4596), for the build plan; this revision does not fix them:

- Q3 option (c) names no cost (it leaves the operator's direction unmet and §9's measured waits in place), and answer (b)
  removes Q1's question, since no body is shown for any sender.
- Figure 2 still reads "busy or waiting" and shows tombstone then one read; §3.3 and §3.5 say "waiting with no recorded
  ask" and read, tombstone, read again. The decisions table's T1 row here says "busy or waiting" too.
- §3.5's "the one residual" and §3.3's "the one remaining window" are not one each. An empty file can also be a
  `writeB64` in flight (it truncates, then writes), which a `Stop` listing may tombstone with its receipt unread; and on
  the nudge path a `Stop` between the tombstone and the second read can remove a receipt, so the mail may be shown twice.
  Both are bounded and inside at-least-once. §3.6's "Q1 narrows what is shown to fixed fields" should read "Q1 narrows a
  peer's mail to sender and subject, or Q3 is answered (b)".
- Appendix A's intro says only headings gained an `A.` prefix, but A.1.2's heading is new and A.4 and A.6 sit one level
  lower.
- This note's opening line, its T14 reason ("read", where the spec says "shown") and the
  `revision-1-kept-as-appendix` row (no A.1.2, "about 28 lines" against 27) are stale.
- §6's stall-watch red case: deleting the `deliveredAt` write reds coord-deaf, and deleting the state move reds
  coord-blocked (`stallCoordHeld` reads the state only); each half needs its own mutation.
- §3.4 step 3's Shadow skip needs the mode, which lives in the header: carry the mode in the file name, or state the scan
  and its cost (up to eight bounded reads per call) in §3.9.
- §3.2's 3,268 has 20 bytes of unexplained slack (measured worst block 3,142, or 3,154 with nine-backtick fences); name
  it or drop it.
- `MAIL_REPLAY_MS` is defined in `shared/api.ts`, not `delivery.ts` as §1.1 says.
- Staging needs its own handover test: export `HANDOVER_STATES` (module-private in `renewalFeed.ts`) or a named
  predicate beside `renewalHoldsMail`, and share it. A failed generation read holds nothing at the gate, so staging holds
  that pass.
- Say whether staging matches the raw `FIXED_LINE_MAIL` table or `fixedLineMailOf`: three rows are designated-only, so
  the red case "each of the six kinds is never staged" is vacuous for them unless it takes the raw match.
- The gate refuses earlier for more than the four filters §3.1 names (same sweep, in flight, cooldown, hibernated, tmux
  and no-pane states, no config dir, turn-mark-unreadable), and `not-idle` also covers a null live read, so staging
  reads the live word itself.
- A body holding a NUL byte reads as torn on every call: strip or refuse NUL when rendering. The subject cut has no
  marker.
- `untrustedBlock`'s own cut line differs from §3.2's: cut the body before calling it, or reword. A cut after masking can
  land inside the mask marker (no secret byte survived in the review's run); pin it in a test or say the fragment is
  expected.
- The 10-digit delivery id is the marker grammar's bound, not the store's: an 11-digit id falls back to the nudge, which
  is safe; say so.
- `shownAt` is already a local name in the ledger code (`operatorShownAt`); a turn-prefixed column name may keep one
  vocabulary per context. Say whether `MailSummary` serves it (§7's observation is server side and needs no wire field).
- Item, call, review and run numbers in a public spec are the deployment's own ledger ids, within precedent; a public
  reader cannot resolve them.

Check 4600's carries (call 2694), for the build plan as well:

- §7's Live observation, filtered alike, still hides what it exists to see: a reader who ignores a mail is replayed and
  drops out, and a mail never acked has no ack time, so the share acked within ten minutes is high on both sides almost
  by construction. Both sides are cut at their first rest after ten minutes, and an ack that lands before the lane reads
  the receipt leaves no turn-side `shownAt`. Show the share replayed and the share never acked beside the median on each
  side, record `shownAt` even when an ack came first, and say both sides use the same rule.
- Under (b) the header adds up to 256 bytes, so §3.2's "file under 3,400 bytes" fails (about 3,601 with a 255-byte
  sender; it still fits the 4,096-byte read). Say whether (b) still stages the block, and that the hook also reads the
  lease and the mode.
- Table 4's "Q3 rules this shape out" should read "rules it out as an answer to the trust question": Q1 still offers
  sender and subject for a peer's mail.

Check 4611's carries (call 2721), for the build plan as well:

- The reason §3.1 gives for "an unmeasured designation stages nothing" is not the sweep's: the mail sweep returns for
  every session when the designation read is unmeasured, before any row is matched. §3.5's order (renewal hold, then
  designation) is the reverse of the code's read order (designation first). Say the sweep's reason and its order.
- The designation tombstone rests on the in-process designation episode, so a change while the server is down is
  missed; and after a change the old Overlord session's pending timer and inbox-wake rows read as generic and could be
  staged to it. Re-read the designation at start, and hold those rows.
- Measure whether `PreToolUse` fires on the Overlord's door-process tool calls, and say what the stall watch does with a
  mail shown to the Overlord and never acked.
- Staging a relay the Overlord sent writes its text to a file any same-user session can read, beside the Overlord
  design's rule that mail from or to `overlord` is served only to its recipient (H7). Give it a line in §4.1.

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

## Fix round 2 (review 4588, ruled by call 2671)

| Finding | What changed |
|---|---|
| F4: Q3 rewritten | §11 Q3 says the hook prints the staged block as is, so sender-and-subject does not close the forged-file residual; names the hook-feedback-as-user sentence (2.1.333 only) in its own text; replaces "out of reach in plain shell" with what was weighed (a signature check, unmeasured, an extra tool per call, helping a two-box fleet only); offers (a) accept, recommended, (b) the fixed-fields shape, (c) do not ship. A paragraph describes (b) so the design is ready for it. §4.1 carries the same weighing |
| F3: the handover ask | §3.1, §3.5 and §6: the operator's handover ask is never staged while the generation is `draining` or `checkpointed`; it stays on the idle path, so no stage-then-tombstone loop |
| F5: the receipt's own time | `shownAt`, written once from the receipt and never moved by a replay, in §3.3's columns and the migration, in §3.5, and §7's Live observation measures from it (nudged mail compared only where never replayed) |
| F1: the subject cut | §3.2 cuts the subject after the masker at 200 bytes, never inside a character; the fixed-line sum is 1,000 bytes for a 255-byte sender id and 10-digit delivery ids; the block is under 3,300 bytes and the file under 3,400; red case for a masked 200-byte subject |
| F2: the dialog | §3.1 and §6: a dialog with a recorded ask holds the row `pending-ask`; only `waiting` with no recorded ask is staged; a file staged before a dialog opened stays and is shown after it closes |
| F6 | Every tombstone, whatever its trigger, now follows a read of the listing that records any shown receipt; the nudge path reads, tombstones and reads again; the housekeeping sentence is narrowed to what that guarantees, with the one remaining window named |
| F7 | §6 has red cases for the tombstone after a row goes terminal and after a receipt is recorded |
| F8 | §3.4 step 3 says the scan skips a `.shown` receipt always and a `.would` receipt only in a `shadow` file; step 4 says Shadow's claim sits early and does not exercise Live's order |
| F9 | The torn-file metric is dropped (a torn read logs nothing) |
| F10 | The stall-watch red cases run through the receipt writer, and deleting its `deliveredAt` write reds them |
| F11 | "No sooner than ten minutes after the receipt, and only at rest" |
| F12 | Staging carries its own `FIXED_LINE_MAIL` match (only the report's hold is ahead of the gate); §1.1 names six kinds, spot-probe included |
| F13 | The per-section cite split is dropped ("about 27 lines, by a plain search outside `docs/`"); step 6 says "last `PreToolUse` print" |
| F14 | Table 7 maps revision 1's §1.2 to the blob, with its subagent paragraph carried verbatim as Appendix A.1.2, and gives revision 1's §5 a row |
| F15 | This note says why `peer-body-is-an-operator-question` is no longer a departure |
| F16 | The two template departures are recorded above |
| F17 | §3.6 says "shown", and that T14 is read again if Q1 or Q3 narrows what is shown |

## Fix round 3 (review 4596, ruled by call 2689)

| Finding | What changed |
|---|---|
| F1: option (b) made true | §11's (b) paragraph: the header gains a sender field, so (b) does not stage the same file; the sender is checked against the registry-id grammar (the bash twin of `isRegistryId`) before its file test; the residual is restated: one id-shaped token any session can mint, or one of the four role words (`operator` included), plus a number, so a forged standing remains, and no mail text, though the sender field, one id-shaped token of up to 255 bytes, can spell a short hyphen-joined phrase (check 4600's R4-1, ruled by call 2694). Q3 (b) says a forged notice can still read "from operator". Q3 is put again with that wording |
| F2: Table 4 | The sender-and-subject row says Q3 rules that shape out and (b) is the narrower answer |
| F3: the Live observation | Both sides keep only rows whose `replayCount` is zero; the card shows the median and the share acked within ten minutes |
| Carries | Listed under "For the plan that follows" as build-plan items, not fixed here |

## The operator's answers (2026-12-01, folded in by call 2705)

The three questions, kept as they were put, with the operator's answer to each:

1. Show the body of mail from a peer session in a turn too (recommended), or only its sender, subject and fetch command?
   **The operator's answer:** the full text, masked, fenced as data, cut at 2 KB, as recommended.
2. Keep the designated Overlord on the idle nudge only (recommended for revision 2), or show it mail mid-turn too?
   **The operator's answer:** show it mail mid-turn too. T12 is reversed.
3. (a) Accept a carrier any session can write, for text shown in the system position, with the residual named
   (recommended); (b) the fixed-fields shape; or (c) do not ship mid-turn mail. **The operator's answer:** (a).

What follows from the Overlord answer, and where the spec says it:

| Point | Decided | Where |
|---|---|---|
| Who is staged | The designated Overlord's main thread, under every rule of §3.1, renewal hold and handover rule included | In short, §3.1, T12 |
| Its operator messages | Still `operator-message` rows on the private store's path: a fixed-line kind, never staged, busy or not; so are its inbox wake, timer lines, the spot-probe notice and a report held for its inbox | §3.1, §6 |
| An unmeasured designation | Nothing is staged that pass, because the three designated-only rows then answer as generic mail | §3.1, §3.5, §6 |
| Its block | The Overlord has no shell and no mail verb, and today no door of its reads or acks a generic mail. The build extends its existing `inbox` door (one door, no second) to read and ack generic mail addressed to it, and its block's last line names that door, not `ccrc-api`; the urgent sentence is left out (push, commit and merge are not its acts). Until that door ships, nothing is staged to it (check 4611's F1, call 2721) | §3.1, §3.2, §6, Later |
| The designation tombstone (round 1's F5) | Kept, for a new reason: a change of designation either way tombstones the moved session's files, so they are staged again with the lines that reader can follow; nothing is lost | §3.3, §3.5, §6 |
| Renewal and handover (round 2's F3) | Unchanged and apply to the Overlord as to any session: a renewing Overlord's files are tombstoned, and the operator's handover ask is never staged while `draining` or `checkpointed` | §3.1, §3.5, §6 |
| Trust | The residual now reaches the session with the widest grants. The Overlord design's §3.8 says prompt-level rules fail and structure holds, and its H7 says bodies are never typed; showing a fenced body departs from H7. The bound is structural: authority comes only from operator messages, grants and server rows, none of which rides the carrier, and the fence (check 4611's F2, call 2721) | §4.1 |
| The Overlord design | Its trust section (§3.8) is amended in a later change to admit the departure; staging to the Overlord waits until it lands | §3.2, §4.1, Later |

Figure captions and §10 never named the Overlord, so they are unchanged. T12 stays Proposed, like Table 6's other rows,
until the operator approves the revision: the answers settle §11's questions, not the revision (check 4611's F3).

The build order for the Overlord, from these answers and check 4611:

1. Amend the Overlord design's §3.8 to admit a fenced mail body shown mid-turn, bounded as the spec's §4.1 says. Gate:
   staging to the Overlord waits until it lands.
2. Extend the `inbox` door to list, read and ack generic mail addressed to the designated Overlord, with the red cases of
   the spec's §6 ("The Overlord's door"): it reads and acks such a mail, the ack moving the row as `mail ack` does; it
   refuses a mail addressed to another session and an operator message's id on the generic path; it refuses a caller
   that is not the designated session, as today. Gate: staging to the Overlord waits until it ships.
3. Measure that the Overlord's launch profile runs the session hook's `PreToolUse` on its door-process tool calls.
4. Only then stage to the Overlord, and render its block naming the extended door.

## Checks run

- Both Mermaid figures parse; a deliberately broken block fails the same check.
- Appendix A, A.1.2 included, diffs clean against revision 1's text at `0182886823`, blank lines aside.
- The spec holds no `file:line` citation and no private name, and one D-number, D-4934, inside the A.1.2 paragraph
  carried verbatim from revision 1 (a grep of the file).
- No test suite: the change is two Markdown files. CI's docs-only run is the arbiter.
