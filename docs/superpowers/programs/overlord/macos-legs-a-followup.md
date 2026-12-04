# macOS legs green, PR A follow-up: the advisories of review 4973

The task note of wave 334 (run 4988): the seven minor findings of review 4973 on PR A (#4269), which the coordinator
accepted on condition that they follow in a small PR. Test code and words only: no product source changes, no skip is
added, and no Linux assertion changes. No deviation number was allocated and none is defined here. This PR edits the
plan `docs/superpowers/plans/2026-12-04-macos-legs-green.md` at the coordinator's request (F2, F3, F4, F7), under a
`Ledger-Edit` trailer.

## 1. What each finding became

| Finding | What changed | Where |
|---|---|---|
| F1, the guard's reach | The guard now finds GNU touch's date flag in any position of a `touch` command (`-a -d`, `-m -d`, `-md`, `-c -d`, a quoted `'-d'` or `"-d"`, `-d@1`, `--date=…`, after the file name, after `TZ=… `, after `;`, after a `\n` escape inside a string), and the argv spellings: a string literal that is exactly `touch` followed on the same line by a literal that is the flag (an array, `execFileSync`, `spawn`, `spawnSync`). A new case pins the detector against 20 caught spellings and 11 portable or unrelated lines. The two Linux-gated lines in `tmp-sweep-live.test.ts` (the fake git wrappers, which set an atime from an epoch read at run time) now go through the helper | `server/test/macos-platform.test.ts`, `server/test/tmp-sweep-live.test.ts` |
| F1, the helper's new form | `touchAtSh` takes the epoch as a number, as before, or as `{ sh }`: shell text that yields the epoch when the snippet runs, spelled into the `-t` stamp at run time by perl's POSIX `strftime` over `gmtime`, which refuses anything but a whole second in range (the touch then fails, loudly). `{ only: 'atime' }` adds `-a`. The number form's text is unchanged, so PR A's 13 call sites are untouched | `server/test/ccdWsHelpers.ts` |
| F2 | One sentence in the plan's second-measurement section: ccd-alias-launch and ccd-route-model-id are no Mac evidence for the touch change | the plan |
| F3 | A1's count reads 13; A1 to A5 are ticked; this note records the red and the mutation rows | the plan, this note |
| F4 | The helper's comment says "the one shell-text helper that sets an mtime" and names the node-side `utimesSync` fixtures and the portable local-time `touch -t`; the guard's comment states its reach: the `.ts` files under `server/test`, line by line, comment lines dropped, and what lies outside it (an argv split over lines, `.mjs` and `.sh` files, a name built at run time). The plan's A2 line says the same | `server/test/ccdWsHelpers.ts`, `server/test/macos-platform.test.ts`, the plan |
| F5 | The helper's case first asks perl for America/New_York's offset at 1700000000 and requires `-0500`, with a message saying the zone did not load and the read-back could pass without the prefix; its comment now says 4 to 5 hours, not an hour | `server/test/macos-platform.test.ts` |
| F6 | The number form refuses an epoch past 253402300799 (`TOUCH_AT_MAX_EPOCH_S`, the last second a four-digit year spells); the case pins 253402300799 to `999912312359.59` and refuses 253402300800 and 1e15. The run-time form refuses the same range in perl, and the case runs it with 253402300800, `1.5`, `-1`, `x` and an empty value | `server/test/ccdWsHelpers.ts`, `server/test/macos-platform.test.ts` |
| F7 | "GNU's epoch and free-form date flag" in the guard's title, message and comments, and in the plan's table, in place of "GNU-only date flag" | `server/test/macos-platform.test.ts`, the plan |

Guard lines also changed in one other way: block-comment lines are dropped beside whole-line `//` comments, since the
widened shell arm would otherwise read prose such as "touch refuses -d" in a doc comment. A block-comment line is one
opening with `/*`, or a star line: a star followed by a space, a tab, a slash or the line's end. A star followed by
anything else is code, such as a case arm `*)` in a fake tool's text, which the tree already holds (fix round 1, review
5000 F1).

## 2. The red

**A1's own red (PR A's guard).** PR A's pattern and comment filter, verbatim, run over PR A's parent d73c92ca3b
(2797 `.ts` files under `server/test`, read from git objects): **13 hits in six files**, `ccd-alias-launch.test.ts:377`,
`ccd-fresh-pick.test.ts:140, 302, 405`, `ccd-hibernate-roll.test.ts:1044`, `ccd-route-degrade.test.ts:330`,
`ccd-route-holddown.test.ts:29, 56, 57, 100, 109` and `ccd-route-model-id.test.ts:222, 326`. Over main d6f9c7b8b2 (PR
A merged): 0. A1's mutation row is the same shape as M6 below: one of those lines spelled with the flag again goes red.

**This follow-up's red.** The widened guard, run on main's tree d6f9c7b8b2 with only the guard and the helper changed
(the two `tmp-sweep-live.test.ts` lines not yet moved): **red with 2 hits**, `server/test/tmp-sweep-live.test.ts:676`
and `:686`, both `touch -a -d @…` inside the fake git wrappers, which the old guard passed. After the move: green, 0
hits.

## 3. Mutation rows

Each mutant was one Edit in this worktree, run through the fleet test slice (`macos-platform.test.ts` filtered to the
touch cases, or with `tmp-sweep-live.test.ts`), then reverted; the tree was clean after each.

| # | Mutant | Result |
|---|---|---|
| M1 | the two `tmp-sweep-live` lines left as they were on main | red: the tree guard names both lines (section 2) |
| M2 | the detector replaced by PR A's regex (the flag only as the first word after `touch`) | red: the spelling case reports 12 of the 20 spellings missed (`-a -d`, `-m -d`, `-md`, `-c -d`, both quoted forms, the flag after the file, the `\n` escape form and the four argv forms) |
| M3 | `TZ=UTC0 ` removed from the number form's text | red: the helper case, at its first pinned text |
| M4 | the upper bound removed from the number form | red: the helper case, `expected [Function] to throw an error` |
| M5 | the case's zone set to a name the box cannot load | red: the zone check, `the zone … did not load on this box (its offset at 1700000000 read +0000, not -0500)` |
| M6 | one real line in the tree: `ccd-route-holddown.test.ts:29` spelled `touch -m -d @…` again | red: the tree guard names `server/test/ccd-route-holddown.test.ts:29` |
| M7 | the argv arm switched off | red: the spelling case reports the 4 argv spellings missed |
| M8 | the run-time form's touch made a no-op (`: TZ=UTC0 touch …`) | at the first push: red only in the helper case (`the run-time epoch sets the atime`); the three `tmp-sweep-live` cases that use the wrappers stayed **green**. After fix round 1 (section 4): **red** in all three wrapper cases too, each `the wrapper in …/gitwrap did not stamp the atime of …/repo/data` (`…/gitwrap-late` for the third) |
| M9 | the comment filter widened back to any line opening with a star (fix round 1, F1) | red: the walk's case, `code lines the walk skips`, all three case-arm and star-glued lines |
| M10 | the literal pattern's overlapping arms put back, `(?!\1).` for `(?!\1)[^\\]` (fix round 1, F2) | red by hang: the linear case did not finish, and the run was killed at 150 s (exit 124); with the fix both pinned lines take under a millisecond |
| M11 | review 5000's row A, in the tree: a template literal in `tmp-sweep-live.test.ts` holding the case arm `*) touch -d @1 "$f" ;;` | red: the tree guard names `server/test/tmp-sweep-live.test.ts:25` (at the first push the same line passed) |

## 4. Fix round 1 (review 5000)

- **F1:** the comment filter drops a star line only when the star is followed by a space, a tab, a slash or the line's
  end (section 1); the guard's comment says so, and that a line whose code follows a one-line `/* … */` is still
  dropped (the tree has none). A new case pins comment lines dropped and case-arm lines read (M9, M11).
- **F2:** the argv arm's string-literal pattern is linear: a literal's body is an escape pair or one character that is
  neither its quote nor a backslash. A new case pins a stray quote before 30 escape pairs, bare and in the
  `split('\n')` beside a regex literal shape, each under a second (M10).
- **F3:** the count of the passed lines reads 11 (section 1).
- **F4:** A1's own 13-hit red is recorded in section 2.
- **M8 closed:** each wrapper builder (`touchingGit`, `lateTouchingGit`) now runs its wrapper once and requires that it
  stamped `data`'s atime (exactly the arranged second; for the late wrapper, within a minute of it) and left its mtime,
  then puts the arranged times back. So the three cases built on them ("the sweep's own git read refreshes an atime …",
  "an entry probed and kept is not made touched …", "a probe that runs seconds into the pass …") go red when the
  wrapper's touch does nothing. No existing assertion changed.

## 5. Left open (not this PR's to change)

- Not measured: BSD `touch` and macOS perl. No Mac ran any of this; the run-time form runs on the Mac only in the
  helper's own case.

## 6. What ran

Fix round 1: the same four files through the fleet test slice after every mutant was reverted: 4 files, 260 passed, 11
skipped; the scratch typecheck of the changed files and their imports: 0 errors. M10 ran under a 150 s `timeout`,
which the slice's wrapper runs locally, not in the slice. A1's red was measured by a scratch script over git objects
(section 2). At the first push, CI's fast run on b18ad5b810 ran every server shard green, the whole test project's
typecheck among them.

At the first push:

Through the fleet test slice, Linux, after every mutant was reverted: `macos-platform.test.ts`,
`tmp-sweep-live.test.ts`, `anchors.test.ts` and `deviation-refs.test.ts` alone, together: 4 files, 258 passed, 11
skipped. The test typecheck over the whole test project was killed by the slice's memory cap (exit 137, the known heap
of #3628), so the changed files were typechecked through a scratch project holding only them and their imports: 0
errors. The ledger guard, run locally against `origin/main`: passed by the trailer, layout ok. No other suite was run
(the number form's text is unchanged, so PR A's six ccd files read the same text).
