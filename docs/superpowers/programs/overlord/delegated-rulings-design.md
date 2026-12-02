# Delegated rulings design: task note

Programme overlord, wave 296 (a design wave, docs only). The spec is
`docs/superpowers/specs/2026-12-02-overlord-delegated-rulings-design.md`. This note is what the ledger should learn. The
coordinator folds it in on its own ledger pull request.

## 1. What was read

- `docs/superpowers/specs/2026-11-09-overlord-design.md`: In short, §2 (the rulings), §6.1 to §6.3, §6.6, §6.7, §7.1,
  §7.2, §7.3, §7.5, §7.5.1, §8.1, §9.5.1, §9.6 and §10.3.
- `docs/superpowers/specs/2026-12-01-overlord-collaboration-design.md` on #4002's branch (not on `main` when the wave was
  dispatched), for O7, O8 and the could-answer mark.
- The tree at `main` 5727307774: `shared/overlord.ts` (`CLASS_COVERS`, `COVER_KINDS`, `ACT_AUTHORITY_KINDS`),
  `server/src/coord/overlordMayAct.ts`, `shared/answerMarks.ts`, `operator_items` and `face_settings` in
  `server/src/coord/schema.ts`, `server/src/face/routes.ts`, `pwa/src/lib/character.ts`, `shared/face.ts`, the Waiting on
  you screen (`pwa/src/ledgers/`), the Overlord's inbox doors, and the readiness words.

## 2. Findings the ledger may want

- **The header's four "chips" are summary pills, not filters.** `ledgerWords.ts#summaryWords` counts what the programme
  rail shows. The only filter on Waiting on you is the rail. The brief called them filter chips. The spec reads "what the
  list shows" as the rail's choice.
- **No setup flow exists.** The console has no first-run, onboarding or wizard, and the CLI has no `setup` verb. The spec
  puts naming in the Overlord's Start flow, a one-time Throne Room card, and Settings.
- **The answer doors are not built.** E2's `POST /api/overlord/items/:id/answer` and `/questions/:id/answer` are wave W3's.
  The spec builds their delegation arm first, so delegation is the first live use of those doors.
- **No item carries a class yet.** Until #4002's class column lands, every item's class reads `unknown`. That is why the
  spec asks the operator about `unknown` (Q3).
- **The "Ask me" mark is designed (C81) but not built.** The spec excludes "Ask me" rows once the mark exists.

## 3. Departures from the brief

None. Every operator choice is listed in the spec's "Waiting on you" as Q1 to Q11, each with a recommendation. The
author's calls are listed under it for the operator to overrule.

## 4. Deviations

No deviation number was issued for this wave, and the spec defines none.
