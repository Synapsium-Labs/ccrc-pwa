# Pages that remember, wave M1: the store and its eight doors, task note for the ledger

Run 5065, wave 103 of the native Docs reader programme, the plan's wave M1
(`docs/superpowers/plans/2026-12-05-docs-interactive-pages.md`, tasks M1.1 to M1.6), design
`docs/superpowers/specs/2026-12-04-docs-interactive-pages-design.md` §4 to §6. It lands dark: no console call reaches these
doors until M2a, so nothing is visible yet.

## What landed

- **The migration's slot: 162.** The plan measured 160 on 2026-12-05 "unless another lands first". Two did: 160 (the
  operator item's effect column) and, during this wave, 161 (the start lane's failed item column). One merge of `main`,
  licensed by a conflicting merge probe, moved page memory from 161 to 162. The slot creates two tables,
  `docs_page_memory_pages` and `docs_page_memory`, and an index on `scope`, as design §6.1 has them. Its handle column is
  `handle TEXT NOT NULL UNIQUE`, and the declared primary key is `(scope, view, section, path)`.
- **The door count: eight.** `GET`, `PUT` `/api/docs-page-memory`, the same two for `/folder`, the two `revision`
  reads, `GET …/list` and `POST …/clear`. They are registered from `server/src/coord/pageMemoryRoutes.ts` inside the docs
  plugin's scope (after the docs registrars), take no `EXEMPT` row and consult no box token.
- **Files.** `shared/pageMemory.ts` (L0: every limit once, the wire, the key and value rules); `shared/refusal.ts`
  (`PAGE_MEMORY_REFUSALS`: `bad-batch` 400, `folder-unmeasured` 503, `no-memory-here` 409);
  `server/src/coord/pageMemoryPolicy.ts` (L1); `pageMemoryStore.ts` (L3, the one writer of both tables, synchronous);
  `pageMemoryRoutes.ts` (L4); `server/src/server.ts` (the registrar, the masker probe and the five GET paths in
  `MASKED_GET_ROUTES`); and `server/src/coord/schema.ts`. The root instructions file is not touched: M1.5's sentence
  waits for a rules-only change of its own (D-9380, below).
- **Growth.** Net code lines: `schema.ts` 18, `server.ts` 16, `pwa/src/lib/api.ts` 0. All three are under the ceiling of 40.
- **Measured, each file alone through the fleet's test wrapper:** the vocabulary cases 20, the batch verdict 78, the
  store 28, the doors 20, the single-definition pin 5, the coordination database 160, the core vocabulary 62, the refusal
  statuses 29, the box-token census 121 (122 before D-9380 took one case out), the gate 498, the mail words 63, the secret mask 100 and 1 skipped, the ring
  totality 11, the L4 ring data 5, the refusal table 24, the growth ceiling 63 and 3 skipped. Every rewinding suite is
  green. Both type checks are clean, apart from the agent package's errors, which `main` has too.
- **Mutants**, each measured with the coordinator's mutation runner, all killed:
  - M1-M7, M8, M9, M10, M12, M13, M14, M15, M16, M17, M21, M23a, M23b and M27 (the implementer's set).
  - M1-M28 (policy: the refusing answer keeps a secret-looking key's text). It is red in M1.3's case and in M1.4's
    refusing-answer case. M1-M28c (the same in `wholeBatchAnswer`) is red in the folder twins' unmeasured-list case.
  - M1-M29 (store: the stored answer rebuilt with the batch's keys). It is red in eight store cases.
  - M1-M30 and M1-M30b (the folder read and the folder revision answer a label not held as a page with no row, 200). They
    are red in the folder twins' cases.
  - M1-M31 (the list never sends `foldersUnchecked`). It is red in the list's unmeasured cases.

## Where the build departs from the plan

- **D-9380: M1.5's root instructions sentence and its census case are not in this wave.** The plan put the sentence in
  this pull request beside the code. The review judge refuses a pull request that changes a rules file together with
  anything else (`rules-mixed`), so the coordinator ruled that the sentence leaves it. The sentence lands alone, in a
  rules-only change after this wave merges. The census case that pins it (the root instructions' box-token bullet names
  every page memory door, in both directions) rides a later server wave. The rest of M1.5's census stays here: the
  hand-kept `PAGE_MEMORY_DOORS`, the case comparing it with the routes file in both directions, the no-box-token case,
  its planted control, and the docs-route admission with its two planted controls. The comment doors went the same way
  (the sentence first, the census case in a later wave). The sentence's exact words, for the rules-only change to copy
  from a merged file:

  ```text
    Pages that remember (Docs interactive pages, M1, spec 2026-12-04 §6.2) have eight doors, `GET /api/docs-page-memory`,
    `GET /api/docs-page-memory/folder`, `PUT /api/docs-page-memory`, `PUT /api/docs-page-memory/folder`,
    `GET /api/docs-page-memory/revision`, `GET /api/docs-page-memory/folder/revision`, `GET /api/docs-page-memory/list` and
    `POST /api/docs-page-memory/clear`. They are session-gated by the dark-allowed form the rank door uses and consult no
    box token: while sign-in is dark the five project doors answer, and a save records `flag-off`, and the three folder twins refuse
    `auth-off`. They register inside the docs plugin's scope, so the docs request and response policies apply to all eight,
    dark included: a navigation, a request from another site and a request without the docs marker are refused
    `foreign-request`. They register from `server/src/coord/pageMemoryRoutes.ts`, whose names the census keeps in a
    hand-kept `PAGE_MEMORY_DOORS`, checked against that file in both directions; the docs-route case admits that file for
    that path prefix only; and they join neither `SESSION_ONLY` nor the lane totals. A page's values never reach a log
    line, a feed row, a notice or a push.
  ```

  It goes in the box-token bullet, directly after the comment doors' paragraph (which ends "a feed row, a notice or a
  push.") and before "Don't assume — read the guards.", with the two-space indent shown. D-9380 is defined in the
  plan's "Deviations found", as the plan asks of each build wave.

  Before the push, nothing else in the tree was measured to read the sentence. The root instructions file is
  byte-identical to `main`. Of the test files that read that file, those that also scan route registrations or the
  docs surface were run alone, and all are green: the box-token census (121), the coordination pause route (27), the
  docs command names (11) and the topology-clean scan (65). So was the deviation reference pin (35), which reads the
  new definition.
- **Correction 1 (brief).** The store case asserts that no stored batch, in `recentBatches`, holds a secret-probe-refused
  key's text.
- **Correction 2 (brief).** M1-M28 is the policy mutant, red in M1.3's case and in M1.4's refusing-answer case. M1-M29 is
  the store mutant that rebuilds the stored answer with the batch's keys.
- **Correction 3 (brief).** The keyless row is stored whichever step refused the batch: the epoch (step 1), the place
  (step 3), a stale seen revision (step 4), a removal, and room (step 6). This needed no new mechanism: `verdictOfBatch`
  asks the probe of every key first and every refusal path answers with the one `KEYLESS` row.
- **Ruling (a), §6.2.** The `no-memory-here` text exists once in shared (`PAGE_MEMORY_NOT_HELD`, `shared/refusal.ts`).
  `PAGE_MEMORY_WHY` and `PAGE_MEMORY_REFUSALS` both read it, and a vocabulary case counts the literal once across the two
  files.
- **Ruling (b), §5.1.** A folder twin's read and revision keep three answers apart: a label the list does not hold is
  409 `no-memory-here`; a list or a label's row that cannot be read is 503 `folder-unmeasured`; a held label with no
  page row is 200 (the `held: false` arm). The folder write keeps the plan's per-key `no-memory-here` for a label not held.
- **Ruling (c), §6.2.** `foldersUnchecked` is `true` only while armed with the folder list unreadable. It is absent,
  never `false`, both when the list was read and when no row needed it, and it is never sent while dark. Absence means
  "checked, or not needed".
- **Ruling (d), §6.2.** The dark list answer is unchanged: project rows and `folderPages`. `folderPages` is always
  present while dark, 0 included.
- **The gate's route count (ruling of 2026-12-05).** The plan said `server/src/auth/gate.ts` is not edited. The route
  count in its opening comment is pinned by the gate test, so it moved from 395 to 403, and nothing else in that file
  changed. After the merge of `main` the count measured the same: `main` added no route.
- **`PageRow` has no `servedAt`.** Design §6.1 has no such column; a branch write's `servedAt` becomes the `anchor`.
  The row carries what the verdict and the list need: `recentBatches` (each a batch id and its stored answer), `bytes`,
  `keys` and `savedAt`. `PageRow` is declared in the policy (L1) and re-exported by the store, because L1 imports no
  adapter.
- **The verdict takes the page's `view`.** It is `verdictOfBatch(view, page, stored, batch, room, looksSecret)`, and
  `placeVerdict(view, page, place)` takes it too, because whether a place fits depends on the view (default, a branch,
  the folder view).
- **`BatchVerdict`.** Its `apply` arm carries the whole `answer`, `landed`, `anchor`, `defaultRef` and the row's new
  `recentBatches`. The policy owns "keep eight", and the store writes what it is given and never rebuilds an answer. The
  retried kind is `retried`, not `answered-before`, which keeps it out of the coordination directory's kebab-code census.
- **`listPages(db)` takes no `{dark}`.** The store answers every row; what a door shows while dark is the policy's
  `listAnswer`, so the store holds no rule.
- **Room left.** `roomLeft` answers the bytes left before each ceiling (page, project, box), not the bytes used. An outside
  folder's project is every `folder:` scope together.
- **`applyBatch` takes the batch.** It reads one thing from it: the verdict must answer one row per change, or it throws
  before writing. It never reads the batch's keys (correction 3, M1-M29).
- **`asksFolders`.** The list asks the folder list only when armed and some row is a folder's.
- **A query or clear body that does not parse** answers the existing `bad-request` through `refuseRoute`. The plan
  named only `bad-batch`, which stays the batch body's word.
- **The folder list is read from the docs plugin's folder reader on its primary node**, the same reader and node that
  the folder read doors use, and not through the docs read lane. The list is one small read and needs no
  per-document lane.
- **A store failure** answers `unavailable`, with one fixed log sentence that prints no key, value or error text.

## Slips, reported to the coordinator

- **Packet first.** The hunks in other workers' claimed files (the coordination schema, three rewinding cases, the
  two store fixture cases, the server bootstrap, two census files, the ring data and the root instructions file) were
  made in local commits before their peer packets were sent. Nothing was pushed before each holder answered yes to a
  git-generated diff against measured `main`. After the slot moved to 162, the holders asked for, and got, fresh
  diffs. When D-9380 took the root instructions hunk and one census case back out, both holders were sent the
  git-generated diff before the edit; the census change is a strict subset of the hunks its holder said yes to, and the
  root instructions file is left exactly as `main` has it.
- **File tools.** An implementer subagent made comment-only edits with an in-place stream edit instead of the file
  tools. The content was reviewed, and it is in the migration's commit.
