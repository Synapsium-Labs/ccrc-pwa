# Overlord wave 345, delegated rulings PR 3 (the vocabulary and the cell): notes for the ledger

Run 5193 built `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` (Tasks 1 to 5) as one pull request. It adds:
- the words an entrustment is made of, in a new L0 file, `shared/entrust.ts`;
- the catalogue edits of the delegated rulings spec's Table 2d, less `set-lane`;
- the cell in `overlordMayAct` that decides a ruling on an entrusted item.

Nothing can rule when this lands. No door calls `rule-entrusted`, and the W2 wrapper passes no entrustment. The rung the
cell needs, `advise`, cannot be raised before the W2 route word ships. The PR proves that the cell refuses everything it
must: each refusal is pinned by a named case, a property test or a mutation row.

This piece adds no dependence on the coding harness: it is word lists and a pure decision over facts the server already reads.

The advisories ticket (dr-stated-none-advisories) has nothing folded here. Its two edits are in `shared/api.ts` and
`shared/lane-arm.ts`, which this PR does not touch, and its table nit is in PR 2's task note.

## The go

Call 3827 ruled Q1 to Q8 as recommended:
- `set-lane` stays with PR 12.
- `rule-entrusted` takes class none, a stated entry and the entrustment only.
- The refusing readers are a table typed over every ladder reader.
- Any standing latch refuses.
- The commit re-check is admitted at state `staged`.
- The why-words are as the plan lists them.
- The cell answers a fourth arm.

D-9480 to D-9483 were issued and are defined in the plan's Deviations section. No migration.

## What was built

| Piece | Where |
|---|---|
| The `entrusted` cover; `CLASS_COVERS.O3`, `approve-spec` and `widen-scope` take it, and nothing else does | `shared/overlord.ts` |
| The `rule-entrusted` carrier: an answer, chat refuse, advise and full allow, no cover of its own (D-9480), ceiling `answer`; `RULE_ENTRUSTED`; `ItemEffect` excludes it | `shared/overlord.ts` |
| The `entrusted` authority kind (minted only at the cell's commit re-check) | `shared/overlord.ts#ACT_AUTHORITY_MAP` |
| The states and Figure 1's ten moves, the terminal states derived, `ENTRUST_RULING_STATES` | `shared/entrust.ts` |
| Table 2g's deadlines (`ENTRUST_DEADLINES`, wall and observed bounds, the states and reasons each ends in) and `ENTRUST_BATCH_MAX` | `shared/entrust.ts` |
| Table 2h's return reasons with who decides each and its parameter kind, `entrustReasonText`, and `readEntrustReason`, which answers `unknown` for any text it does not know | `shared/entrust.ts` |
| The cell's own refusal heads (`ENTRUST_CELL_REASON_MAP`, D-9483), `ENTRUST_STAGING_ABSENT`, `ENTRUST_UNKNOWN_CAUSE` | `shared/entrust.ts` |
| `ENTRUST_EXEMPT_CAUSES = ['shared-user']`; `ENTRUST_READER_PLACES` typed over every `LadderReader` (D-9481), `launch-profile-unmet` placed `passes`; `ENTRUST_REFUSING_READERS` derived (empty today) | `shared/entrust.ts` |
| `entrustRungReason`: `rung-not-raised` (wins), `released:rung`, or none | `shared/entrust.ts` |
| `entrustable(row)`: the static predicate of Tables 2b and 2f, with coverage derived from the catalogue | `shared/entrust.ts` |
| `MayActFacts.entrust`, the cell's five steps for `rule-entrusted` (target, ladder, isolation, subject, staging) and the fourth answer arm `entrust-refused` | `server/src/coord/overlordMayAct.ts` |
| The decider's four edits: the `entrusted` path (a ruling reads no grant, command or request), step 11 skipped, step 12's `entrusted:<id>` mint, added members only refuse | `server/src/coord/overlordMayAct.ts` |
| The W2 wrapper passes `entrust: { kind: 'none' }`, so a ruling through it is `entrustment-ended` | `server/src/coord/overlordMayActW2.ts` |

The cell, first match, for `rule-entrusted` only, between the ceiling step and the covers:
1. **The one target.** No open entrustment, or a state other than `handed` or `staged`, answers `entrustment-ended`.
   Another row answers `not-the-entrusted-row`, another revision `revision-stale`, and anything unread `unmeasured`.
2. **The ladder.** Any standing latch refuses, whatever its cap (D-9482). So does any binding cause at or below `advise`
   that is not exempt, and any read-by condition whose reader is placed `refuses`. Each answers
   `entrust-refused:<cause>`, or `:unknown` for a cause this build does not know.
3. **Isolation.** Isolated means a measured separate user or host, with no `shared-user` cause in the ladder. When the
   server is not isolated:
   - a ruling on an item of class none or O5 is marked to stage (Q4);
   - anything else, every ask included, is refused `server-not-isolated` or `unmeasured`, never
     `entrust-refused:shared-user`.
4. **The subject.** C81's `change-goal` refuses `operator-only:change-goal`. A stated or added member outside the effect's
   own members refuses `operator-only:<member>`, and an O3 ask refuses `operator-only:O3`.
5. **Staging.** Every O3 ruling, and every ruling step 3 marked, is refused `entrust-refused:staging-absent` until PR 6.
   At state `staged`, the commit re-check, nothing is staged again.

## Where the build departed from the plan

- **D-9480 to D-9483** are the four departures the plan named, defined in its Deviations section.
- **The `ITEM_EFFECTS` pin.** Task 1 said `dr-stated-none-effect.test.ts`'s pin would stay unchanged. Its excluded list
  is written by hand, so it names `rule-entrusted` as well (claimed and edited).
- **Three more files claimed.** `server/test/sim/mayActW2Sets.ts` and `server/test/overlord-may-act-w2.test.ts` were
  claimed because the W2 oracle walks every act kind and now expects the cell's answer for `rule-entrusted`.
  `server/test/actCases.ts` was claimed because its `allowFor` builds a facts literal that must name `entrust`, which is
  required so every caller of the decider is a compile error until it says.
- **The floors file.** `server/test/sim/mutation-floors.json` was held by wave 344. A peer packet sent before any edit
  added the five `shared/entrust.ts` keys after the `mayActW2` line, and its holder agreed (no line of theirs changed).
- **ENT-V-4 was re-aimed.** "A terminal state derived as one with a deadline" gives the same three states as the real
  rule, so it is an equivalent mutant. The row mutates the derivation to "a state nothing enters" instead.
- **A ruling's grants are dropped before the cell.** The plan offered `rule-entrusted` no grant path. The decider sets the
  grants it was given to none for a ruling, so the grant-reading lines, and the mutants that bite them, stay as they were.
- **The cell's reader table is a trailing parameter of the decider.** It defaults to `ENTRUST_REFUSING_READERS`, so the
  D7 case can place a synthetic reader. Production passes none.

## Mutation rows

Every row is killed:

| Rows | Set | What they break |
|---|---|---|
| CAT-E-1 to CAT-E-6 | `shared/overlord.ts#actRow` | `entrusted` on O5, O7, `unknown` or `approve-dod`; `rule-entrusted` allowed at chat; `rule-entrusted` not an answer |
| ENT-V-1 to ENT-V-4 | `shared/entrust.ts#entrustMoveAllowed` | an extra edge; a dropped edge; a dropped deadline; the terminal derivation |
| ENT-V-5 | `shared/entrust.ts#readEntrustReason` | an unknown head read as `entrust-refused` |
| ENT-V-6, ENT-V-7 | `shared/entrust.ts#ENTRUST_REFUSING_READERS` | the reader derivation inverted; the exemption gaining `unwitnessed-third` |
| ENT-V-8, ENT-V-9 | `shared/entrust.ts#entrustRungReason` | `released:rung` when both hold; `advise` read as below |
| ENT-V-10 to ENT-V-14 | `shared/entrust.ts#entrustable` | `unknown` read as no member; no stated effect admitted; a secret admitted; O3 in a batch; coverage from the class alone |
| ENT-C-1 to ENT-C-4 | `overlordMayAct.ts#overlordMayAct` | the one-target rule skipped; the revision compare dropped; `staged` not open; an unread state read as `handed` |
| ENT-C-5 to ENT-C-8 | same | latches read only at or below `advise`; an unknown latch passing; `<` for `<=`; an unmeasured condition skipped |
| ENT-C-9, ENT-C-10 | same | the read-by arm dropped; the readers' place ignored |
| ENT-C-11 to ENT-C-13 | same | the exempt list ignored; isolation skipped for class none; `unmeasured` read as isolated |
| ENT-C-14, ENT-C-15 | same | C81 dropped; C81 unmeasured read as `not-goals` |
| ENT-C-16, ENT-C-17 | same | added members ignored; stated members ignored |
| ENT-C-18 | same | `staging-absent` dropped |
| ENT-C-19 | same | step 11's skip extended to every answer kind |
| ENT-C-20 | same | the `entrusted` candidate offered to every act |
| W12 | `overlordMayActW2.ts#mayActW2` | the wrapper passing an entrustment through |
| Wiring 1 to 3 (Edit-tool, restored byte for byte) | `overlord-may-act-w2`, `mail-routes`, `overlord-act-catalogue` | the wrapper builds an open entrustment; `isMayActKebab` drops the cell's heads; the `rule-entrusted` row dropped |

The five `shared/entrust.ts` sets carry floor 1, and the decider's and the wrapper's sets stay at 1.

The property tests:
- **D7**, over a synthetic cause table and synthetic reader places, with a CONTROL case.
- **D4**, the never list written out by hand. It runs over the predicate and the decider: every stated class, every
  effect, item and ask, an "Ask me" row and a batch.
- **Monotonicity over the cell.** Adding a stated or added member never turns a refusal into an allow.
- **The widened oracle.** It covers the existing exhaustive, drawn and monotonicity cases.

## The seams PR 4 takes

- **The facts.** `MayActFacts.entrust` (`EntrustFacts`): PR 4's gatherer reads the stored state, the rows, the members,
  the ladder (`effectiveRung`'s answer), the standing latches with `latchKnown`, and the goals subject.
- **The answers.** The `entrust-refused` arm's `EntrustCellReason` maps straight onto a return reason
  (`ENTRUST_RETURN_REASON_MAP`), and `entrustReasonText` and `readEntrustReason` are its text.
- **The lane.** `ENTRUST_DEADLINES`, `ENTRUST_BATCH_MAX`, `entrustMoveAllowed` and `ENTRUST_TERMINAL_STATES` are the
  lane's and retention's.
- **The door.** `entrustable` is the tap's predicate, and `entrustRungReason` is the door's and the lane's rung word.
- **Later PRs.** PR 6 lifts `staging-absent`. W3 places `askOrAct`, arming and the grants lane in `ENTRUST_READER_PLACES`
  as they become ladder readers.
