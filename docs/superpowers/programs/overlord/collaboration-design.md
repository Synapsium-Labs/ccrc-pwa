# Collaboration design (wave 293): task note

The task note of Overlord wave 293: a design, docs only, for five server-side collaboration additions taken from a study
of the open-source Kiro Crew. The spec is
[`2026-12-01-overlord-collaboration-design.md`](../../specs/2026-12-01-overlord-collaboration-design.md). This note records
what was read, what was measured on `main`, every departure from Kiro Crew and from the brief by slug, and what the
coordinator may want to fold into the programme ledger. No deviation number was allocated for this wave, so none is
defined here. This pull request edits no plan, spec or ledger other than adding the new spec.

## 1. What was read

- **Kiro Crew**, `https://github.com/kirodotdev/KiroCrew` at `bf48757568` (2026-12-01): a shallow, sparse clone of `docs/`
  into the session's temp root. Read: `docs/system-specs/modules/crew-mode.md` ("A worker reports back on its own", "Ask
  cases and reroute (all four kinds)"), `session-work-ledger.md` (§1 to §6), `adaptive-concurrency.md` ("Signals",
  "Decision rules"), `subagent.md` ("Idle-Stall Detection"), `pipeline-conductor.md` ("The bundled scripts"),
  `memory-skills-hooks.md` ("Recurring tool failures"), `ops-mission-control.md` ("1. Signal fingerprint"), and
  `docs/request-for-change/rfc-reroute-first-ask-policy.md` (§5, §6), which spells out the five ask cases that
  `crew-mode.md` only names.
- **Overlord `main`** at `7a12986fa4`, read by five read-only subagent scouts (Sonnet, high effort), one per addition, and
  spot-checked by hand: every symbol the spec cites was found by name in the file it names.

## 2. What `main` holds, per addition (measured by reading the code, not a live box)

| Addition | Today on `main` |
|---|---|
| Turn-end report | The hook's turn marker records the turn's state and times, never its text. Only the Overlord's designated session has its reply read at Stop (`_hook_reply_report`). A worker that ends a turn with no `wave-done` reaches its coordinator through the stall ladder only: about 3 to 5 hours at the default levels. |
| Work record | Coordinators and the Overlord keep continuity notes, a handover note and a checkpoint across renewals. Nothing holds goal, phase, next step or tried-and-rejected. No role gets a record back after a compaction; workers get no per-session context at all. |
| Ask list | `OVERLORD_CLASSES` O1 to O6 exist as a typed vocabulary and in the decision procedure, but neither asks nor items carry a class. Clause 24's `operatorClass` is not read by the item door. No "not an ask" list exists. |
| Adaptive cap | One fleet-wide cap, your override or derived from the machine's size (D-8920). No live signal moves it. PSI gates wakes only; provider errors feed nudges only; out-of-memory ends and the test queue are invisible to the server. |
| Detectors | The quiet clock restarts on any inbound run mail, so a supervisor's nudge reads as progress. No error is fingerprinted. The practice cases lane exists in shadow with one writer (stall arms); its `refusal` and `health` trigger rows have none. Hook denies are not durable; red checks are stored as a word without names. |

## 3. Departures, by slug

- **`loop-three-from-the-brief`.** Kiro Crew's docs describe error tails and a no-progress signal (`fleet_probe.py`), not a
  loop detector at "the same error three times in a row". The threshold of three consecutive identical fingerprints is the
  brief's, and the spec says so (decision C11).
- **`phase-closed-list`.** Kiro Crew's ledger phase is free text with a closed event-kind list. The spec makes the phase a
  closed list of eight words and requires a free-text reason on a change, because the server and the turn-end report read
  the phase (C4).
- **`one-waiting-report-by-dedupe`.** Kiro Crew keeps one pending report per worker in memory and delivers the latest. The
  spec keeps one waiting mail per worker per run through the existing outstanding-mail dedupe, and serves the newest report
  through a read door, because mail rows are not rewritten (C2).
- **`provider-errors-across-accounts`.** Kiro Crew never treats a provider's throttling as a host signal. The spec counts
  provider-class failures as a cap signal only when they span two or more accounts, and leaves one account's trouble to the
  swap (C8).
- **`recurrence-spread-rule-added`.** The practice cases lane opens a case at 3 occurrences in 14 days or 2 programmes. The
  spec adds Kiro Crew's spread rule (two or more sessions, or two or more UTC days) so one burst is not a case.
- **`ask-cases-mapped-onto-o-classes`.** Kiro Crew's five ask cases (a) to (e) are mapped onto the existing O classes
  rather than added as a second list: (a) O4, (b) O2, (c) O1 widened, and (d) and (e) as two new classes, O7 and O8, which
  wait on the operator (C6).
- **`hook-edits-in-one-groundwork-pr`.** The brief asks which additions can build in parallel. Every addition except the ask
  list and the adaptive cap edits the session hook, so the spec puts every hook edit in one groundwork pull request (G) that
  changes no behaviour, and runs the ask list and the cap beside it (C10).
- **`lesson-waits-on-the-playbook`.** The recurring-failure detector's lesson step writes into the Overlord's playbook
  (Overlord spec §9.7), which is not built. Until it is, cases and drafts stay in shadow.

## 4. Findings the ledger may want

- **`operator-class-named-not-read`.** Coordinator clause 24 tells coordinators to raise items "with `operatorClass`", and
  its pin test holds that text, but `ledgersRoutes.ts#parseRaise` does not read the field and `operator_items` has no
  column for it. The ask list design (spec §4) implements it.
- **`trigger-rows-without-writers`.** `shared/practice-triggers.ts`'s `TRIGGER_TABLE` has `refusal` and `health` rows that
  no recorder writes; only `stall-arm` has one. The spec (§6.3) gives them writers or removes them.
- **`release-reason-planned-not-built`.** The Overlord spec's ask released `operator-only` or `cannot-decide` has no field in
  `QuestionReleaseBody`, whose shape is `{kind, fromId, fromUuid}`.

## 5. Proof

- The seven Mermaid blocks were parsed with an installed copy of the mermaid library (12.1.0) under jsdom: all seven parse.
  The same check fails a planted broken flowchart and a broken state diagram, so a pass means something. The figures are
  unchecked on the rendered page, because the Docs reader is behind sign-in.
- No code changed, so no test was run locally. The pull request's own checks are the proof for the docs-only change.

## 6. Hook refusals during the wave

- A `grep` run after a `cd` into the Kiro Crew clone, with relative file names, was refused: the hook could not resolve
  the `cd` target and a deny rule naming the secrets directory "may run in" it. The act was not the one the rule guards,
  so it was redone once with absolute paths, which ran.
