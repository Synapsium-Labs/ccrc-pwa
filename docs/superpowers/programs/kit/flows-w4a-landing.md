# Kit wave 11: Flows wave 4a landing on main

Plan: `docs/superpowers/plans/2026-11-20-flows-w4a.md` (its "Landing on main" section).
Spec: `docs/superpowers/specs/2026-11-19-flows-design.md` (§5 gates, §10 item 4).

## In short

The built Flows wave 4a (draft #3115, branch `flows-w4`, stacked on `flows-w3b`) is brought onto main by cherry-pick, on
top of main's waves 1 to 3b (#3904, #3936, #3947, #3970), which are authoritative. A programme's bound coordinator now
reports the outcome of an **`attested` gate** through wave 3b's outcome door, `POST /api/coord/programmes/:slug/flow-outcome`,
with **required evidence** (one to 2000 characters). The server records the evidence and who attested it, **runs nothing and
sends nothing**, and never answers the evidence back. `approval` and `pr-state` gates still refuse; they are wave 4b's
(D-8897). coord.db takes **one nullable column by position** (`flow_outcomes.evidence`, migration 151, §3). No route, lane,
client row or count is added. The conflict-sync round (§9) took main's migration 150 and widened the door's slug check to
the programme grammar. This PR supersedes #3115; `flows-w4`, #3115 and #3116 are untouched.

## 1. What was brought over, and how

`git log origin/flows-w3b..origin/flows-w4` lists six commits:

| On `flows-w4` | What it is | How it came over |
|---|---|---|
| `47f8b83399` | the decider, the store, the door, the migration, the tests, the spec line, the plan | cherry-picked (`-n`); six files conflicted (§2); `schema.ts` and `coord-db.test.ts`, which another run claims, were set back to main and changed by peer packet (§6) |
| `d8448c9302` | the plan's placeholder numbered with a self-assigned number | not brought: superseded by `bb818b59ef` |
| `d29f8312f2` | the last-outcome mask case records evidence | re-applied by peer packet (§6), not picked; the case now plants a credential in the evidence too |
| `52db400659` | the plan's migration renumbered to 127 | **re-derived** for today's slot (§3), not brought |
| `8487224a4f` | the reopen replay recounted for 127 | **re-derived** (§3), not brought |
| `bb818b59ef` | the operator's block replaces the self-assigned numbers | its wave 4a hunk only: the plan defines `D-8897`. Its wave 1 to 3b hunks are already on main |

The plan file is not on main, so it is added whole, rewritten for the landing: the migration's slot history, Decision 4 (the
evidence is recorded, never answered) and a "Landing on main" section. Every commit on this branch carries the repository's
neutral noreply identity as author and committer; the picked commit's original author line was not kept.

## 2. Conflicts and how each was resolved

| File | Main | `flows-w4` | Resolution |
|---|---|---|---|
| `server/src/flows/outcome.ts` | the shared `utf8Bytes` counter (D-9215) | a local `utf8` helper beside `EVIDENCE_MAX` | Main's import kept, the local helper dropped; `EVIDENCE_MAX` kept. The cap is now counted in **characters as code points** (`[...s].length`), not UTF-16 units as built, so a character outside the basic plane counts once, as "characters" says. The doc comment names the evidence rule and that a refusal never echoes it. |
| `server/src/flows/outcomeRoute.ts` | the insert inside a `try`, a throw answering 503 `unavailable` | a bare insert carrying `evidence` | Main's `try` and 503 arm kept; the insert carries `evidence: v.evidence`. The header says the evidence is recorded, never echoed. |
| `server/test/flows-outcome-route.test.ts` | the UTF-8 byte case; the binding-by-uuid, shadow, 503 and refusal-mask cases | the attested case; `lastFlowOutcome(slug)` with one argument | Main's cases all kept; `lastFlowOutcome(slug, flowId)` (main's per-flow read) expects `evidence: null`. The attested decider case is widened (§4), and door cases are added: an attested gate recorded with its evidence and not echoed; refused 400 when evidence is absent, empty, blank or over the cap, masking a credential and recording nothing; approval and PR-state gates still refused. The rig takes a shape function so prog-a can pin a flow whose `merged` gate is attested. |
| `server/test/flows-routes.test.ts` | three outcomes (two on this flow, one on another), titled from the version | one outcome with `evidence: null` | Main's three kept, each with `evidence`; the newest carries evidence, and the read is pinned never to answer it. |
| `docs/superpowers/specs/2026-11-19-flows-design.md` | item 3's text after the binding ruling (D-8985) | item 3's older text, then item 4's "as built" | Main's item 3 kept; item 4 gains the "as built so far" sentence, with the cap, the record, and D-8897. |
| `server/test/coord-db.test.ts` | — | — | Held by another run: set back to main, changed by packet (§6). |

## 3. The migration number

**By position: the entry after main's last** (the coordinator's word, mail 46275: write 150, re-measure before the push;
whoever lands later merges main and takes the next free position, with every pin, offset and drop list moving with it).
Measured with the command the schema's own migration comments give,
`git show origin/main:server/src/coord/schema.ts | grep -c '^  // ── [0-9]*: user_version'`:

- at the start of the wave: 149 at `8ff9f4fa5e`, so this branch's entry was 150;
- before the first push: 149 at `8ff9f4fa5e` (main had not moved); the branch still added 150;
- at the conflict-sync: Kit's wave 6 PR A (#3975) landed first as `f7c9ed2565` and took 150 (its three kit lane-arm rows),
  so the command printed 150 there and this branch's entry is **151**, after main's, with main's lines kept.

The built wave counted 113, then 126 and 127 on the stacked branch; none of those slots is this one, so the two commits
that renumbered and recounted were re-derived, not brought. The column is added with `ALTER TABLE … ADD COLUMN`, so the
two reopen replays need no new drop: `run-close-switch` and `limit-samples-store` already drop `flow_outcomes`, and the
column goes with it. Their comments and counts move: `run-close-switch` replays 54 through 151, `limit-samples-store`
replays twenty-six (`COORD_SCHEMA_VERSION - 26`). `coord-db`'s two version pins read 151.

**An older build at `user_version` 151** takes `db.ts` rule 3 (it warns, reads as-is, migrates nothing). Its INSERT names
its own columns and never `evidence`, so its rows read NULL; its `SELECT *` read maps the fields it knows and drops the rest.
The schema comment says so.

## 4. The rules the branch was brought up to

- **Ownership is the binding (D-8985).** The door wave 3b landed already asks `claimsProgramme(id, slug, uuid)`; an attested
  gate rides it unchanged, so only the programme's bound coordinator, this incarnation, attests.
- **No overloaded null at a seam.** Main's 503 arms (a pin read that throws, a version read that fails, an insert that
  throws) are kept apart from the decider's 409; an attested gate adds one `400` (`bad-request`) with its own detail, apart
  from the gate refusal's 409.
- **Evidence (brief item 3).** Required and bounded for an attested gate: a string, not all whitespace, one to 2000
  characters, else 400. Recorded NULL for an instruction or skill block whatever the body says. The door's answer never
  carries it, the 400's detail never echoes it (a case plants an assembled credential in an over-cap evidence and proves
  the body never shows it), and the programmes read (`GET /api/flows/:id/programmes`) does not carry it at all (a case
  records evidence and proves the read's body never shows it). The masking case of that read plants a credential in the
  evidence too, so if a later wave adds it to the read, the one answer hook's mask is already pinned over it.
- **Rings.** `outcome.ts` stays L1 (imports `shared/` only); `flowsStore.ts` L3; `outcomeRoute.ts` L4 (it parses, asks the
  decider, records and answers: the attested rule is the decider's).
- **Writers.** `flow_outcomes` keeps one writer, `flowsStore.ts#recordFlowOutcome`, which names its columns.
- **The auth gate's table and counts.** No route is added, so no count moves; the outcome door's EXEMPT reason names the
  attested gate beside instruction and skill blocks.
- **The box-token census and CLAUDE.md.** No lane is added; CLAUDE.md's outcome door sentence says an attested gate's
  evidence since 4a, and the census still finds the door named there.
- **The client and its reference (brief item 4).** `ccrc-api`'s `programme.outcome` row forwards the body whole, so the
  row and the client are unchanged; the coordinator reference (`references/api.md`) teaches the evidence field on the
  verb, never the raw path, and the closed-table test checks that it does. A client case proves the evidence passes
  through unchanged with the pane pair appended last.
- **Nothing executes (brief item 6).** The attested gate is recorded with its evidence and moves nothing: wave 3b's shadow
  case (run rows and side-effect table counts unchanged) still holds for every report.

## 5. The console

The Flows screen and the programmes read do not show evidence (plan Decision 4), so no console file changed and no browser
file was run for this wave.

## 6. Peers

| File | Holder | How |
|---|---|---|
| `server/src/coord/schema.ts`, `server/test/coord-db.test.ts`, `server/test/run-close-switch.test.ts`, `server/test/limit-samples-store.test.ts` | the Linear rollout (#3952) | one packet (a unified diff against `8ff9f4fa5e`): yes, as sent. Applied by the edit tool and compared byte for byte. Its holder notes #3952 and Kit wave 6 PR A (#3975) also want the next slot; whichever lands later takes the next one, keeping the earlier lines |
| `server/test/secret-mask.test.ts` | section comments SC3 | one packet against `8ff9f4fa5e`: yes, as sent; applied by the edit tool and compared byte for byte |
| `server/test/ccrc-api-closed.test.ts`, `server/test/ccrc-api.test.ts` | Kit wave 6 PR B | one packet against `8ff9f4fa5e`: yes, as sent; applied by the edit tool and compared byte for byte. That branch adds a client row (one hundred and twelve there); this packet changes no count |
| `server/src/auth/gate.ts`, `README.md` (my claims) | section comments SC3 | its conflict-sync packet with `8ff9f4fa5e` (three comment doors and the counts): yes, as sent; a three-way merge with this branch's one text edit to the outcome door's reason is clean, and this branch does not change `README.md` |

## 7. Known limits

- **Shadow only.** Nothing reads `flow_outcomes` to act; an attested gate's outcome moves nothing.
- **Attested is a word, not a measurement.** The server records who attested and with what evidence; it never runs the
  command (spec §5, §11's refused "command passes"). Evidence is free text the coordinator writes.
- **The console does not show evidence** yet; it is in the record only.
- **Approval and PR-state gates** are wave 4b (D-8897).
- **The Flows writes still ask no account gate** (wave 7's limit). The outcome door is a box-token lane and asks none by
  design.

## 8. Proof

Every run went through `ccrc test`. The whole suite was not run (the queue runs it).

- Flows and migration files (`flows-outcome-route`, `flows-routes`, `coord-db`, `run-close-switch`,
  `limit-samples-store`) on the test box: 5 files, 220 passed.
- Client and reference files (`ccrc-api-closed`, `ccrc-api`, `coordinator-skill`): 3 files, 795 passed.
- The response-mask file: 100 passed, one skipped.
- Guards (`rings/*`, `single-definition/*`, anchors, citations, growth caps and check, deviation references, ownership,
  the auth gate, the box-token census, the other-lanes census, the coordinator skill's autonomy guard, the ledger guard
  and the consolidation census): 81 files, 2,787 passed, four skipped.
- Server source and test typechecks exited zero; the test typecheck needed the agent package's locked dependencies.
- **Mutants, measured by the edit tool and restored**, each run against `flows-outcome-route`:
  1. the attested evidence check skipped (`if (false && attested …)`): the decider case and the door's 400 case failed,
     16 others passed;
  2. the cap counted in UTF-16 units (`ev.length`): the decider case failed at the 2000 characters outside the basic
     plane (`expected { ok: false … } to match object { ok: true }`);
  3. the door inserting `evidence: null`: the door's record case failed (the stored row lacked the evidence).
  With the source restored, the file passed 18 of 18.
- Before the push: `git merge-tree` against `origin/HEAD` (`8ff9f4fa5e`) exited 0.

## 9. The conflict-sync round

Kit's wave 6 PR A (#3975) landed first as `f7c9ed2565` and took migration 150. The coordinator measured this branch's tip
against it (merge-tree exit 1) and sent a conflict-sync; my own probe of that commit answered the same (exit 1: `schema.ts`,
`coord-db`, `limit-samples-store`, `run-close-switch`). It was absorbed with one `git merge`, no rebase.

**The renumber (§3).** Main's 150 is kept verbatim and the evidence column follows it as 151. In the three migration tests
main's lines are kept and this branch's are added after them: `coord-db`'s two pins read 151 with a `MIGRATIONS[150]` line
each; `limit-samples-store` undoes twenty-five and replays twenty-six (`COORD_SCHEMA_VERSION - 26`), keeps main's drop of
the three kit rows, and needs no drop of its own (the column goes with `flow_outcomes`); `run-close-switch` changes
comments only. The four files are the Linear rollout's (#3952) claim: one packet against `f7c9ed2565`, yes as sent, applied
by the edit tool and compared byte for byte. Every other file merged clean: the auth gate, the box-token census,
`CLAUDE.md` and the client tests keep both sides, and their suites pass on the merged tree.

**The door's slug grammar.** The outcome door checked `:slug` with a secret slot's grammar (`isSlotSlug`: lower case,
digits and hyphens, at most 40), narrower than a programme slug, so a programme named with an underscore, an upper-case
letter or 41 to 56 characters, which a run can open, could not report an outcome. The door now asks the programme
grammar's one owner, `shapeProgramSlug` (`shared/api.ts`, which the run door asks; at most `PROGRAM_SLUG_MAX_CHARS`, 56),
untrimmed. The Overlord's run 4597 (#3994, not landed at this round) adds an exported `isProgramSlug` beside `isSlotSlug`
with a guard against new copies of the untrimmed-shape test; this door calls the owner directly and writes no such copy,
so it can move to that predicate when #3994 lands, with no change of behaviour. The two sibling doors are that run's.

A case opens four more programmes, each held by its own lane: `prog_a`, `Prog-A`, a 41-character and a 56-character slug
each record their outcome (200); 57 characters, an encoded slash, a space before or after, and a dot are each refused 400;
nothing else is written.

Mutants, by the edit tool, restored:
1. the slot grammar put back: the case failed (`expected [ 'prog_a', 400 ] to deeply equal [ 'prog_a', 200 ]`);
2. the untrimmed check dropped: the case failed (`expected [ '%20prog-a', 403 ] to deeply equal [ '%20prog-a', 400 ]`;
   the spaced name passed the shape and was refused later, by ownership).

Proof on the merged tree, through `ccrc test`: the outcome, programmes-read, three migration, auth gate, box-token census,
client, client-reference and response-mask files, 10 files, 1,401 passed, one skipped. The guards (`rings/*`,
`single-definition/*` and its pin, anchors, citations, deviation references, growth caps and check, ownership) with the
outcome file: 76 files, 2,076 passed, four skipped, and one timeout in `single-definition/advance-switches` (a whole-tree
scan's 20 s budget, on a local fallback run over the test box's budget), which passed alone on the test box, 53 of 53.
Server source and test typechecks exited zero.
