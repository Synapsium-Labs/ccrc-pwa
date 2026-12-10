# closeout-server-side-carries: the Docs reader's server-side carries (closeout E, programme wave 119)

The task note for wave 119 of the native Docs reader programme, for the coordinator to fold into the ledger. It closes four
carried follow-ups that live on the server: a missing `/assets` path, the ledger scan's link targets, three page memory
follow-ups, and the reach census's blind spot, which lands in its own pull request (point 4). Base: the branch's merge
base with `main`, `7c5b94d84e`. Each fixed point is its own commit, except
points 3b and 3c, which share one commit because they touch the same two files.

## The findings, measured on `main` first

| Point | The finding | Still true on `main`? | Outcome |
|---|---|---|---|
| 1 | A missing `/assets/*` path is answered with the console's page (`index.html`, 200), not a 404 | Yes: the not-found handler sent the shell for every `GET` outside `/api` and `/ws` | Fixed |
| 2 | The ledger scan reads a link target of any length before the path gate refuses it | Yes: a 2 MiB target was read in full and reached `resolveDocRef` | Fixed |
| 3a | The probe door keeps its own copy of the two-notice check | Yes: `probeDoor.ts` spelled `includes(SECRET_MASK) \|\| includes(SECRET_MASK_TOO_LARGE)` | Fixed |
| 3b | Page memory's folder doors list folders outside the Docs read lane | Yes: the composition root called the primary node's reader directly | Fixed |
| 3c | Page rows are not bounded | Yes: no count of rows was checked anywhere | Measured, ruled, fixed |
| 4 | The reach census cannot see a docs read joined from the repository root | Yes: `path.join(REPO, 'docs', …)` has no `..` segment, so the census skipped it | Fixed, in its own pull request (below) |

## Point 1: a missing `/assets` path answers 404

- **The fix.** It lives in the static files module, `server/src/pwaStatic.ts`, so `server.ts` only names it.
  - `pwaNotFoundAnswer(method, url)` is the decision: `shell` or `not-found`. A `GET` for `/assets` or anything under
    `/assets/` is `not-found`, and so is anything under `/api` or `/ws`, and any other method. Every other `GET` gets the
    shell, as before.
  - `pwaNotFound` sends it. `server.ts` now registers `app.setNotFoundHandler(pwaNotFound)`, which is net five lines
    fewer.
- **Red first.** `server/test/pwa-static-cache.test.ts` gained these cases:
  - five missing asset paths: a script, a stylesheet, the script with a query string, the folder with a trailing slash
    and the folder itself;
  - a present asset, the console's own routes, and paths that only look like `/assets`;
  - `/api` and a `POST`;
  - sixteen rows of `pwaNotFoundAnswer`;
  - a source pin that `server.ts` registers one not-found handler and that it is `pwaNotFound`.

  With the `/assets` arm of the decision removed, 10 of those 58 cases fail: the five paths through the server and five
  rows of the decider. After the review, two more cases go through the server: `HEAD` for a missing asset is a 404, and
  `/assets.json` keeps the shell. Now all 60 pass.
- **The precache hole, and how it was checked.** The service worker precaches the build's assets (`globPatterns` in
  `pwa/vite.config.ts`). I read workbox-precaching 7.4.1, the version in the lock file:
  - Its install refuses any response with a status of 400 or more (`PrecacheStrategy`, the
    `response.status >= 400` check). It then throws `bad-precaching-response`, so a failed install leaves the worker
    that was already running in place.
  - Before this change, an asset missing at install time (a deploy caught halfway, or a build whose files went away)
    was answered 200 with the console's page. That response passed the check and was cached under the asset's URL.
    From then on the console served HTML where its script should be, until the next build replaced the entry.
  - Now the install fails on the 404 and is tried again on a later visit.

  The runtime rule for the listed libraries already kept only a 200 JavaScript response, so it had no such hole. This
  was checked by reading the library's source and by the server cases above, not by a browser run.
- **A console one build behind.** An installed console holds its own build's page and assets in its precache, and its
  worker answers both from there. The server is asked only for:
  - a page navigation, which still gets the shell (pinned by the console-route cases);
  - assets the precache leaves out: the Mermaid frame, the listed-library chunks, the PDF assets and the review page.

  So it starts as before. On the next visit the new worker installs from the new build, whose assets all exist, and
  takes over (`registerType: 'autoUpdate'`). What was measured: the server's answers in the cases above. That the old
  worker serves its own assets is the precache's documented behaviour and the reason it exists; it was not re-measured
  in a browser here.
- **Every caller of a missing asset path, and what each gets now:**
  - **The console page's script and link tags, and its dynamic imports, when they reach the server** (only when the
    precache does not hold them): a 404. Before, a 200 HTML page, which the browser refused as a script, with a MIME
    error. A failed import fails either way; the console has no reload-on-chunk-failure handler.
  - **The service worker's precache install:** a 404, which fails the install (above). Before, an HTML page cached
    under the asset's URL.
  - **The runtime rule for listed libraries:** a 404, not cached. Before, an HTML page, which the rule already refused
    to cache.
  - **The reader, Mermaid and PDF frames' chunks, and the scripts of the Markdown worker, the highlight worker and the
    mockup memory-port worker:** a 404, so the frame or worker fails to load, as it did on the HTML before, but with an
    honest status. (The PDF worker is not a caller: it is built from a blob address.)
  - **Fonts and stylesheets:** a 404 in place of an HTML body.
  - **The browser test harness** (`pwa/browser/app.ts`, its `serveDist`): it still answers `index.html` for any
    missing path. It is test infrastructure and was left as it is.

  The comment above the listed-library rule in `pwa/vite.config.ts` still says the server answers a missing address
  with the app shell, which is no longer true under `/assets/`. The review's F2 asked for it to be reworded. The
  rewording is not in this pull request: that file is a rules file to the review judge, and a pull request that changes a
  rules file may change nothing else. Ticket x5-fu-pages-vite-listed-library-comment carries it, as a rules-only pull
  request later. In `pwaStatic.ts`, the review-page filter's comment now says a refused spelling under `/assets/` gets the
  404 and any other the shell, never the page; and the file's reason line in the `fastify-l4` rings data names its
  not-found handler. Both are words only.

  An HTML page sent for an asset was never cached long by the browser: the shell carries `no-cache`
  (`PWA_SHELL_CACHE`), and only a real asset gets the year-long `immutable` header.

## Point 2: a link target is capped early in the ledger scan

- **The fix.**
  - `LedgerScanOptions` gains a required `targetMax`, and the programme set passes the path gate's own figure,
    `DOCS_PATH_MAX_BYTES` (1 024). No new figure.
  - In the link pass, a target longer than `targetMax` as written is skipped by its length alone. The passes before it
    still count its characters, but it is never sliced, cleaned or resolved (it never reaches `resolveDocRef`), and it
    uses up no part of the reference cap (`maxRefs`, 5 000). So a ledger full of overlong links can no longer push a
    real link past the cap.
- **Red first.** 7 cases failed with the scanner ignoring the option, all 7 new:
  - 6 in `server/test/docs-ledger-scan.test.ts`: exactly the cap versus one over, with a small cap and at 1 024 and
    1 025; neighbours still counted; overlong links not using up `maxRefs`; 5 001 overlong lines then one real link;
    a span untouched; fewer steps for a line of overlong links;
  - 1 in `server/test/docs-programme-set.test.ts`: the pin of `targetMax` on the scan options.

  After the fix, those two files and the programme route and docs ring files passed, 593 cases. `docs-ring` timed out
  once under load and passed 89 of 89 alone.
- **A known edge, kept.** The cap measures the target as written. A target over 1 024 characters is no longer counted,
  even when the path the gate reads is shorter. That can happen with a long fragment, percent escapes, or a long
  `../` prefix around a near-limit path. Such a link is not a reference the console could have opened in a sane ledger,
  and the cap's whole point is to stop reading early. D-9505 and the scanner's comments say this cost in those words;
  the programme documents design holds no such rule and is not changed.

## Point 3: page memory follow-ups

### 3a. One owner of the two-notice check

- **The fix.** `server/src/continuity/probeDoor.ts` now calls the owner, `hasSecretMaskNotice` (`shared/docsTracker.ts`),
  and keeps its local name as `const hasPlaceholder = hasSecretMaskNotice`. It still imports the two notices because its
  `PLACEHOLDERS` expression uses them.
- **The guard.** A new block in `server/test/single-definition/page-memory.test.ts`, "the two-notice check has one
  owner", checks every file of the four source roots. The only file whose code, comments aside, spells
  `.includes(SECRET_MASK_TOO_LARGE)` is the owner. A control case on planted text shows that a copy is named and that a
  comment or an import is not. **Red first:** 1 case failed, naming `probeDoor.ts`.
- **The mutation sets file.** Moving the check left mutant A11 of the probe door's `gradeAnswers` set
  (`server/test/sim/probeDoorSets.ts`) with text that no longer occurs in the module, which the mutation floors suite
  refuses. A11 now replaces the one line `const hasPlaceholder = hasSecretMaskNotice;` with a check that reads the
  ordinary notice only, so it still means "the too-large placeholder not read"; no mutant was dropped and no floor
  changed. The set passes with every mutant killed. That file is held by another session,
  which was not asked before the line was committed; asked after the review, it agreed to the exact diff before the next
  push.
- **Not a copy.** The console's session store checks one notice only. That is a different check, and it stays.

### 3b. The folder list on the read lane

- **The fix.**
  - In `server/src/docs/routes.ts`, a private `listFolders` holds the one listing: its flight, keyed on the registry's
    generation, and the read lane. The Docs folder list doors use it, and so does a new export, `readPrimaryFolderList`,
    modelled on `readPrimaryIndex`.
  - `readPrimaryFolderList` answers `null` when the primary node has no folder reader or no lanes, or when the lane did
    not run the listing (`busy` or `abandoned`): not measured, never an empty list. A listing that ran and failed
    answers the reader's own failure.
  - Page memory's `folderList` dep now returns `DocsFolderListRead | null`, and its folder doors read `null` as they
    already read an unreadable list: `folder-unmeasured`.
  - The composition root binds it in `server.ts`. That file is held by another session, which agreed to the exact diff
    first.
- **Red first.** 5 cases failed with a stand-in helper that read the list directly:
  - 4 in `server/test/docs-read-index.test.ts`: no lanes, a busy lane, an abandoned lane, and the flight;
  - 1 in `server/test/page-memory-routes.test.ts`: a page memory folder read asked while a `GET /api/docs-folders` is
    in flight costs one `docs-folder` call, not two.

### 3c. The box-wide page row cap

- **Measured first.**
  - A row costs about 311 bytes of `coord.db` with no values. That comes from 2 000 rows each made by a one-value batch
    and then cleared.
  - A Clear keeps its row: it raises the epoch, which is what refuses a stale tab.
  - A batch of removals only, on a page with no row, makes no row.
  - Nothing checks a project or path against a listing, and nothing limits a write rate on the server.

  So a page that saves under ever-new paths could grow the table without end while its bytes stay small. I proposed a
  bound to the coordinator; the coordinator ruled option A, and then ruled the word (below).
- **The fix.**
  - `PAGE_MEMORY_MAX_PAGES = 4_096` in `shared/pageMemory.ts`, beside the other limits.
  - `pageCount(db)` in the store: its own count of the rows.
  - In the policy, `verdictOfBatch`'s room gains a required `pages`. A new step 3b refuses the whole batch with
    `not-accepted` when the page has no row, the box already holds 4 096 rows, and the batch sets at least one value.
    It takes the existing whole-batch path (`refuseAll`), so nothing lands and no row is made.
  - A row that exists is never refused by the cap. Removals alone are answered as before.
  - The word is `not-accepted`, by the coordinator's ruling of 2026-12-08: the answer that is the same on every retry.
    `box-full` keeps its one meaning, bytes, and its sentence is unchanged.
- **Red first.** 7 cases failed with no check: 5 in `server/test/page-memory-batch.test.ts` and 2 in
  `server/test/page-memory-store.test.ts`. The store's two later became one case, which builds 4 095 real rows through
  the store, adds the 4 096th, refuses the 4 097th with the count unchanged, and lands a batch on an existing row. With
  the check switched off, 6 cases fail.

  These pass both with and without the check, as they should: a set on an existing row at the cap, removals only at the
  cap, and a box out of bytes still answering `box-full`.
- **A small edge, kept.** At the cap, a new page's batch whose value looks like a secret is answered `not-accepted`, not
  `looks-secret`. A key that looks like a secret still gets its own keyless row. Both answers keep nothing; only the
  sentence differs, and only on a box that holds 4 096 pages.
- **The cap's two wiring links, pinned after the review.** The write door hands the policy `pages: deps.pageCount()`, and
  the composition binds `pageCount` to the store's own count. Two cases in `server/test/page-memory-routes.test.ts` hold
  them:
  - through the door's deps, with the count at the cap: a set on a page with no row is answered `not-accepted`, the
    verdict the door hands the store lands nothing and no row is made, and a set on a page that has a row lands;
  - through the real composition, with 4 096 rows made in the store: the same two answers.

  Replacing `pages: deps.pageCount()` with `pages: 0` turns both cases red; binding `pageCount: () => 0` in the composition
  turns the second red. The door hands every verdict to the store, a refused one included, and the store writes nothing
  for it, so the first case checks what was handed over rather than that nothing was.
- **The authors' page** (`docs/conventions/interactive-pages.md`) is in another worker's area. That worker agreed to the
  exact diff first, and I applied it as sent:
  - the whole-console limit reads "64 MB, and at most 4 096 pages";
  - `not-accepted`'s meaning gains the count cause and the fact that a Clear frees bytes, not a page's place.

  The sentence column did not change. The console's words module did not change.

## Point 4: the reach census sees a docs read joined from the repository root

- **Where it landed.** The census change lands in its own pull request, #4578. It was built here as commit `bfac50c733`
  and taken out of this pull request by the coordinator's ruling, because the review judge takes the census test as a
  rules file, which a pull request must change alone. This pull request restores the census test to `main`'s bytes in a
  commit of its own. The rule, its cases and their measurements are that pull request's, and the ticket stays open until
  it merges.
- **The lab case's comment** stays here. It says the census sees the lab read and admits it only inside a test case or a
  hook of the measured block; the read is in a `beforeAll` hook. It is true once #4578 is on `main`, which the coordinator
  lands first.

## Tests run

All runs used the test slice with two workers or one, one file or a small set at a time, in the foreground. Counts:

- **First round:** the static files 58 of 58; the static files, ledger scan, programme set and reach census files
  together 391 of 391; the three continuity probe files, the five page memory files, the folder routes file and the read
  index file 357 of 357; the `fastify-l4` rings file 5 of 5; the server typecheck clean; the whole-tree guards (anchors,
  citations, growth check and caps, ownership, deviation refs, the box-token census, OSS metadata, the `ccd` context map
  and `dtbd`) 306 with 3 skipped.
- **After the review, each file alone:** `pwa-static-cache` 60 of 60; `page-memory-routes` 30 of 30;
  `page-memory-batch` 103 of 103; `page-memory-store` 35 of 35; `docs-ledger-scan` 182 of 182; `docs-programme-set`
  130 of 130; `single-definition/page-memory` 7 of 7; the `fastify-l4` rings file 5 of 5; the mutation floors' probe door
  sets every mutant killed.

## For the ledger

- **D-9504** (interactive pages plan): the box-wide page row cap, `PAGE_MEMORY_MAX_PAGES` = 4 096, refused
  `not-accepted`. A Clear keeps its row, so nothing frees a place yet. The freeing design is ticket
  `x5-later-pages-free-cleared-rows`.
- **D-9505** (programme documents plan): a link target longer than the path gate's figure, as written, is dropped by the
  ledger scan before it is sliced, cleaned or resolved, and counts toward no cap, even when it would resolve to a path the
  gate admits: a deliberate cost.
- **The interactive pages plan** is held by another session. It agreed to the exact entry text of D-9504 before the
  commit that adds it, and the merge of `main` keeps that text byte for byte after the entry `main` added.
- **The design's dated clause** on the interactive pages design's "The whole box" limit row: the cap, its word and the
  catch. It is written after the coordinator's mail that the pull request holding that file has merged.
- **A slip in my own routing:** the first launch of point 4's implementer named no model. I stopped it before it made
  any edit and launched it again on Sonnet.
- **The 404 needs no deviation entry.** It makes the server keep a promise it already made: an asset is a file or
  nothing.

## What a person sees

- A console that was updated while it was open no longer risks being stuck on a blank page. When the new version's
  files are missing during an update, the update now waits and tries again instead of saving the wrong thing.
- A broken link to a missing file of the console now fails plainly instead of quietly loading the console's front page.
- Nothing changes for someone using an installed console that is one version behind. It opens as before and moves to the
  new version on a later visit.
- A programme's page lists its documents a little faster when its ledger holds very long links. Links too long to be a
  real document's path are no longer read.
- Pages that remember their state now have a limit on how many pages the console keeps: 4 096. Past it, a page the
  console has never saved before shows "The console could not accept this page's last changes. They were not kept."
  Pages it already keeps go on saving as before.
- Clearing a page's memory frees its space but not its place among the 4 096, so nothing in the console frees a place
  today. A later design will let a cleared page give its place back (ticket `x5-later-pages-free-cleared-rows`).
- Nothing else changes on screen.
