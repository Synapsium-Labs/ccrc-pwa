# Docs links that open on the branch that has the page: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Docs reader link to a document that exists on some branch of its project opens the document, and says
truthfully where it was found. A lookup that cannot finish says so, and never reads as "not found".

**Architecture:** One wave (native Docs reader wave 88), building on a design step:
- **Design step (B0):** the spec below, this plan, and two characterization files that pin today's two failures on `main`.
- **ccd (B1, B2):** a new read verb, `docs-where`, in the Docs helper, behind the capability token `docs-where-v1`, with
  the agent's exec whitelist row.
- **Server (B3, B4):** one read route, `GET /api/docs/:project/where`, through the docs lane's flight, read lane and a
  micro-cache beside the index's.
- **Reader (B5 to B7):** one pure decision, `pwa/src/docs/branchFallback.ts`, which replaces
  `docsDefaultBranchFallback`, and `DocsScreen`'s existing redirect, which acts on it. The redirect note gains an
  optional list of the other branches.

**Tech Stack:** TypeScript; Fastify; ccd (bash, with the Docs helper in Python); React 19; vitest, and the browser leg
under `pwa/browser/*.browser.test.ts`.

**Spec:** `docs/superpowers/specs/2026-12-02-docs-absent-path-branch-fallback-design.md`. Read it first. It is the one
home of each fact this plan builds:
- the verb's steps and its answer: §2.1;
- the route, gate, flight and cache: §2.2;
- the reader's four answers, the banner and the loop rule: §2.3;
- the branch choice: §3;
- the address: §4;
- the bounds and the absent-versus-unmeasured rule: §5;
- the open question on names: §6;
- the capability and rollout: §7.

## Global Constraints

- **Nothing is built before the coordinator's go.** Before it, only B0 is done: this plan, the spec, and the
  characterization cases.
- **`pwa/src/lib/api.ts` and the parity spec** are not edited until the coordinator mails that wave 87's pull request
  has merged. Then this branch absorbs `main` with `git merge`, and B6 starts.
- **Rings and context.** The context is C9 (docs) throughout.

  | Ring | Files |
  |---|---|
  | L0 | `shared/docs.ts`: the answer type, the bounds, the verb word. It imports nothing new |
  | L1 | `server/src/docs/policy.ts` (the query parse, the flight key, the job, the cache bounds); `pwa/src/docs/branchFallback.ts` (the decision). No I/O, no clock, no React |
  | L2 | `server/src/docs/ports.ts`: `DocsReader.where`, declared by the routes |
  | L3 | `server/src/docs/ccdsource.ts` (the adapter and its belief); `server/src/ccdargv.ts` (the argv, the token, the `ccdCan` row); `pwa/src/lib/api.ts` (the fetch) |
  | L4 | `server/src/docs/routes.ts`, `server/src/docs/cache.ts`; `pwa/src/docs/useDocsVisit.ts`, `pwa/src/screens/DocsScreen.tsx` |

- **One owner per fact.**
  - ccd's `resolve_default`, `valid_bare_ref` and `relation_of` decide the default view, the grammar and the served
    side. The new verb calls them and writes no rule of its own.
  - `branchFallback.ts` is the only place that decides a fallback. `docsDefaultBranchFallback`'s arm moves into it:
    characterization first, the move commit changing only imports, and the new arms in later commits.
  - `DocsScreen`'s `refRedirect` stays the only path that follows a fallback.
- **Wire.** Additive only. `FLEET_PROTO` does not move, and no existing failure word changes meaning. The verb answers
  only words already in ccd's `FAILURES`.
- **Untrusted text.** A branch name is repository text. It is admitted by `valid_bare_ref` in ccd, by `isDocsBareRef`
  in the adapter, and by `parseDocsRef` before it becomes an address. It is drawn as text, and is never a link target
  in any other way.
- **ccd.**
  - The `ccd/ccd` change keeps `ccd/contexts.tsv` true: add the `cmd_docs_where` row, C9.
  - It runs only in fixture HOMEs through the harness (`makeCcdHarness`, `runCcdDocs`).
  - It is checked with `shellcheck` on `ccd/ccd` alone, never the whole ratchet.
  - `ccd/ccd` is claimed by a kit wave as of 2026-12-02. B2 sends that claim's holder an exact diff packet against the
    named `main`, and waits for a yes.
- **Peer-held files.** Before editing, read the claims listing for each of these, and send an exact diff packet when
  one is held:
  - `pwa/src/docs/docsText.ts`, held by a rebrand wave on 2026-12-02;
  - `pwa/test/docs-screen.test.tsx` and `pwa/src/lib/api.ts`, held by wave 87.

  New tests go into new files where they can, so no held test file has to change.
- **Growth.** `pwa/src/lib/api.ts` carries a ceiling of 40 net code lines per change. The new loader is about 15.
- **No new dependency**, no new door that is not a read, and no box token.
- **The coordinator's go (2026-12-02)** carries seven conditions, written into spec §2.1, §2.3, §5 and §7 and owned
  below:
  1. one redirect at most: B5, B7;
  2. the default-carries stop and the ancestry cap: B2;
  3. a symlink never carries: B2;
  4. the must-refuse argv set: B2 (ccd refuses by position, before discovery), B3 (the argv builder cannot emit a
     seventh token or a value outside the grammar), B4 (the parse). The agent row stays prefix data (E11 (a)), with its
     cases for a bare verb and a wrong flag, in B3;
  5. no lookup outside branches: B5;
  6. the older-box sentence: B6;
  7. the census counts: the hand-off.
- **Census counts** (condition 7). The new route is one more session-gated read, so the gate, route and caps
  censuses change their counts. Other pull requests move the same counts this week, so they are re-derived on `main`
  after the one fetch before the push, never written from memory.
- **The pull request body** says in one line that the fix reaches people only once the fleet box, and then the server
  box, run the release that holds it.
- **Tests.**
  - Each guard ships with a test measured red with the guard mutated (the Mutation rows), and the PR says which.
  - Every test and typecheck runs through `ccrc test -- <command>`, one file at a time, in the foreground, with a timeout
    of at least 600000 ms.
  - Fixtures use only `project-a`, `branch-a`, `branch-b` and `lane-a`.
- **The fast pull-request run does not run** the browser files, or a test that reads a changed source file as text. The
  worker runs those itself and reports the counts.
- **Public repository.** Scan every changed file for private names before each commit and before the push. Push once
  per round (D-8397).
- **Promise.** None. Docs is not a Horkos product with a Promise in this repository.

## Review Focus

| Input or condition | Expected behaviour | Owning test |
|---|---|---|
| **A1 (spec §1.1, the operator's case):** a spec of `project-a`, not this repository, absent at origin's `main` and on exactly one branch `ws/a`, locally and at origin, linked at the default view | Opens from `ws/a` with the banner; `ws/a` is one carrier, served from the side the ref view serves | B2, B7 |
| A path only on `branch-a`, opened at the default view | Opens at `?ref=branch-a`, replacing the history entry, with the banner | B7 |
| The same path on `branch-a` and `branch-b`; `branch-b` touched it last, `branch-a`'s tip is newer | Opens `branch-b`; the banner lists `branch-a` | B2, B7 |
| `branch-a` local is behind its origin, and only the local side has the path | `branch-a` is not listed | B2 |
| A name outside the bare grammar carries the path | Not listed; counted `unaddressable` | B2 |
| `?ref=branch-a` after `branch-a` is merged and deleted | Opens the default view with "branch is gone" | B7 |
| `?ref=branch-a` gone, the default branch lacks the page, `branch-b` carries it | One redirect to `branch-b`; the sentence says both | B5, B7 |
| `?ref=branch-a` gone, and no branch carries the page | Today's failure view, unchanged | B5 |
| The default branch carries the path, and 700 branches do too | `carriers: null`, `skipped: 'default-carries'`; no ancestry check is made | B2 |
| More two-sided names whose sides differ than `DOCS_WHERE_MAX_SIDES` | At most 16 checks; `bounded` | B2 |
| The path is a symlink on `branch-a` | `branch-a` does not carry it | B2 |
| A seventh token, a flag for a value, a value starting with `-`, an empty value, a newline in the path, `--ref` or `--commit` | Refused at the server's parse and by ccd before any git call | B2, B4 |
| An outside folder's page; a project that is not a git repository | No lookup is asked | B5 |
| A fleet box without `docs-where-v1` | Today's not found plus the older-box line; no exec | B3, B5 |
| The lookup times out, or the lane is busy | Not found plus the unmeasured line with Retry; never bare not found | B5, B7 |
| More refs than `DOCS_WHERE_MAX_REFS`, and none of the checked ones carries the path | Not found plus "checked the newest N of M" | B2, B5 |
| A Refresh between two lookups | The second lookup runs ccd again | B4 |
| A fallback's landing page whose listing lacks the path (the branch moved between the lookup and the listing) | That view's own not found; no second lookup and no second redirect | B5, B7 |
| Back after a fallback | Leaves the page in one step | B7 |
| A query with `ref` or `at` on the where route | `bad-request` before any read | B4 |
| A configured default branch that disappeared | Today's redirect and note, unchanged | B5 |

---

## Waves and file ownership

| Step | Tasks | Claims (create or modify) | Depends on |
|---|---|---|---|
| B0 (design) | B0.1, B0.2 | this plan; the spec; new `server/test/ccd-docs-absent-path-today.test.ts`, `pwa/test/docs-absent-path-today.test.tsx` | none |
| Build, ccd | B1, B2 | `shared/docs.ts`; `ccd/ccd`; `ccd/contexts.tsv`; `server/test/ccdCapTokens.ts`; new `server/test/ccd-docs-where.test.ts`; the caps census tests that list every token (found by the first red run) | the go |
| Build, server | B3, B4 | `server/src/remote/runner.ts`; `agent/src/whitelist.ts`; the agent's whitelist tests; `server/src/ccdargv.ts`; `server/src/docs/ports.ts`, `ccdsource.ts`, `policy.ts`, `cache.ts`, `routes.ts`; `server/test/docs-source-w5b.test.ts` or new `docs-source-where.test.ts`; new `server/test/docs-routes-where.test.ts`; the verb-gate test | B1 |
| Build, reader | B5 to B7 | new `pwa/src/docs/branchFallback.ts`; `pwa/src/docs/docsLinks.ts` (the move); `pwa/src/docs/useDocsVisit.ts`; `pwa/src/screens/DocsScreen.tsx`; `pwa/src/docs/docsText.ts`; `pwa/src/lib/api.ts`; new `pwa/test/docs-branch-fallback.test.ts`, `pwa/test/docs-branch-fallback-screen.test.tsx`, `pwa/browser/docs-branch-fallback.browser.test.ts`; the note `docs/superpowers/programs/native-docs-reader/w88-absent-path.md` | B3, and wave 87 merged |

## Deviation numbers

The coordinator issued a block of numbers for this wave. Each one used is defined once, in "Deviations found" below, in
the commit that needs it, and an unused number is never written. The build used two:

| Step | Number | What it records |
|---|---|---|
| B2 | D-9269 | `docs-where` as a ccd read legitimately different from `docs-tree`'s resolution (one batched probe of many refs for one path, reusing that resolution's rules), and the growth waiver it needs |
| B7 | D-9270 | the "Also on:" overflow sentence, which cannot give a number past the twelve the lookup lists |

The redirect note's list of other branches needed no number: it is one field on the existing note, not a second banner.

---

## Step B0: design

### Task B0.1: Pin today's two failures

**Files:**
- Create: `server/test/ccd-docs-absent-path-today.test.ts`
- Create: `pwa/test/docs-absent-path-today.test.tsx`

**Interfaces:** none produced.

- [x] **Step 1: The ccd fixture.**
  - A `project-a` repository whose `docs/superpowers/specs/x-design.md` is committed on `branch-a` only, pushed.
    - Default view `docs-tree`: no entry for the path.
    - `docs-tree --ref branch-a`: an entry for it.
    - `docs-show` at the default commit: `absent-path`.
  - Then merge `branch-a` into `main`, push, and delete `branch-a` on both sides.
    - `docs-tree --ref branch-a`: `unresolved-ref`, with `tried` absent on both sides and no `resolved`, `hint` or
      `suggest`.
    - The default view lists the path.
- [x] **Step 2: The reader's side.**
  - `docHref` of the path builds an address with no ref.
  - `docsDefaultBranchFallback` answers null for `unresolved-ref` on `branch-a` with no configured default, and for an
    ok tree.
  - `docsPathKind` answers `missing` for the path against a listing that lacks it.
  - The tree view's missing sentence is "Not in this listing at {short}.".
- [x] **Step 3: Run** both through `ccrc test`. Expected: PASS on `main`. These cases are the "before" of B5 and B7:
  they are left green and unchanged, except where B5 moves an import.
- [x] **Step 4: Commit** with this plan and the spec.

### Task B0.2: The design, and the coordinator's go

- [x] **Step 1:** The spec and this plan, committed.
- [x] **Step 2:** Mail the coordinator `plan-ready` and wait. The go came on 2026-12-02 with E9 accepted and seven
  conditions. E11 was ruled option (a) the same day.

## Step B1: the L0 vocabulary

**Files:** `shared/docs.ts`; a shape case in the new `server/test/docs-source-where.test.ts`.

**Interfaces produced:**
- `DocsWhereOk` (spec §2.1's table), with `v: 1; verb: 'docs-where'; ok: true; elapsedMs: number`.
- `DocsWhereCarrier`.
- `DOCS_WHERE_MAX_REFS = 4000`, `DOCS_WHERE_MAX_SIDES = 16`, `DOCS_WHERE_MAX_TOUCH = 8` and
  `DOCS_WHERE_MAX_LISTED = 12`, each with a `ccd:` comment, as `DOCS_LOG_MAX_ENTRIES` has.
- `carriers: DocsWhereCarrier[] | null` with `skipped: 'default-carries' | null`, null together, never an empty list
  standing for "not computed".
- `'docs-where'` in `DocsVerb` and its map.
- `DocsWhereResponse = { ok: true; where: DocsWhereOk; cacheAgeMs: number | null }`.

- [ ] **Step 1:** Write the failing shape case: an answer with an extra key, a name outside the bare grammar, or a
  `served` that is not one of the name's two refs is refused.
- [ ] **Step 2:** Add the types and constants. Run the case: PASS.
- [ ] **Step 3: Commit** `feat(docs): the where answer's vocabulary (W88 B1)`.

## Step B2: the ccd verb

**Files:** `ccd/ccd` (the bash wrapper `cmd_docs_where`, the dispatcher row, the `ccd caps` echo
`docs-where; docs-where-v1`, and the Docs helper's `docs-where` section with its `HELPER_DEADLINE_S` and `CALL_S` entries);
`ccd/contexts.tsv`; `server/test/ccdCapTokens.ts`; new `server/test/ccd-docs-where.test.ts`; the census tests that list
every Docs verb or deadline (`docs-parity`, `docs-budget`); a growth waiver for `ccd/ccd`. The agent's row moved to B3
with E11's ruling.

- [ ] **Step 1: Failing cases**, in fixture repositories built by `docsRepo`, `commitDocs` and `shapeBranch`:
  - **A1 first:** two projects under the fixture projects root. The ask names `project-a`, not the first project. Its
    spec is on `ws/a` only, pushed so local and origin are equal. The answer has `default.carries: false` and exactly
    one carrier, `ws/a`, with the served side `resolve_bare` picks;
  - one carrier;
  - two carriers ordered by last touch over tip;
  - each of the six branch shapes, with the side holding the path varied;
  - an unaddressable name;
  - `origin/HEAD` not counted;
  - `default` carrying (`carriers: null`, `skipped: 'default-carries'`, no ancestry or touch read made), not carrying,
    and null with no default branch;
  - a symlink at the path on a branch: not a carrier;
  - more differing two-sided names than the ancestry cap (the cap lowered in a unit run): at most that many checks, and
    `bounded`;
  - the must-refuse argv set: a seventh token, a flag in place of a value, a value beginning with `-`, an empty value, a
    newline in the path, `--ref` or `--commit`. Each is refused before any git call (a recorder planted on PATH sees
    none);
  - the path reaching git: only as batch input to `cat-file`, and under `--literal-pathspecs` after `--` for `log`,
    both read from the recorder;
  - each bound, with the helper's constant lowered in a unit run (`unitJson`, as `ccd-docs-tree.test.ts` does): refs,
    listed, and touch;
  - a git call that runs out during the probe (`git-timeout`) and during the touch step (ok, `touched: null`, `bounded`);
  - the argv refused with any other token count or order;
  - the path passed as a literal: a path holding `*` or `:(` matches only itself.
- [ ] **Step 2:** Build the verb. Steps 1 to 6 of spec §2.1, calling `for_each_ref`, `usable_commit`,
  `resolve_default`, `relation_of` and `valid_bare_ref` as they are.
- [ ] **Step 3:** Run the new file, `ccd-docs-tree.test.ts`, `ccd-docs-log.test.ts`, the agent's whitelist test, and
  `shellcheck` on `ccd/ccd` alone. Expected: PASS.
- [ ] **Step 4: Commit** `feat(ccd): docs-where, which branches carry one docs path (W88 B2)`, defining its deviation row.

## Step B3: the adapter and the gate

**Files:** `server/src/ccdargv.ts` (`CCD_ARGV.docsWhere`, `DOCS_WHERE_CAP`, the `docsWhere: capRow(DOCS_WHERE_CAP)` row);
`server/src/docs/ports.ts` (`DocsReader.where`); `server/src/docs/ccdsource.ts` (the `docs-where` arm of `readDocs` and
its belief); `server/src/remote/runner.ts` (the `docs-where` row of `CCD_VERB_TIMEOUT_MS`, 20 000 ms, which
`docs-budget` holds against the helper's 8 s deadline); `agent/src/whitelist.ts` (the prefix row
`['docs-where','--project']`, enrolled in `REQUIRED_VERB_FLAG`, E11 (a)); the agent's whitelist tests and a bypass case
for a bare verb; new `server/test/docs-source-where.test.ts`, with B1's shape case; the verb-gate test.

- [ ] **Step 1: Failing cases:**
  - caps without the token: `unsupported`, with no exec;
  - no caps: `caps-unknown`;
  - an answer whose echo differs: `schema`;
  - a name the bare grammar refuses: `schema`;
  - every docs failure word relayed verbatim.
- [ ] **Step 2:** Build. Run with `capsupported.test.ts` and `docs-source-w5b.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): the where read behind docs-where-v1 (W88 B3)`.

## Step B4: the route and the cache

**Files:** `server/src/docs/policy.ts` (the `where` query parse, `docsWhereFlightKey`, `WHERE_JOB`,
`DOCS_WHERE_CACHE_MS`, `DOCS_WHERE_CACHE_ENTRIES`); `server/src/docs/cache.ts` (the `where` micro-cache);
`server/src/docs/routes.ts`; new `server/test/docs-routes-where.test.ts`; the route censuses the first red run names.

- [ ] **Step 1: Failing cases:**
  - a query with `ref`, `at` or any unknown key: `bad-request`, before any read;
  - a path or section beginning with `-`, an empty one, and a path with a newline: refused before any read;
  - two concurrent asks: one ccd call;
  - a hit within 30 s: no call, with `cacheAgeMs`;
  - after a Refresh (a generation bump): a new call;
  - a failure: not cached;
  - entry 257: the oldest goes.
- [ ] **Step 2:** Build. Run with `docs-routes.test.ts` and `docs-headers.test.ts`. Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): GET /api/docs/:project/where, single-flight and cached (W88 B4)`.

## Step B5: the reader's decision

**Files:** new `pwa/src/docs/branchFallback.ts`; `pwa/src/docs/docsLinks.ts`; new
`pwa/test/docs-branch-fallback.test.ts`; `pwa/test/docs-absent-path-today.test.tsx` (imports only).

- [ ] **Step 1: Move first.** Move `docsDefaultBranchFallback` into `branchFallback.ts` unchanged, re-exported from
  `docsLinks.ts`. The move commit changes only imports; the B0 cases stay green.
- [ ] **Step 2: Failing cases** for every row of spec §2.3's table, including:
  - a version page, `view=committed` and a directory path: never `ask`;
  - a bare ref with `resolved` or `hint`: never `ask`;
  - an ok answer with `bounded` and no carrier: `line`, not `none`;
  - each failure word: `line`, naming which;
  - case 1's target is a ref view, so case 1 never asks there;
  - case 2 with the default lacking the path and a carrier: `open` that carrier, with the both-things sentence;
  - case 2 with nothing carrying: `none`;
  - case 1 when the answer is `skipped: 'default-carries'`: `none`;
  - an address the current note says a fallback reached: never `ask`, whatever its listing says;
  - an outside folder's location, and a tree that answers `not-a-git-repo`: never `ask`;
  - a carrier name `parseDocsRef` refuses: no link.
- [ ] **Step 3:** Build the decision. Run: PASS.
- [ ] **Step 4: Commit** `feat(docs): one pure decision for a page another branch has (W88 B5)`.

## Step B6: the loader and the visit

**Files:** `pwa/src/lib/api.ts` (only after wave 87 merges); `pwa/src/docs/useDocsVisit.ts` (a `where` slot, asked once
per page key, with Retry); `pwa/src/docs/docsText.ts` (the banner and line words).

- [ ] **Step 1: Failing cases**, in the new screen test file: one ask per page key; none in any other state; Retry asks
  again.
- [ ] **Step 2:** Build. Commit `feat(docs): the reader asks where a missing page lives (W88 B6)`, defining the note
  row if B7 needs the list field.

## Step B7: the act, the banner and the browser

**Files:** `pwa/src/screens/DocsScreen.tsx` (the policy's `open` joins `refRedirect`; the note carries the list; the line
under the not-found body and the failure view); new `pwa/test/docs-branch-fallback-screen.test.tsx`; new
`pwa/browser/docs-branch-fallback.browser.test.ts`; the note `w88-absent-path.md`.

- [ ] **Step 1: Failing cases:**
  - **A1 first:** an item-style link to `project-a`'s spec at the default view, its listing lacking the path and the
    where answer naming only `ws/a`, opens at `?ref=ws/a` with the banner and no "Also on";
  - case 1 opens the best branch with a replace, with the banner and the other branches' links;
  - case 2 opens the default view with the "gone" banner;
  - a fallback's landing page whose listing lacks the path: no second ask, no second redirect;
  - the fragment and the explicit place follow the redirect;
  - an unsupported box shows not found plus the older-box line.

  In the real browser: Back after a case 1 redirect leaves the page in one step; a copied link carries `?ref=`.
- [ ] **Step 2:** Build. Run the screen file, the browser file
  (`ccrc test -- npx vitest run --config vitest.browser.config.ts browser/docs-branch-fallback.browser.test.ts`), and
  the docs tests that read sources as text (`docs-scans.test.ts`, `docs-host-boundary.test.ts`). Expected: PASS.
- [ ] **Step 3: Commit** `feat(docs): open a page from the branch that has it, and say so (W88 B7)`.

## Mutation rows

Each row is measured red, then restored from a saved copy. The failing count is recorded in the note.

| Row | File | Mutation | Expected red |
|---|---|---|---|
| W88-M1 | `ccd/ccd` (the helper's served-side rule) | a name listed when only its unserved side carries the path | `ccd-docs-where` |
| W88-M2 | `ccd/ccd` | an unaddressable name not dropped | `ccd-docs-where` |
| W88-M3 | `ccd/ccd` | the path passed as a pathspec, not a literal | `ccd-docs-where` |
| W88-M4 | `ccdsource.ts` | the `ccdCan` gate skipped for `docs-where` | `docs-source-where` |
| W88-M5 | `policy.ts` (`whereShapeOk`, the answer's one shape check, which the adapter and B4's route both use) | a carrier's name not held to the bare grammar | `docs-source-where` (1). A real row since review fix round 2: the `origin/<rest>` arm admits a name the qualified grammar does not imply. With a rest of 194 to 200 characters, `served` passes the qualified grammar and the equality, and only the name check refuses the 201-to-207-character name. The case uses a rest of 195 characters; measured red, 1 of 150 across the four where files |
| W88-M6 | `policy.ts#docsWhereFlightKey` | the generation left out of the key | `docs-routes-where` |
| W88-M7 | `branchFallback.ts` | a bounded answer with no carrier read as absent | `docs-branch-fallback` |
| W88-M8 | `branchFallback.ts` | a failure folded into `none` | `docs-branch-fallback` |
| W88-M9 | `branchFallback.ts` | case 1 asked at a ref view | `docs-branch-fallback` |
| W88-M10 | `DocsScreen.tsx` | the redirect pushed, not replaced | `docs-branch-fallback-screen` |
| W88-M11 | `ccd/ccd` | a symlink counted as carrying | `ccd-docs-where` |
| W88-M12 | `ccd/ccd` | carriers computed when the default carries, or `skipped` answered as an empty list | `ccd-docs-where` |
| W88-M13 | `ccd/ccd` | the ancestry cap removed | `ccd-docs-where` |
| W88-M14 | `branchFallback.ts` | an ask on an address a fallback reached | `docs-branch-fallback` |
| W88-M15 | `policy.ts` (`whereCarrierOk`) | the `origin/<rest>` arm refused, as before review fix round 1 | `docs-source-where` (1) and `ccd-docs-where-shape` (1), which runs ccd's own answer for every arm of a name's resolution through the server's shape check |
| W88-M16 | `ccd/ccd` (`verb_where`) | an unmeasured ancestry check not marking the answer `bounded` | `ccd-docs-where` (3: a timed-out check, and a shallow clone where only origin's copy carries and where only the local copy carries) |
| W88-M17 | `ccd/ccd` (`verb_where`) | outside a shallow repository, an unmeasured name listed by its local side when origin's side lacks the path (the rule before review fix round 2) | `ccd-docs-where` (1: local carries, origin is a child that removes it, the comparison runs out); measured red in this round |
| W88-M18 | `ccd/ccd` (`verb_where`) | the both-sides rule applied in a shallow repository too | `ccd-docs-where` (1: a shallow clone where only the local copy carries); measured red in this round |
| W88-M19 | `policy.ts` (`whereShapeOk`) | an answer with `counts.unmeasured` above zero and `bounded` false believed | `docs-source-where` (1); measured red in this round |
| W88-M20 | `policy.ts` (`whereCarrierOk`) | the `origin/<rest>` arm taken with no prefix test | `docs-source-where` (1: `abcdefg` before the rest); measured red in this round |
| W88-M21 | `policy.ts` (`whereCarrierOk`) | the `origin/<rest>` arm taken on `origin` without its slash | `docs-source-where` (1: `originx` before the rest); measured red in this round |
| W88-M22 | `branchFallback.ts` | the dash guard removed (a path beginning with a dash looked up) | `docs-branch-fallback`; measured red by the second review in the case written for it |
| W88-M23 | `branchFallback.ts`, `failures.ts` | the missing where route folded into another word | `docs-where-word`; measured red by the second review |
| W88-M24 | `branchFallback.ts` (`boundedReason`) | refs and shallow swapped in the reason order | `docs-branch-fallback` (the precedence case); measured red by the second review |
| W88-M25 | `branchFallback.ts` (`boundedReason`) | shallow and unmeasured swapped in the reason order | `docs-branch-fallback` (the precedence case); measured red by the second review |
| W88-M26 | `DocsScreen.tsx` | Retry offered on a bounded reason other than an unmeasured comparison | `docs-branch-fallback-screen`; measured red by the second review |
| W88-M27 | `policy.ts` (`docsWhereCacheable`) | an answer with an unmeasured comparison kept in the micro-cache | `docs-routes-where`; measured red by the second review |
| W88-M28 | `policy.ts` (`whereShapeOk`) | `counts.unmeasured` not held to a whole count (the whole-count check replaced by true) | `docs-source-where` (1: the bad counts asked again with `bounded` true, where the rule that an unmeasured count is bounded cannot refuse them); measured red by the second review, then green at review round 3's tip, because round 2 F5's rule refused the bad counts on its own; measured red again in wave 90, 1 of 55 |
| W88-M29 | `policy.ts` (`whereShapeOk`) | `shallow` not held to a boolean | `docs-source-where`; measured red by the second review |
| W88-M30 | `DocsScreen.tsx` | the missing where route shown with the standing "predates" sentence (the line before review fix round 2) | `docs-branch-fallback-screen` (1); measured red in this round |
| W90-M31 | `ccd/ccd` (`verb_where`) | past a cut, a name's sides taken from the checked refs only, with no extra read (the rule before wave 90) | `ccd-docs-where` (4 of 72: an old local side that lacks the path, a local `origin/foo` past the cut, the one-batch count, the extra read running out); measured red in wave 90 |
| W90-M32 | `ccd/ccd` (`verb_where`) | the extra read made when nothing was cut, re-reading every side | `ccd-docs-where` (3 of 72: the one-batch count, the run-out case's control, and the stdin case). The literal mutant (the cut guard replaced by true, the read list unchanged) is equivalent: with nothing cut the list is empty and the batch makes no git call; measured in wave 90 |
| W90-M33 | `ccd/ccd` (`verb_where`) | the extra read's failure caught and read as "does not carry" (a partial list) | `ccd-docs-where` (1 of 72: the extra read running out answers `git-timeout`); measured red in wave 90 |
| W90-M34 | `branchFallback.ts` | the landed line removed (a fallback's landing answers none, as before wave 90) | `docs-branch-fallback` (3 of 64); measured red in wave 90 |
| W90-M35 | `branchFallback.ts` (`landedLine`) | a branch landing not held to the address its note names | `docs-branch-fallback` (1 of 64: a landing note for another address); measured red in wave 90 |
| W90-M36 | `DocsScreen.tsx` | the landed line's Retry wired to the lookup's Retry, not to a re-read of the same address | `docs-branch-fallback-screen` (1 of 37); measured red in wave 90 |
| W90-M37 | `DocsScreen.tsx` | the note keeps no fallback kind, so the landing page cannot say it lacks the page | `docs-branch-fallback-screen` (4 of 37); measured red in wave 90 |
| W90-M38 | `ccd/ccd` (`verb_where`) | the extra read's second arm deleted: it reads a candidate's other sides but not the ref an `origin/<rest>` name with no local branch serves | `ccd-docs-where` (1 of 73: a name `origin/foo` whose newer remote ref lacks the path while origin's `foo`, older and past a cut of 3, carries it; with the arm gone the helper fails); measured red in wave 90's review fix round 2 |
| W90-M39 | `branchFallback.ts` (`landedLine`) | the configured-default arm's default-view check replaced by true | `docs-branch-fallback` (1 of 65: that note's kind on a ref view reads as today); measured red in wave 90's review fix round 2 |

The counts in W90-M31 to W90-M35 were measured before fix round 2 added one case to each of the two files they name,
`ccd-docs-where` (72, now 73) and `docs-branch-fallback` (64, now 65). The counts of W90-M36 and W90-M37 are of
`docs-branch-fallback-screen`, which fix round 2 did not add to (37 of 37, re-counted in review 4762), so they stand. Review 4762
re-measured W90-M31 at 6 of 73 (its four named cases, an ancestor case and M38's new case) and W90-M34 at 3 of 65, matching its
own figure (amended 2026-12-08, review 4762 F5).

## Later

The spec's Later list.

## Deviations found

The design step defined none. The build defines each issued number it uses, in the commit that needs it.

- **D-9269** — `ccd/ccd` grows past the per-PR limit: +195 net code lines against the merge-base (24394 to 24589, on
  wave 220's merge as the base). The growth is B2's `docs-where`: the bash wrapper, its caps words and dispatcher line, and in the Docs
  helper its argv reader, its two git allowlist rows, and the ref listing, carry batch, served-side walk and last-touch
  reads. It stays in `ccd/ccd` because the Docs helper is the one owner of a project's refs, the bare grammar and the
  served side (`resolve_default`, `resolve_bare`, `relation_of`), and the verb reuses them there rather than writing a
  second resolver. It is legitimately different from `docs-tree`: that verb lists one ref's tree, while this one asks
  one path of every ref in one batch, which no existing verb can answer without one call per branch. Waiver
  `server/test/growth-waivers/D-9269-ccd-ccd.json`. Restated after review fix round 1 at +203: the round's F2 added
  eight code lines to `verb_where` (an unmeasured ancestry check counted in `counts.unmeasured`, the answer marked
  `bounded`, and `shallow` reported), so an empty list after an unmeasured check is never read as absent. The verb was
  read for a second copy of the same logic to remove instead, and none was found; no guard was trimmed for room.
  Restated again after review fix round 2 at +207: its F1 added two code lines, so that outside a shallow repository a
  name whose comparison was not measured is listed only when both its sides carry the path, and two lines of the comment
  that states that rule, which the guard counts because the Docs helper sits in a heredoc.
- **D-9270** — The spec's "Also on:" overflow said "and {n} more" past 12 carriers. The lookup stops at
  `DOCS_WHERE_MAX_LISTED` and never counts the carriers it did not list, so no number can be told. When the answer lists
  exactly 12, the banner says "Docs lists at most 12 branches." instead, and never when fewer are listed. Spec §5
  amended.
