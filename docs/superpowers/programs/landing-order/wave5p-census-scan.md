# Landing order wave 5p: the landing census derives each file's statements once (#3775)

Run 4317 (wave 38). Plan: `docs/superpowers/plans/2026-11-28-landing-order-wave5p-census-scan.md`, Tasks 1 to 3, one pull
request. Built on `main` `a67a0f3ab7ceb08640452f94afaa70d21fa5730e`, which holds the plan's section 3.3.

## What changed

- `server/test/scan/symbols.ts`: the statements of one parsed file are derived once, in a `WeakMap` keyed on the object
  `parsedFile` returns. `sqlStatementsInFile` returns a new array of the cached statements, and `sqlStatementsIn`
  returns the cached statements inside the symbol's span, by the same test as before. The private `statementsOf` lost its
  `from` and `to` parameters: the whole-file call was the only one that filtered nothing, and the span test now lives in
  `sqlStatementsIn`. The derivation of each statement is untouched.
- `server/test/scan-symbols.test.ts`: two cases, T1 and T2, in the new `describe` of the plan's section 4.
- `server/test/landing-entry-census.test.ts`: the `beforeAll` hook of section 3.2 with its import, and `storeSpan` with
  the two helpers that read it (section 3.3). The 40 cases are not edited.
- Nothing under `server/src/`, and `server/test/scan/parse.ts` is not touched.

What moved since the plan's baseline (`4566d9819c`): nothing in the three test files or in `scan/`. `server/src/coord/store.ts`
grew from 810 027 to 810 458 bytes.

## Red first

`scan-symbols.test.ts` with T1 and T2 added and `symbols.ts` unchanged: 13 passed, 1 failed. T1 failed at
`expect(b[0]).toBe(a[0])` (`scan-symbols.test.ts:234`, "expected { verb: 'UPDATE', table: 'runs', ... } to be { ... }
// Object.is equality"). T2 and the 12 older cases passed. After section 3.1: 14 of 14 passed.

## Task 1 Step 4: callers that write to a statement

Every caller of the two functions under `server/test/` was read: `coord-store`, `mail-hardening`,
`run-binding-bind-records`, `run-binding-census`, `single-definition/time-ports`, `switches` and the census itself. Each
only filters, maps, tests with a regular expression or compares `start` and `end`; none assigns to a field of a statement,
deletes one, or changes a field's value in place. `single-definition/advance-switches` and `scan/parse.ts` name the
functions only in a message and a comment. Found: none.

## Times: the census alone, `--reporter=verbose`, `ccrc test`

| Run | Load average (start, end) | File | Cases together | Slowest case |
|---|---|---|---|---|
| baseline, before any edit | 5.02, 3.95 | 64.55 s | 63.9 s | 15.7 s |
| sections 3.1 to 3.3 | 5.40, 6.49 | 11.67 s | 3.1 s | 1.1 s |
| M-nohook (hook removed) | 6.66, 6.13 | 11.87 s | not summed | 8.2 s |
| M-nomemo (memo removed) | 6.97, 8.55 | 17.07 s | 7.9 s | 4.9 s |

Three slowest cases before: "advanceLanding owns pin, repin, ejection and quarantine on landing_entries" 15.7 s,
"pinnedSha has one writer, advanceLanding, but for the genuine no-run creation INSERT (5f)" 10.6 s, and "ejections has
one writer, advanceLanding" 5.5 s. After: "one allocator: the entry id is the facts' nextId..." 1.1 s, then 0.31 s and
0.21 s. The case that was slowest before runs in 0.16 s.

The case names are the same 40 in the same order before and after (compared by a script over the two verbose logs). No
case above 5 s after the change. The baseline here is lower than the plan's 72.1 s and 17.2 s because the box was
less loaded (about 5 against about 10); the ratio is of the same order as the plan's.

## Mutation rows

Each was applied with the edit tool, the named file run alone, and the change written back with the edit tool; the
restored file's sha256 was compared with the committed one and read as equal each time. The Python helper was not used.
sha256 of `server/test/scan/symbols.ts` restored: `a0bafc8bcbde82f7f5ee588adefb936322b3ce42cbb98fe393e1e87a6c7a7aa4`.
sha256 of `server/test/landing-entry-census.test.ts` restored: `57a9fd23b978b56b5b3f80e8f022641c97aa584cd4af94e1d60249b9734f9465`.

| id | Change | Measured | As predicted |
|---|---|---|---|
| M-nocache | `allStatementsOf` stores nothing | `scan-symbols.test.ts`: T1 red at line 234 (the shared-object line), 13 passed | yes: T2 green |
| M-pathkey | cache is a `Map` keyed on `parsed.path`, never refreshed | T2 red at line 247 (its second `toEqual`: expected `['DELETE mail']`, got `['UPDATE runs']`); T1 green; the older case "sqlStatementsIn lower-cases the table and reads every statement of a multi-statement string" red too at line 147 ("expected +0 to be 1") | yes, including the reading-only prediction about the older case |
| M-nospan | `sqlStatementsIn` keeps every statement of the file | "sqlStatementsIn lists a symbol's SQL (...)" red at line 101 and "sqlStatementsIn lower-cases the table (...)" red at line 146 ("expected 2 to be 1"); "sqlStatementsIn follows code that moves", T1 and T2 green | yes, which was a prediction by a reading |
| M-nohook | the census's `beforeAll` removed | 40 of 40 green; the first case to scan took 8.2 s ("pinnedSha has one writer..."), against a slowest case of 1.1 s with the hook; the file took 11.87 s against 11.67 s | yes: no case red, the parse moves into the first case |
| M-nomemo | `storeSpan` calls `symbolOf` on every call and stores nothing | 40 of 40 green; the slow case took 4.9 s against 0.16 s with the memo; the file took 17.07 s | yes: no case red |

## Suites run, one file per process, from `server/`

| File | Result |
|---|---|
| `landing-entry-census` | 40 passed (the "after" run above) |
| `scan-symbols` | 14 passed (12 older, T1, T2) |
| `coord-store` | 271 passed |
| `mail-hardening` | 19 passed |
| `run-binding-bind-records` | 25 passed |
| `run-binding-census` | 3 passed |
| `single-definition/time-ports` | 94 passed |
| `switches` | 21 passed |
| `anchors` | 9 passed |
| `citations` | 4 passed |
| `deviation-refs` | 35 passed |

None of those neighbouring files was edited.

## The typecheck

`tsc --noEmit -p test/tsconfig.tests.json` (every server test) did not complete on this box: it was killed twice by the test
slice's 6G memory cap (exit 137), with another session's runs holding 2.8G of it. In its place, a scratch project
extending the server's `tsconfig.json` over `scan/symbols.ts`, `scan-symbols.test.ts` and `landing-entry-census.test.ts`
and everything they import was clean (exit 0). The pull request's run is the whole-tree check.

## Not kept from the plan

Nothing. One reading of the plan's wording: the cases of section 4 create a fixture directory each and remove it in a
`finally`, as written, where the file's older `describe` blocks share one directory.
