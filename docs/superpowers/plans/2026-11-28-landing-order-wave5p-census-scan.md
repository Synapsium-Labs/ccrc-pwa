# Landing order, wave 5p — the landing census derives each file's statements once Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. This plan dispatches nothing itself: the wave is built by a worker the coordinator dispatches.

**Status:** written by the programme's coordinator on 2026-11-28 for the build run it opens once this plan is merged (programme `landing-order`). The case is issue #3775. One independent read checked this text against the code before it merged, and its seven points are applied; there was no plan review run. **Built and merged as #3796 on 2026-11-29 after one review round (run 4325) and no fix round; section 6 says what the build and its review found, and wins over every section before it.**

**Goal:** `server/test/landing-entry-census.test.ts` asserts exactly what it asserts today, and no case of it runs near the suite's 20 s limit: the SQL statements of one file's text are derived once, a symbol's span in the store is looked up once, and the one-time read of the tree runs under a bound of its own.

**Architecture:** One wave, one pull request, test code only. The statement scan gains a cache at its owner, `server/test/scan/symbols.ts`, keyed on the parsed file that `parsedFile` already caches, so every caller gets it and no second scanner is added. The census gains one top-level hook that reads the tree once, outside any case's limit, and its two span helpers look a symbol's span up once per name. No case is added to, removed from or reworded in the census.

**Tech Stack:** TypeScript ESM tests (Vitest). Node >=22.16.0.

**Spec:** `docs/superpowers/specs/2026-09-23-landing-order-and-main-churn-design.md` §5.5, whose one-writer rule the census holds. This wave changes no rule of it.

**Source baseline:** `origin/main` at `4566d9819cbe98387db790890ae398ae56e47e6a`. Every present-tense claim about the code below was read there. A builder whose dispatch base is newer re-reads each cited owner before changing it and says what moved in its note.

## Global Constraints

- **No product code changes.** The wave edits three files under `server/test/` and adds one note. `server/test/scan/parse.ts` is not edited.
- **The census's cases do not change:** the same 40 cases, the same names, the same assertions. The only edits to that file are the hook of section 3.2 with its import and the two helpers of section 3.3.
- **No assertion on time.** A case that asserts a duration is a load flake of its own. Times are measured and written in the note.
- **Every test and typecheck runs through `ccrc test -- <command>`,** foreground, one file per process, `--maxWorkers=2`.
- **One push per round,** on the workspace's own branch. Before each push the worker reads its own claims and takes a lapsed one again: a claim has a hard expiry.
- **Deviation numbers are issued, never chosen.** This plan defines none. A departure found while building is named by slug in the wave-done mail, never in a tracked file; the coordinator issues its number.
- **Nothing private** in any file, commit message or pull request text.

## Review Focus

What the cases below do not exercise, most likely first. Each is left out on purpose and said here so that a reviewer does not take silence for coverage.

1. A caller that changes a statement object it was given. After this wave the objects are shared between calls, so such a change would show in a later call. Task 1 reads every caller for it; no case can prove the absence for callers written later.
2. A file whose text changes while its path and length stay the same. The cache is keyed on the parsed object, and `parsedFile` makes a new one whenever the text differs, so this holds by `parsedFile`'s own comparison of the whole text. T2 rewrites a file with text of another length; it does not pin the equal-length case apart.
3. The census under the load of a full shard. The times in the note are of the file alone at a stated load average. The first report was a timeout inside a fast run's shard, which a run alone cannot reproduce.
4. The other five test files that call `sqlStatementsInFile` and the one more that imports `sqlStatementsIn` (Task 3 names them). Their own files are run once each and must stay green unedited; no new case is written for them.
5. Memory. The cache holds one statement list per parsed file for the life of the test process, beside the parse that `parsedFile` already holds. It is not measured.
6. A store rewritten while the census runs. Section 3.3 keeps a symbol's span for the life of the file's run. The census reads the real `server/src/coord/store.ts`, which no case of it rewrites; a case added later that did would read a stale span.

## 1. The case

Issue #3775 holds the record. In short:

- On 2026-11-28 the census case that begins "advanceLanding owns pin, repin, ejection and quarantine" hit the 20 s limit in a pull request's fast run. That pull request changes no landing file.
- The coordinator ran the file alone the same day at a load average of about 10: 40 of 40 cases pass in 72 s. That case took 17.2 s, the file's first case 12.5 s, two more about 6 s each, and nine about 3 s each.
- The cause, read in the code: `sqlStatementsInFile` calls `statementsOf`, which calls `stringExpressions` (`server/test/scan/parse.ts#stringExpressions`), and that builds a new syntax tree from the file's text on every call. `parsedFile` caches its own parse; the statement scan does not use it. Each `FILES.flatMap((f) => sqlStatementsInFile(f))` of the census therefore parses every source file of `server/src` again, 648 files at the baseline (`min: 150` in the census's `walkSrc` call is a floor on the number of files, not on their length). The census's cases make that pass nineteen times, and the slow case four times.
- A second cost, in the slow case above all: the census's helpers `inWriter` and `inSymbol` call `symbolOf` for every statement they test, and `symbolOf` goes through `parsedFile`, which reads the file from disk again to compare its text. The file is `server/src/coord/store.ts`, 810 027 bytes at the baseline. The slow case tests every statement of the tree outside the schema file twice that way.
- The file runs on every pull request's fast run and in every merge-queue run, and the pass grows with `server/src`.

## 2. File responsibilities

| File | Change |
|---|---|
| `server/test/scan/symbols.ts` | the statements of one parsed file are derived once (section 3.1) |
| `server/test/scan-symbols.test.ts` | two new cases, T1 and T2 (section 4) |
| `server/test/landing-entry-census.test.ts` | one top-level hook that reads the tree once (section 3.2); the two span helpers look a symbol up once per name (section 3.3) |
| `docs/superpowers/programs/landing-order/wave5p-census-scan.md` | the builder's note: times before and after, the mutation rows, the suites run |

## 3. The change

### 3.1 The cache, at the owner of the scan

In `server/test/scan/symbols.ts`:

- A module-level `WeakMap<ParsedFile, SqlStatement[]>` holds the whole-file statement list of a parsed file. Its key is the object `parsedFile` returns. `parsedFile` returns the same object while a path's text is unchanged and a new one when the text differs, so a file rewritten between two calls is scanned again, as that function's comment promises today.
- One private function, `allStatementsOf(parsed: ParsedFile): SqlStatement[]`, fills and reads the map: on a miss it derives the list exactly as `statementsOf(parsed, 0, parsed.text.length)` does today, and stores it.
- `sqlStatementsInFile(file: string): SqlStatement[]` keeps its signature and returns a new array holding the cached statements: `[...allStatementsOf(parsedFile(file))]`. A caller may sort or filter the array it gets. The statement objects are shared and are not to be changed; the function's comment says so.
- `sqlStatementsIn(symbol: SourceSymbol): SqlStatement[]` keeps its signature and returns the cached statements inside the symbol's span, by the test `statementsOf` applies today: a statement is kept when `start >= symbol.start` and `end <= symbol.end`.
- A `__`-prefixed path keeps today's behaviour: `parsedFile` answers a new empty parse for it on every call, so nothing of it is ever served from the map.

The order of a file's statements, each statement's fields and the two functions' results are unchanged for an unchanged text.

### 3.2 The census reads the tree once, under its own bound

In `server/test/landing-entry-census.test.ts`, at the top level of the file and after `FILES` is defined:

```ts
// Wave 5p (#3775): the one parse of the tree, outside any case's 20 s limit. Every later pass over FILES is served
// from the scan's cache (`scan/symbols.ts`); it still reads each file's text from disk to compare it.
beforeAll(() => { for (const f of FILES) sqlStatementsInFile(f); }, 120_000);
```

`beforeAll` joins the file's import from `vitest`. `writes`, `allWrites` and every case keep their text.

The bound is 120 s because the hook took about 9 s alone at a load average of about 13 (section 3.4), and the first report was a timeout inside a shard, which loads the box more than a run alone.

### 3.3 The census looks a symbol's span up once

In the same file, `inWriter` and `inSymbol` read their span through one memo in place of a `symbolOf` call per statement:

```ts
const SPANS = new Map<string, { start: number; end: number }>();
/** A symbol's span in the store, looked up once per name for this file's run (wave 5p, #3775): `symbolOf` reads the
 *  store from disk on every call, and the cases below ask per statement. No case rewrites the store. */
const storeSpan = (name: string): { start: number; end: number } => {
  let s = SPANS.get(name);
  if (s === undefined) { s = symbolOf(STORE, name); SPANS.set(name, s); }
  return s;
};
```

`inWriter` reads `storeSpan(WRITER)` and `inSymbol(name)` reads `storeSpan(name)`, each where it calls `symbolOf(STORE, …)` today. Their conditions and every other call of `symbolOf` in the file are unchanged. A name with no symbol, or with two, still throws from `symbolOf` on its first lookup, with the same message.

### 3.4 What a throwaway copy measured

On 2026-11-28 the coordinator applied sections 3.1 to 3.3 to a working copy, ran the file alone and restored both files. This is what the build is expected to reproduce, not a result to copy into the note:

| Run, the file alone | Load average | File | Cases together | The slow case | Slowest case |
|---|---|---|---|---|---|
| the baseline | about 10 | 72.1 s | 71.4 s | 17.2 s | 17.2 s |
| sections 3.1 and 3.2 | about 14 | 17.8 s | 7.9 s | 4.6 s | 4.6 s |
| sections 3.1 to 3.3 | about 13 | 12.5 s | 3.4 s | 0.16 s | 1.3 s |

The difference between a file's time and its cases' is, from the second row on, mostly the hook.

## 4. The cases

Both go in `server/test/scan-symbols.test.ts`, in a new `describe` named `scan/symbols.ts derives one text's SQL statements once (wave 5p)`. Each writes its fixture under `mkdtempSync(path.join(tmpdir(), 'scan-symbols-'))`, as the file's other cases do, and removes it in a `finally`; `parsedFile` takes an absolute path.

**T1, `a second read of an unchanged file returns the same statement objects`.** A fixture file holds one function with `db.prepare('UPDATE runs SET state = ? WHERE id = ?')`.

```ts
const a = sqlStatementsInFile(file);
const b = sqlStatementsInFile(file);
expect(a).toHaveLength(1);
expect(b).not.toBe(a);          // a new array each call
expect(b[0]).toBe(a[0]);        // the same statement object: derived once
const sym = symbolOf(file, 'f');
expect(sqlStatementsIn(sym)[0]).toBe(a[0]);   // the span read is served from the same list
```

Red on the baseline at `expect(b[0]).toBe(a[0])`: today each call derives new objects.

**T2, `a file rewritten between two reads is scanned again`.** The same fixture is read once, rewritten so that its statement is `db.prepare('DELETE FROM mail WHERE id = ?')` inside a function body one line longer, and read again.

```ts
expect(sqlStatementsInFile(file).map((q) => `${q.verb} ${q.table}`)).toEqual(['UPDATE runs']);
writeFileSync(file, rewritten);
expect(sqlStatementsInFile(file).map((q) => `${q.verb} ${q.table}`)).toEqual(['DELETE mail']);
```

Green on the baseline: it is a characterization case of the promise the cache must keep.

## 5. Mutation table

Each row is one change to the code under test, measured by the named case, then restored. The builder records the red assertion and the restored file's sha256 in the note.

| id | Mutation | File mutated | Predicted |
|---|---|---|---|
| M-nocache | `allStatementsOf` derives the list on every call and stores nothing | `server/test/scan/symbols.ts` | T1 red at the shared-object line; T2 green |
| M-pathkey | the cache is a `Map` keyed on the file's absolute path, never refreshed | `server/test/scan/symbols.ts` | T2 red at its second `toEqual`; T1 green; by a reading of its fixture, not a run, the existing case "sqlStatementsIn lower-cases the table and reads every statement of a multi-statement string" red too, because it rewrites a file an earlier case scanned |
| M-nospan | `sqlStatementsIn` returns the whole-file list, the span test removed | `server/test/scan/symbols.ts` | by a reading, not a run: red in "sqlStatementsIn lists a symbol's SQL (…)" and in "sqlStatementsIn lower-cases the table (…)"; "sqlStatementsIn follows code that moves" green; T1 and T2 green |
| M-nohook | the census's `beforeAll` removed | `server/test/landing-entry-census.test.ts` | no case red: the hook bounds time and decides nothing. The note records the first case's time with and without it |
| M-nomemo | `storeSpan` calls `symbolOf` on every call and stores nothing | `server/test/landing-entry-census.test.ts` | no case red, for the same reason. The note records the slow case's time with and without it |

A row that comes out redder or greener than predicted is reported as measured, with the reason, never adjusted to fit.

## Wave 5p — the build (Tasks 1 to 3, one pull request)

### Task 1: the cases and the cache

**Files:** Modify: `server/test/scan/symbols.ts`. Test: `server/test/scan-symbols.test.ts`.

- [ ] **Step 1:** claim the three test files of section 2. Before any edit, run `server/test/landing-entry-census.test.ts` alone with `--reporter=verbose` and keep the per-case times and the box's load average: this is the note's "before".
- [ ] **Step 2:** add T1 and T2 as section 4. Run `scan-symbols.test.ts` alone. Expected: T1 red at its shared-object line, T2 green, every other case green.
- [ ] **Step 3:** make the change of section 3.1. Run the file alone. Expected: every case green.
- [ ] **Step 4:** read every caller of `sqlStatementsInFile` and `sqlStatementsIn` under `server/test/` for a write to a statement object it was given (an assignment to a field, a `delete`, an in-place change of a field's value). Expected: none. One found is a finding: stop and mail the coordinator the file and the line.
- [ ] **Step 5:** measure rows M-nocache, M-pathkey and M-nospan, one at a time, restoring by sha256.
- [ ] **Step 6:** commit.

### Task 2: the census's hook

**Files:** Test: `server/test/landing-entry-census.test.ts`.

- [ ] **Step 1:** make the changes of sections 3.2 and 3.3.
- [ ] **Step 2:** run the file alone with `--reporter=verbose`. Expected: 40 of 40 green, the same case names as in Step 1 of Task 1, and times of the order of section 3.4's last row. Keep the per-case times, the file's duration and the load average: this is the note's "after". A slow case above 5 s is a finding to mail, with the times, before the push.
- [ ] **Step 3:** measure rows M-nohook and M-nomemo, one at a time: the first case's time with the hook removed, and the slow case's time with the memo removed, each restored by sha256.
- [ ] **Step 4:** commit.

### Task 3: the note and the gate

**Files:** Create: `docs/superpowers/programs/landing-order/wave5p-census-scan.md`.

- [ ] **Step 1:** write the note: before and after (the file's duration, its three slowest cases, the load average of each run), each mutation row with its command, what it measured and the restored sha256, and the suites run with their counts.
- [ ] **Step 2:** run alone, one file per process: the other five test files that call `sqlStatementsInFile` (`coord-store`, `mail-hardening`, `run-binding-bind-records`, `single-definition/time-ports` and `switches`) and the one more that imports `sqlStatementsIn` (`run-binding-census`); the server's test typecheck once; `anchors`, `citations` and `deviation-refs` from `server/`. Expected: green, with no edit to any of those files. A red is reported as measured, with the file run alone a second time before it is called a break.
- [ ] **Step 3:** check mail, probe the merge against `main`, push once as a draft pull request, wait for the pull request's run on that exact head, and send the wave-done.

## 6. As built (run 4317, review run 4325)

The coordinator's record, written after #3796 merged (`fb7af7429b5ee9b251377a981d3ce529211c584f`, 2026-11-29 05:48Z). It wins over every section before it.

- **The change is the plan's.** Four files, nothing under `server/src/`, `scan/parse.ts` untouched. The builder dropped the private `statementsOf`'s `from` and `to` parameters, because the span test now lives in `sqlStatementsIn`; the review read its body as byte for byte the same apart from that moved span test. The builder's one reading of the plan's wording: T1 and T2 each make and remove their own fixture directory, where the file's older cases share one.
- **Red first.** With T1 and T2 added and `symbols.ts` unchanged, T1 failed at its shared-object line and the other 13 cases passed.
- **Times, the census alone.** The builder, through the fleet's test slice at a load average of about 5: 64.55 s and 11.67 s for the file, 15.7 s and 0.16 s for the case that had timed out. The review, on the test box, with the fleet box's load average at about 15 for the run before and 14 to 12 for the run after: 63.7 s and 11.9 s for the file; 15.3 s for the case that had timed out, before; 1.13 s for the slowest case after, which is another case. In the pull request's shard the 40 cases took 7.0 s. Section 3.4's figures were of the same order.
- **The rows.** All five came out as section 5 predicted, in both the builder's and the review's runs, the two predicted partly by reading (M-pathkey's older case and M-nospan) included. The review added three mutants of its own: `sqlStatementsInFile` returning the cached array itself (T1 red) and a span memo keyed on a constant (8 census cases red) are caught; a cache keyed on the path and refreshed by text length leaves every case of `scan-symbols` green.
- **M-nohook, the pair section 5 asked for.** The note compares the first case without the hook with another case with it. The review measured the pair: 8.88 s without the hook and 79 ms with it, at a load average of about 3. The note's rows also name no command line.
- **Known limits, carried with no wave** (call 2246). No case pins a rewrite of the same length (Review Focus 2), and the shared statements are a comment, not frozen objects (Review Focus 1). The code is correct on both: `parsedFile` returns a new object whenever a file's text differs, and the builder and the review each read every caller and found none that writes a statement.
- **A limit no call covers.** The span memo of section 3.3 has the same kind of limit (Review Focus 6): a case that rewrote the store would read a stale span. No case of the census rewrites it.
- **The test typecheck.** The builder's local run of the whole server test typecheck was stopped twice at the test slice's memory cap; the pull request's hosted run passed it.
- **The checks.** The pull request's fast run on its head `18f942b7` ran and passed every file the review's brief named, each listed in one of its twelve shards. The review judge read `proof-not-built` as its one blocking reason; by the operator's standing rulings it holds no pull request here.
- **The rulings.** The coordinator accepted the tip with no fix round (call 2245). The missing M-nohook pair and command lines are recorded in this section and in the ledger; the note is not changed.

## What this does not claim

- It does not make the census immune to load. It removes the repeated parse and the repeated read of the store; the one remaining parse of the tree sits under a 120 s bound of its own.
- It does not change what the census holds: which statement writes which table, and from which symbol.
- It does not speed up `parsedFile`, which still reads each file's text from disk on every call to compare it.
- It does not look for the same pattern in suites that do not use `scan/symbols.ts`.

## Deviations found

None is defined by this plan. A departure found while building takes a number the coordinator issues; its definition here is the one edit allowed outside section 2's files, on the builder's branch, with a `Ledger-Edit:` trailer on the head commit.
