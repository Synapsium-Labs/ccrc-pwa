# W2 request record B1: the carries of its last review

The task note of wave 271: the carries of the last review of the request record's PR B, first part (#3690, review 4244, a
narrow round 2 on its fix round). Tests and words only: no source behaviour changes, and no door, route, gate row, migration,
count line or shared word moves. No deviation number was allocated and none is defined here; departures are named by slug.
The coordinator folds this note into the programme ledger; this pull request edits no plan, spec, ledger or existing note.

**Design rule.** This piece adds no dependence on the coding harness: it adds cases and comments to ccrc's own history read
and its own shortlist decider.

## 1. What each finding became

| Finding | What changed | Where |
|---|---|---|
| F4, the bound at the grammar itself | Literal pins in the runner's suite: the CLI grammar's own query reads a path of exactly 510 characters and refuses one of 511, and both copies of the bound (the shared constant and the runner's hand copy) equal the literal 510. The runner's boundary case now builds its paths from the literals, not from the constant. A comment at the runner's own length check says it is equivalent to the grammar today and a guard against the grammar's bound moving, and names the pin that reds first | `server/test/overlord-read.test.ts`, `ccd/history/overlord-read.mjs` (comment only) |
| F3, the shapes read but not cased | The runner: eight paths with the refused path at index 0, at a middle index and at index 7 (the other seven read and answered at their own indexes); every path refused (the runner's exit, and the server's reading of that answer); a refused path together with the budget cut (the cut paths neither refused nor read, and reported as the budget's). The decider: a refused item at a later index (middle and last), beside a short items list, and every item refused | `server/test/overlord-read.test.ts`, `server/test/shortlistCases.ts` |
| F1, the words | The comment on `answer-lost` names every cause of the port's `lost`: a reply off the answer grammar, an agent error that is not a bad request, the agent's own timeout, an abort, and a link that drops after the send, which the adapter cannot tell from an agent error. `link-down` is only a request that never started. One comment in the deciders' cases said the same thing the old way and is corrected too. No code line of either file changes | `server/src/coord/requestShortlist.ts`, `server/test/shortlistCases.ts` |
| F6, refuted, kept as a pin | One case, titled as measured behaviour: a forged item that marks its path refused and also carries sessions is read as a refused path, and its sessions are dropped. A later change to that answer is then a choice, made by changing the case | `server/test/shortlistCases.ts` |
| The observation | The `path-refused` word has two producers; corrected below, in this note | this note |

## 2. Mutation rows

Each new case was written first and run red against a mutant it is meant to kill, then green on the real code.

| Set or target | Before | After |
|---|---|---|
| `requestShortlist.ts#touchedAnswerOf` (the set, `sim/requestSets.ts`) | 21 mutants, all killed; the four below absent | 25, all killed, floor 1 unchanged. A23 a refused path is taken at the first index only; A24 a refused path hides the budget; A25 a refused path that carries sessions is read; A26 a refused path that carries sessions is refused. Each was added to the set first and run against the old cases: all four survived. With the new cases, all four are killed |
| The four shortlist sets together | 53 mutants (18 + 11 + 21 + 3) | 57 |
RUNNER_ROWS

## 3. Departures, by slug

DEPARTURES

## 4. Corrections for the w2-request-record-b1 note

Existing programme notes are not edited; the coordinator folds these into `w2-request-record-b1.md`.

1. §3, point 1, the third column. Old: "four sets, 47 mutants, all killed, floors at 1". New: "four sets, 53 mutants, all killed,
   floors at 1" (18 + 11 + 21 + 3, as the note's own §5 table and the commit message say).
2. §4, `touched-unmeasured-words`, the `lost` row's third column. Old: "A send whose answer never read: a reply off the answer
   reader's grammar, or an agent error that is not a bad request. Not the link". New: "Every loss after the request left: a reply
   off the answer reader's grammar, an agent error that is not a bad request, the agent's own timeout, an abort, and a link that
   drops after the send, which the adapter cannot tell from an agent error. So it can be the link, once the frame has left;
   `link-down` is only a request that never started".
3. §4, `partial-names-every-cut`. Old: "`path-refused` (an expected path off the grammar is not asked)". New: "`path-refused`,
   which has two producers read alike: the server's own refusal to ask an expected path off the grammar or past touched's
   bound (`touchedRequestOf`), and the runner's refused item for a path the CLI grammar does not read (`pathRefused: true`, read
   by `touchedAnswerOf`); the set on which they disagree is empty today, which the bound's pins hold".

## 5. Tests

TESTS

## 6. Known limits

- **The runner's own length check stays equivalent to the grammar.** No case can tell them apart while both cut at 510;
  deleting the check changes no answer (an equivalent mutant). It is kept as a guard against the grammar's bound moving, and the
  literal pin is what reds first if it does.
- **Not here, as briefed:** the history door's answer for an off-grammar `touched` path (disclosed in #3690's body, it stays);
  any line of the four history gate-code files; splitting a link dropped after the send from an agent error (an adapter change
  for a later wave).
