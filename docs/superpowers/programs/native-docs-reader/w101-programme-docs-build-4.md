# Wave 101: a programme's documents, build 4, the hand-over (task note)

Run 5048, ticket `x6-n2-programme-docs-b4-handover`, with build 3's review carries
(`x6-n2-fu-programme-docs-b3-review3-carries`). Build 4 of
`docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`, planned in
`docs/superpowers/plans/2026-12-03-docs-programme-documents.md` (its "Build 4: the hand-over", written in this build).
Base `main` `467f9204d1`. No plan gate: the build was written with the plan's text and handed in once.

## Task 4.0: build 3's review carries (review 5036)

- **H1 and A1, one cause.** An automatic re-read is set when an auto-class word (such as `docs-busy`) answers. Its timer
  read the key again even when a Refresh had replaced it, and that read, being the programme's newest settled request,
  moved the carry under the key on screen: Retry on a newer failure drew that list where the loading line belongs (H1),
  or a failing stale read blanked the newer list the next Refresh should keep (A1). The timer now does nothing when
  another key is current, and lets go of that key's `retried` mark, so a later read of the key, after a return to it,
  still gets its one automatic re-read. Three cases in `docs-programme-list-view`, under "the automatic re-read is for the
  key still shown":
  - the stale re-read that would answer ok: on `main`'s hook, 7 documents drawn where the loading line belongs;
  - the stale re-read that would fail: on `main`'s hook, the loading line where the list of 5 should stay;
  - a key whose re-read was skipped keeps its one automatic re-read: on `main`'s hook, red at its check that no stray
    read was made.
  The header's sentence on the automatic re-read gains "when its key is still the one asked then". The `retry` contract
  and the carry's sentences hold as written.
- **A2.** The settle comment now gives the rule the hook follows: the newest settled request of the programme moves its
  carry whatever its answer, a superseded failure that was never shown included. No behaviour change, no case.
- **A3.** Build 3's note spells out W98-M18's second mutant: the carry line written
  `answer: state.s === 'ok' ? state.answer : (held?.answer ?? null)`, which reds 1 of 61 here (the case "a new failure
  replaces the carried list ..."), as it red 1 of 58 at fix round 2's tip.

## Task 4.1: `programmeKeyDocs`

- **The move (D-9378), its own commit.** Where an entry opens by its `where` word, and the words it reads as, were
  decided in `pwa/src/docs/programmeList.ts`, which L0 cannot import. Ruled: move, not copy. They are now
  `programmeEntryOpensAt` and `programmeEntryTitle` in `shared/docs.ts`; `rowHref` and `programmeRowView` call them, and
  nothing else in the list changed. The list's cases stayed green and unedited across the move (143 of 143 in
  `docs-programme-list` and `docs-programme-list-view`), and the pwa type check passed.
- **The helper (D-9379).** `programmeKeyDocs(answer: DocsProgrammeResponse | DocsFailureBody): ProgrammeKeyDocs` in
  `shared/docs.ts`, pure. A failure body comes back whole as its own arm. An ok answer gives every key entry in `keyRank`
  order, no count taken, each with the group word it was filed under, its title and date, its `where` word as sent and its
  address in the default view (null for `nowhere`), plus `section` and `path`; the answer's `count` and `keyFrom`; and the
  See all address. The three fields beside the design's four (`section`, `path`, `date`) are passed through or taken from
  the one rule.
- **Cases:** 19 in the new `docs-programme-key-docs`: five for `programmeEntryOpensAt`, three for `programmeEntryTitle`,
  eleven for the helper (see the plan's Task 4.1, Step 2).
- **What was read and stayed green, unedited.** The server files that read `shared/docs.ts` as text or compile it, one at
  a time through the fleet test wrapper: `docs-shared` 320, `single-definition/docs-ring` 89, `single-definition/docs-l0`
  160 (1 skipped), `single-definition/roster-bash` 127, `single-definition/late-census` 83, `single-definition/ask-digest`
  186, `single-definition/update-stall` 124, `single-definition/utf8-bytes` 4, `docs-url` 117, `docs-grammar` 158,
  `docs-budget` 42, `docs-policy` 747, `docs-parity` 89, `redact-profiles` 26, `ci-reach` 36. The type checks of `pwa`,
  `server`, the server's test tree and `agent` pass.

## Task 4.2: the hand-over note

`w101-programme-key-docs-hand-over.md`, beside this note, for the card's builder.

## Mutation rows

Each row was measured red with its mutant in place, written and removed with the Edit tool (the mutation helper runs
Python modules only), and green once restored. The counts are the cases that went red.

| Row | Mutant | Red |
|---|---|---|
| W101-M1 | the automatic re-read's timer drops its current-key check | `docs-programme-list-view` 3 of 61 (the three cases of task 4.0) |
| W101-M2 | the timer skips a superseded key but keeps its `retried` mark | `docs-programme-list-view` 1 of 61 (the skipped key keeps its one re-read) |
| W101-M3 | `programmeEntryOpensAt` opens `nowhere` at the default address | 4 of 162 over three files: `docs-programme-key-docs` 2 (nowhere's own arm; a nowhere key has no address), `docs-programme-list` 1 (the switched-off row), `docs-programme-list-view` 1 (the switched-off row through the view) |
| W101-M4 | `programmeEntryOpensAt` takes any branch as a link | 1 of 162: `docs-programme-key-docs` (a branch name that cannot be a link) |
| W101-M5 | `programmeEntryTitle` reads the file-name title whatever `titleFrom` says | 4 of 162: `docs-programme-key-docs` 2, `docs-programme-list` 1, `docs-programme-list-view` 1 (the link-title cases) |
| W101-M6 | `programmeKeyDocs` keeps the groups' order, no sort by `keyRank` | `docs-programme-key-docs` 1 of 19 (the order) |
| W101-M7 | `programmeKeyDocs` takes every entry, key or not | `docs-programme-key-docs` 4 of 19 (the order, the ledger and task note, `keyFrom` none, `keyFrom` unmeasured) |
| W101-M8 | `programmeKeyDocs` makes an empty success of a failure | `docs-programme-key-docs` 1 of 19 (the failure arm) |
| W101-M9 | `programmeKeyDocs` writes See all with no trailing slash | `docs-programme-key-docs` 2 of 19 (See all, and the encoding case) |

Rows M3 and M5 red the list's own cases too: the list asks the moved rules, so the move left one owner.

## For the ledger

- D-9378 and D-9379 are defined in the plan's "Deviations found". The design's §5.5 table and §7 carry no dated clause in
  this build (the design was outside its paths); each number's entry names the line it amends.
- The list's browser file, `docs-programme-list`, run once over this build (the hook changed under it): 10 of 10, in
  Chrome over the production build.
