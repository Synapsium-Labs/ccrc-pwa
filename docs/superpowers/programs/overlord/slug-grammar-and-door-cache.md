# Programme slug grammar and the door cache proof: task note

The task note of two small Overlord follow-ups carried in one pull request: the programme slug grammar at the coordinator's
doors (ticket slug `programme-slug-grammar-on-coord-doors`) and the door process's delta-cache rename proof (ticket slug
`door-cache-rename-proof-inode-reuse`). No deviation number was allocated for this piece, so departures are recorded by slug.
The coordinator folds this note into the programme ledger; this pull request edits no plan, spec or ledger.

This piece adds no dependence on the coding harness: the predicate is the server's and the PWA's own shared code, and the
cache proof reads only the filesystem the door process writes.

## 1. What `main` held

Measured at `8ff9f4fa5e` (2026-12-01).

| The brief reads | `main` holds | What this piece did |
|---|---|---|
| Two doors check a programme with the secret-slot grammar | Yes: `coordCallsRoute.ts` and `programmeRemainingRoute.ts` call `isSlotSlug` (lower case, digits, hyphens, at most 40) on `:slug` | Both call `isProgramSlug` now; their refusal detail names the programme grammar and `PROGRAM_SLUG_MAX_CHARS` |
| The one owner of the programme grammar is where runs open validate `program` | `shapeProgramSlug` in `shared/api.ts` (letters, digits, `_`, `-`, at most `PROGRAM_SLUG_MAX_CHARS`, which derives to 56); the run door asks it in `openRun.ts` | Kept as the owner; the new predicate derives from it and restates nothing |
| `ledgersSecrets.ts` keeps a private `isProgramSlug` | Yes, the same rule exactly (`shapeProgramSlug`, untrimmed) | Deleted; the store imports the shared predicate |
| A third copy in `flows/outcomeRoute.ts` | Yes | Untouched, as the brief says (the Flows programme's) |
| (not in the brief) | `requestAnswers.ts#blockedBodyOf` checks `programme:<slug>` with the slot grammar too, and its cases pinned `Bad`, `BAD`, `-a` and `a_b` as refused | Taken in this wave on the coordinator's ruling (slug `request-blocked-programme-slug` below) |
| The cache case proves the rename by an inode change | Yes: `expect(ino).not.toBe(ino_before)`, which a filesystem that reuses the freed inode for the next new file answers "the same" | Replaced (section 3) |

## 2. The programme slug predicate

`isProgramSlug(s: unknown): s is string` answers whether a value is a programme slug exactly as `shapeProgramSlug` takes it,
nothing trimmed. It lives in `shared/ledgers.ts`, directly above `isSlotSlug`, so the two grammars sit side by side and each
door's existing import line only changes its name.

Its readers: the call record door, the remaining-work door, the request `blocked` body, and the secrets store's four path
checks. Downstream of the `blocked` body nothing assumed the narrower grammar (measured): the door looks the programme up by
exact slug (`programmeLifecycleRow`), the cycle walk compares `programme:<slug>` nodes as strings, and the store takes any
non-empty `dependsOn`.

The cases, per door (each accept case was red on `main`; the refusal cases were already refused there and now pin the
upper bound and the characters against a predicate that is too loose):

| Slug | Call record door | Remaining-work door | `blocked` body |
|---|---|---|---|
| an underscore (`prog_a`, `a_b`) | 200, recorded | 200, stored | accepted |
| an upper-case letter (`Prog-A`, `Bad`, `BAD`) | 200, recorded | 200, stored | accepted |
| 41 characters | 200, recorded | 200, stored | accepted |
| 56 characters (`PROGRAM_SLUG_MAX_CHARS`) | 200, recorded | 200, stored | accepted |
| 57 characters | 400 `bad-request`, nothing written | 400, nothing written | `depends-on` refused |
| a slash (`prog%2Fa`, `a/b`) | 400, nothing written | 400, nothing written | refused |
| a space (`prog%20a`, `a b`) | 400, nothing written | 400, nothing written | refused |
| an empty slug | 400, nothing written | 400, nothing written | refused |

The accept cases at the doors open their run for a fourth registry row, `lane-c`, because a coordinator owns one live
programme (`openRunOwnershipOf`): `lane-a` already owns `prog-a` in each rig.

The single-definition guard (`server/test/single-definition/vocabularies.test.ts`): `isProgramSlug` is declared in exactly
`shared/ledgers.ts` (on `main` the scan finds the private copy in `ledgersSecrets.ts` instead, so it is red there), and the
untrimmed-shape test `shaped.ok && shaped.slug ===` is written only by the predicate and the six copies older than it, a list
that may only get shorter.

## 3. The door cache proof

The witness is a second hard link to the first cache file, made before the second refresh and held across it. A rename moves
the name `delta` to a new file and leaves the held link alone: it keeps the first text, its link count falls to 1, and `delta`
is a different inode with one link. A write in place changes the held link's text too and leaves it two links. The held link
keeps the first inode alive, so the new file cannot be given its number, and no reuse of a freed inode can make a correct
rename look like a rewrite. The mode 0600 check and the `delta.tmp`-gone check stay.

The case ran green three times in a row alone, and the whole file green once after.

## 4. Mutation rows

| Row | Mutant | Result |
|---|---|---|
| M1 | The door process writes the cache in place (`writeFileSync` of `delta`, no temporary file, no rename) | Red: "the held link keeps the first text" |
| M2 | `isProgramSlug` answers the slot grammar (main's behaviour at every reader) | Red: the four accept cases at each door, and the `blocked` body's two accept cases (10 failed) |
| M3 | `isProgramSlug` answers any non-empty string | Red: the 57-character, slash and space cases at each door, `not.a.slug`, and the `blocked` body's bound and character cases (10 failed) |
| M4 | The sim set's `B2 any programme slug passes`, re-anchored on `isProgramSlug` | Killed (the request-answer mutant sets ran green against their floors) |

Each mutant was applied by hand to the working tree and reverted; the branch holds none of them.

## 5. Departures, by slug

- **`program-slug-predicate-home-ledgers`.** The brief puts the exported predicate beside its type in `shared/api.ts`. That
  file stands exactly at its growth cap (5140 code lines, the capped stage, which no waiver lifts), so the predicate went to
  `shared/ledgers.ts` beside `isSlotSlug`. The grammar keeps one owner, `shapeProgramSlug`; the predicate only asks it. Both
  shared files were claimed by other runs, and each holder agreed to the exact hunk before it was made (the `shared/api.ts`
  hunk was withdrawn when the cap was measured).
- **`request-blocked-programme-slug`.** Found while tracing `isSlotSlug`'s callers: the `blocked` body's `programme:<slug>`
  used the slot grammar. The coordinator ruled it into this wave. Its old cases pinned the slot grammar by copy, not by a
  rule anyone chose, so the cases that refused `Bad`, `BAD`, `-a` and `a_b` now accept them, and refused cases remain for 57
  characters, a slash, a space and an empty slug. The sim mutant `B2` is re-anchored on the new call.
- **`slug-refusals-not-red-before`.** The brief asks every case to be red before the change. The refusal cases cannot be:
  the slot grammar refuses them too. They are shown biting by mutant M3 instead.

## 6. Left for later

- Six inline copies of the untrimmed-shape test predate the shared predicate (`shared/plan.ts#isPlanKey`, which names plan
  keys and may stay, `continuity/routes.ts`, `overlordActRoutes.ts`, `relayBody.ts`, and in the PWA `lib/routes.ts#isProgrammeSlug`
  and `ledgers/ledgerWords.ts`). The ratchet lets each move to `isProgramSlug`; none was touched here.
- `flows/outcomeRoute.ts` still checks its programme with `isSlotSlug`; the coordinator tells the Flows programme.
