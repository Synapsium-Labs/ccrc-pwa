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
| F1, the words | The comment on `answer-lost` names every cause of the port's `lost`: a reply off the answer grammar, an agent error that is not a bad request, the agent's own timeout, an abort, and a link that drops after the send, which the adapter does not tell from an agent error today. `link-down` is only a request that never started. One comment in the deciders' cases said the same thing the old way and is corrected too. No code line of either file changes | `server/src/coord/requestShortlist.ts`, `server/test/shortlistCases.ts` |
| F6, refuted, kept as a pin | One case, titled as measured behaviour: a forged item that marks its path refused and also carries sessions is read as a refused path, and its sessions are dropped. A later change to that answer is then a choice, made by changing the case | `server/test/shortlistCases.ts` |
| F5, the stale count | The "47 mutants" of the earlier note is corrected to 53 (correction 1 below, which names F5) | this note |
| The observation | The `path-refused` word has two producers; corrected below, in this note | this note |

## 2. Mutation rows

Each new case was written first and run red against a mutant it is meant to kill, then green on the real code.

| Set or target | Before | After |
|---|---|---|
| `requestShortlist.ts#touchedAnswerOf` (the set, `sim/requestSets.ts`) | 21 mutants, all killed; the four below absent | 25, all killed, floor 1 unchanged. A23 a refused path is taken at the first index only; A24 a refused path hides the budget; A25 a refused path that carries sessions is read; A26 a refused path that carries sessions is refused. Each was added to the set first and run against the old cases: all four survived. With the new cases, all four are killed |
| The four shortlist sets together | 53 mutants (18 + 11 + 21 + 3) | 57 |
| The runner, by hand (Edit, run `overlord-read.test.ts` alone, revert), on the merged tree | 40 cases | 44 cases; each mutant below ran against both |
| M-F4a both copies of the bound moved to 509 (the shared constant and the runner's hand copy) | survived, 40/40 green (as the review measured) | killed: the literal pin and the boundary case |
| M-F3a the runner reads at most seven paths | survived, 40/40 | killed: the eight-path case |
| M-F3b a refused path counts as found (the exit) | survived, 40/40 | killed: the every-path-refused case and the refused-and-cut case |
| M-F3c a refused path is answered before the budget is read | survived, 40/40 | killed: the refused-and-cut case |
| M-X the runner's own length check deleted | survived (the review's equivalent mutant) | survives, 44/44: equivalent while the grammar cuts at 510 too, as the comment at the check now says |

## 3. Departures, by slug

- **`runner-cases-after-the-macos-piece`.** The runner's suite and the skip count were another run's (the macOS piece, #3738)
  when this wave started, so the decider's half was built first and the runner's half after #3738 landed, on one merge of
  main at `00c22730f0`. Each new case that reads a fixture store is spelled `itLinuxOnly('history-store')`, that piece's
  convention, and the history-store census in `history-sweep.test.ts` moves `overlord-read.test.ts` from 18 to 21, the
  count the census measures on the merged tree. The brief said 17; main held 18 when #3738 landed.
- **`the-runner-suite-asks-the-server-reading`.** F3 asks for the server's reading of the runner's every-refused and
  refused-and-cut answers. The runner's suite asks it of the server's one decider, `requestShortlist.ts#touchedAnswerOf`,
  over the real answer read back through `readOverlordHistoryAnswer`; the suite already imported `touchedPathOk` from the
  same module. The decider's own cases hold the same shapes without a store.
- **`the-forged-item-pinned-both-ways`.** F6's pin is held by two mutants, one per direction a later change could take: A25
  reads the forged item's sessions, A26 refuses the item. Either change reds the case, so it is made by changing the case.
- **`runner-mutants-by-hand`.** The mutation helper the skill names runs Python modules only, so the runner's mutants are
  applied by hand (Edit, run the suite alone, revert), as #3690's were. The shortlist's mutants ride their set.
- **Process slip.** The first status mail named timer 4366; the timer set was 4372 (then a 35-minute renewal chain).

## 4. Corrections for the w2-request-record-b1 note

Existing programme notes are not edited; the coordinator folds these into `w2-request-record-b1.md`.

1. §3, point 1, the third column. This answers review 4244's F5. Old: "four sets, 47 mutants, all killed, floors at 1". New:
   "four sets, 53 mutants, all killed, floors at 1" (18 + 11 + 21 + 3, as the note's own §5 table and the commit message say).
2. §4, `touched-unmeasured-words`, the `lost` row's third column. Old: "A send whose answer never read: a reply off the answer
   reader's grammar, or an agent error that is not a bad request. Not the link". New: "Every loss after the request left: a reply
   off the answer reader's grammar, an agent error that is not a bad request, the agent's own timeout, an abort, and a link that
   drops after the send, which the adapter does not tell from an agent error today. So it can be the link, once the frame has left;
   `link-down` is only a request that never started".
3. §4, `partial-names-every-cut`. Old: "`path-refused` (an expected path off the grammar is not asked)". New: "`path-refused`,
   which has two producers read alike: the server's own refusal to ask an expected path off the grammar or past touched's
   bound (`touchedRequestOf`), and the runner's refused item for a path the CLI grammar does not read (`pathRefused: true`, read
   by `touchedAnswerOf`); the set on which they disagree is empty today, which the bound's pins hold".

## 5. Tests

Each file alone through the fleet test wrapper, at most two workers, fixture homes only, on the merged tree:

- the changed suites: `overlord-read` 44/44, `request-shortlist` 47/47, `history-sweep` 58/58 (the history-store census);
- the platform skip census `testbox-linux-only-skips` 2/2;
- the shortlist's reader and the history op on the server: `request-shortlist-read` 24/24, `overlord-read-scope` 10/10,
  `overlord-read-context` 12/12, `overlord-read-runner` 23/23, `overlord-read-gate` 6/6, `overlord-read-doors-wiring` 10/10,
  `overlord-history-door` 77/77, `history-op` 130/130;
- the floors' keys for the four shortlist sets (`mutation-floors -t requestShortlist`): 4 passed;
- rings (`shared-imports`, `mjs-node`, `host-imports`, `outward-edges`, `coord-policy-rings`), every `single-definition`
  file (54 files), `growth-check`, `growth-caps`, `anchors`, `citations` and `ccd-contexts`: green.

Type checks: the server's `tsconfig.json` is clean. The whole tests project was killed by the test slice's 6G memory cap
(exit 137); a project extending it, narrowed to the six changed test files, is clean. That narrowed check found one real
error first, the answer helper's `exit` parameter typed too wide, fixed before the push.

## 6. Known limits

- **The runner's own length check stays equivalent to the grammar.** No case can tell them apart while both cut at 510;
  deleting the check changes no answer (an equivalent mutant). It is kept as a guard against the grammar's bound moving, and the
  literal pin is what reds first if it does.
- **Not here, as briefed:** the history door's answer for an off-grammar `touched` path (disclosed in #3690's body, it stays);
  any line of the four history gate-code files; splitting a link dropped after the send from an agent error (an adapter change
  for a later wave).

## Corrected on the programme's ledger PR after review 4344 (2026-11-29)

The first review (round 1, full, at 689d4c8659) found nothing that held the landing (call 2259). These wording points
are corrected here:

- F1: the note said a link that drops after the send is one "the adapter cannot tell from an agent error". It can: a dropped
  link rejects with a plain error and an agent error is a typed one, and the adapter sends the dropped link to `lost` by its
  own choice. The note now says "does not tell from an agent error today" (§1 and correction 2). The same sentence in the
  comment in `server/src/coord/requestShortlist.ts` and in `server/test/shortlistCases.ts` is code, so it is not edited here.
- F2: the §1 table had no row for review 4244's F5, the stale "47 mutants". A row is added, and correction 1 now says it
  answers F5.
