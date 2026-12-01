# Comments on a document section, wave SC1: measurements and evidence

Task note for the build of wave SC1 of `docs/superpowers/plans/2026-11-30-docs-section-comments.md` (spec
`docs/superpowers/specs/2026-11-30-docs-section-comments-design.md`). It records what SC1.1 measured, the checks each task
ran, and each mutation row measured red and restored. The coordinator folds what the ledger should learn.

Every server run went through the fleet test wrapper to the test box, one file or directory at a time, in the foreground:
`ccrc test -- ./node_modules/.bin/vitest run <file>` from `server/`. The app-side runs went through the wrapper's local
option from `pwa/`. "Restored" means the mutated file was put back by the same edit reversed, and its sha256 checked equal
to the hash taken before the mutation.

## 1. The library's heading numbering (SC1.1 step 1)

`pwa/test/doc-comment-heading-lines.test.ts`, rendered through the reader library with highlighting off and parsed by
`renderTree.ts#parseRendered`, green on the tree this wave branched from (9 passed, local):

| Case | Heading element: tag, id, `data-line` | Equals the source line |
|---|---|---|
| ATX, levels 1 to 3, one with a closing `#` run | h1 `one` 1-1; h2 `two` 3-3; h3 `three` 5-5 | yes |
| Setext over two lines, and over one | h1 `titlemore` 1-3; h2 `one` 5-6 (the mark runs to the underline) | yes |
| YAML front matter, then `# A` | h1 `a` 5-5; the front matter's `dl.doc-meta` carries 1-3 | yes |
| The same with CRLF, and with a lone CR | h1 `a` 5-5; h2 `b` 7-7 | yes |
| `> ## In quote` alone | h2 `in-quote` 1-1, inside `blockquote` 1-1 | yes |
| A heading on line 3 of a quote | h2 `in-quote` 3-3, inside `blockquote` 1-3 | yes, its own line |
| A heading in the third list item | h2 `in-item` 3-3, inside `li` 3-3 | yes, its own line |
| A repeated title | h2 `same` 1-1; h2 `same-1` 3-3 | yes |

**Correction to the spec's reading.** Spec §2 and §4 say a heading inside a quote or a list item carries its container's
line. Measured, it carries its own line. The outcome does not change: the shared line check refuses the source line (`> ## …`,
`- ## …`), so such a heading is neither offered nor accepted. No client correction is needed for front matter, CRLF or a lone
CR: the library numbers the file's own lines.

## 2. The explicit place in a real browser (SC1.1 step 2)

`pwa/browser/docs-explicit-place.browser.test.ts`, over the production build in the browser the session's environment names,
at 1280 wide, run three times in a row: 1 passed each time.

- **Plain scrolling past three headings:** no `pushState` or `replaceState` beyond the app's one at start-up; the hash stays
  empty, `history.state.docsPlace` stays null, and "Open in browser" keeps the bare document path. No explicit place.
- **A click on one heading in the contents:** exactly one `pushState` to `#part-7`; `docsPlace` is a `jump` to `part-7`; the
  history grew by one; "Open in browser" carries `#part-7`. The explicit place is that heading.
- **Not measured:** the host's `onHash` call itself, which has no hook outside the bundle. It is read through its effects on the
  history and the address. Scrolling produced none of them, so a scroll-only `onHash` is ruled out at that width.

## 3. Live facts (SC1.1 step 4)

Measured read-only on 2026-11-30, through the coordination client with the box token (the open runs read and each
programme's goals read). Counts only; no name.

| Fact | Measured |
|---|---|
| Open runs | 26 (14 working, 6 awaiting review, 4 merging, 2 planned), of 11 programmes, in 7 projects |
| Every open run's `project` and `homeProject` a Docs project name | yes: all 7 names are git checkouts under the projects root |
| Open runs whose programme has no `homeProject` | 0 |
| Open runs whose `project` differs from the programme's `homeProject` | 4 |
| `runs.branch` format | 24 are `ws/<slug>` (the form the dispatch mints), 2 are null (planned, not dispatched), no other shape |
| A project and branch held by open runs of two or more programmes | 0 |
| The 11 programmes with open runs: spec pins | 10 pin a spec; no pin is shared among them |

**Not measured from a session:** the number of all programmes with `specPath`, and of those with `homeProject`; shared pins
outside those 11 programmes; and how many bindings store no uuid. No box-token read lists every programme or carries a
binding's uuid, the console's programme reads are session-gated, and the store is on the server box. `runs.inPlace` is not on
the runs read either.

## 4. Checks, red first

| Task | Red (before the code) | Green |
|---|---|---|
| SC1.2 | `doc-comments-heading`, `plain-note`: module not found, no tests | 15 passed; 6 passed |
| SC1.3 | `doc-comments-owner`: module not found | 38 passed |
| SC1.4 | `doc-comments-destination`: module not found | 19 passed (the first run 2 failed: the parse result's `ok` reached the owner query) |

The guards each new file trips, red before its row and green after:

| Guard | Red before the row | Row | Green |
|---|---|---|---|
| `mail-routes` (the coordination directory's kebab words) | 1 failed: `document-unowned` undeclared | `isDocCommentWord`, derived from `DOC_COMMENT_REFUSALS` | 62 passed |
| `single-definition/core-vocab` (database handle holders) | 1 failed: the store imports `node:sqlite` | `docCommentsStore.ts` in `HANDLE_HOLDERS`; the doors reach it through the composition root | 62 passed |
| `rings/wire-totality` | 1 failed: `NoteTextRefusal` had no list | `NOTE_TEXT_REFUSALS` | 135 passed (the rings directory) |
| `rings/fastify-l4` | n/a (row added with the file) | `docCommentsRoutes.ts` | 135 passed |
| `secret-mask` | 1 failed: the destination read neither masked nor exempt | `MASKED_GET_ROUTES` | 98 passed, 1 skipped |
| `auth-gate` | 2 failed: the route unseen by the scan, 369 against 368 | the scan row, the counts, `FLAG_AWARE` | 461 passed |
| `box-token-census` | green without a row (it reads only the files it names) | a reader-doors describe in the Docs surface's idiom | 108 passed |

Also green at the end: `single-definition` 1777, `refusal-status` 28, `anchors` 9, `citations` 4, the server's source
typecheck, the tests' typecheck (0 errors) and `typecheck-tests` 12 (run locally: on the test box it could not load the
TypeScript module, a box matter). App side, local: the app typecheck exit 0.

**Missed before the push, caught by the pull request's fast run.** `browser-dist` (the guard that every browser file serves
the one shared build through `dist = sharedDist()` then `serveDist(dist)`) was not run locally, and went red on the first
fast run: `docs-explicit-place.browser.test.ts` served `sharedDist()` inline. The file now takes the guard's idiom; the guard
went 21 passed, and the browser file passed again. The same run's `contrast` red was a timeout of one case at 5000 ms in a
shard whose cases each took about 5 s; it passed alone, 380 passed, and this wave changes no style.

Four held files took their rows through peer packets their holder accepted, applied byte for byte: `shared/refusal.ts`;
`auth-gate.test.ts`, `box-token-census.test.ts` and `auth/gate.ts`. The repository instructions needed no sentence: the
destination read is a read, not a coordination write, so like the Docs doors it joins neither the session-only writes nor the
box-token lanes.

## 5. Mutation rows

Each measured alone and restored.

| Row | File | Mutation | Red |
|---|---|---|---|
| SC1-M1 | `shared/docComments.ts` | the ATX level not compared (`#{1,6}`) | `doc-comments-heading` 1 of 15 |
| SC1-M2 | `shared/docComments.ts` | the label not passed through `stripLine` | `doc-comments-heading` 2 of 15 |
| SC1-M3 | `shared/plainNote.ts` | a bespoke strip in place of `stripMultiline` | `plain-note` 5 of 6 |
| SC1-M4 | `docCommentsStore.ts` | in-place runs counted in the run tie | `doc-comments-owner` 1 of 38 |
| SC1-M4b | `docCommentsStore.ts` | terminal runs counted in the run tie | `doc-comments-owner` 1 of 38 |
| SC1-M5a | `docCommentsPolicy.ts` | a non-live programme counted as live | `doc-comments-owner` 4 of 38 |
| SC1-M5b | `docCommentsStore.ts` | ambiguity counted over runs (`DISTINCT` removed) | `doc-comments-owner` 1 of 38 |
| SC1-M6 | `docCommentsPolicy.ts` | the spec tie for any section | `doc-comments-owner` 2 of 38 |
| SC1-M7 | `docCommentsPolicy.ts` | an unreadable registry folded into `no-coordinator` | `doc-comments-owner` 1 of 38 |
| SC1-M8 | `docCommentsRoutes.ts` | the Docs index read before the path check | `doc-comments-destination` 10 of 19 |
| SC1-M9 | `docCommentsPolicy.ts` | the default-branch skip removed | `doc-comments-owner` 2 of 38 |
| SC1-M10 | `docCommentsPolicy.ts` | the stored uuid ignored | `doc-comments-owner` 1 of 38 |

Each filter has one home, and each mutant is aimed at it: the run tie's open-run and not-in-place filters and its distinct
programmes are the store's SQL; the default-branch skip and the specs-only spec tie are `tiesOf`'s; live and the order of the
non-live words are `ownerOf`'s; the uuid rule is `recipientOf`'s, over `coordinatorLineOf`.

## 6. Deviations

- **D-9219** the line check in place of a server parse, with its fence and Setext residuals.
- **D-9220** a minted run branch as ownership evidence.

Both are defined in the plan's "Deviations found".

## 7. The merge of main, and fix round 1

**The merge.** Main's Linear automation wave (#3917) took the route-count slot this wave had used, so its merge conflicted
in the gate test. Main's lines stand as main has them; this wave's rows were re-derived over the merged base: the scanned
routes 369 to 370, the HTTP half 366 to 367, the gated count 241 to 242, and the gate's docstring 366 to 367 (it merged
without a conflict, still at 366, which its own pin refuses). The flag-aware set stays at forty-six, the exempt count at
125. The holder of the gate files accepted the re-derived rows as a third peer packet before the push.

**The second merge.** Flows wave 2 (#3936) landed next and took the following slot, so its merge conflicted in the gate
test again. Main's lines stand as main has them; this wave's rows were re-derived one further over the merged tree, and
the gate test checks each against Fastify's own route table (463 passed): the scanned routes 370 to 371, the HTTP half
367 to 368, the gated count 242 to 243, and the gate's docstring 367 to 368 (it merged cleanly at 367 again, which its pin
refuses). The flag-aware set stays at forty-six (main's forty-five and the destination read), the exempt count at 125.
The census test merged cleanly; its diff is byte-identical to the accepted packet and carries no count. The rows went to
the files' new holder as a fourth peer packet before the push.

**Fix round 1 (review 4506: five minor findings, no change to the decider, the store read, the door or the line check).**

| Finding | What changed | Measured |
|---|---|---|
| F1, the Setext arm accepts more than the residual said | D-9219 and the spec's §4 row say what the arm checks. The heading file has a group named for the residual: an ATX line, a list item, a quote, indented code, an underline and a table row, each over an underline, and a range starting inside a paragraph, each accepted with its label. | `doc-comments-heading` 19 passed. A tightened arm (a body line opening a block refused) turns that group red, 1 of 19. |
| F2, a heading on an indented continuation line of a list item | The spec row narrowed to a heading whose own line starts with a quote or list marker, a row for the continuation line, and SC4's rule: the composer offers a heading exactly when the line check accepts it. The heading file accepts it at two and three spaces and refuses it at four. | The app file: such a heading carries its own line, 3-3 inside `li[1-3]` (10 passed). Indentation cut to one space turns 3 of 19 red, the continuation case among them. |
| F3, a refusal word another programme promises for a later wave | Nothing here: the coordinator tells that programme. | |
| F4, a promise with no task | SC4.2's test list carries "sent to A; the programme has ended". | |
| F5, the index read had no test | `server/test/docs-read-index.test.ts`: the cache hit, a lane that did not run, a failed read, and the composition's arm, moved from `server.ts` into `docs/routes.ts#readPrimaryIndex` so it can be tested, with no change in behaviour. | 6 passed. The cache check removed: 1 of 6 red. A lane that did not run answered as an empty index: 1 of 6. The composition's missing-reader-or-lanes check removed: 2 of 6. Each restored, its hash equal. |

Also in the round: the default-branch skip has a route-level case over the real store in the destination file (20
passed; SC1-M9 now turns it red, 1 of 20, where before only the unit cases did); the plan names the suites that go red
without the door's entries; SC2's test list carries a row that the branch a send derives equals the one the preview
answered for; the plan no longer says every task belongs to a later run; the spec names what SC1 measured, and says
"the shape the dispatch mints" where the shape was all that was measured.
