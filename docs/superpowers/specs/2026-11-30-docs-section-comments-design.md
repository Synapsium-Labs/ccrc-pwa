# Comments on a document section: from the Docs reader to the programme's coordinator (design)

**Spec** · 2026-11-30 · Status: draft for review · Owner: the native Docs reader coordinator · Linear: none · Related:
`docs/superpowers/specs/2026-11-24-programme-lifecycle-design.md` (the coordinator binding this resolves against),
`docs/superpowers/plans/2026-11-18-native-docs-draft-review.md` (R4, signed-in notes on a shared snapshot, which stays
its own path), the plan `docs/superpowers/plans/2026-11-30-docs-section-comments.md`.

This spec was written against `origin/main` before it merged; the first build wave (SC1) re-measured the counts below at
`0482483665`, and the live facts its task note names (the open runs, their projects and branches, and the spec pins of the
programmes with open runs); the note also lists the facts a session could not measure. Its contexts are Docs (C9), for the reader and the pinned read, and
Coordination (C5), for ownership, the record and its notice.

## In short

A signed-in reader of a Markdown document in the console's Docs reader can comment on one section of it, chosen by its
heading. The comment is a private question or change request for the coordinator responsible for that document. It is
not a public thread and not a pull-request review.

- **What a comment is tied to.** A committed version and the heading's source lines in it. The server reads the bytes at
  that commit and checks the lines itself, with no Markdown parser of its own (§4).
- **Who receives it.** The server decides at the moment of sending, from two facts that exist today: an open run whose
  branch the server's dispatch minted, on a branch view; and a programme's pinned spec. The comment goes to that
  programme's bound coordinator, which the registry must measure present. Every other document has no owner, and the
  reader is told so before typing (§5).
- **How it travels.** One coordination transaction stores the comment and queues one record-only notice that carries
  only the comment's id. The coordinator reads the words through a box-token door that checks it still leads the
  programme, inside a fenced block marked as data, and answers through a second door. The answer notifies the operator
  once (§6, §7).
- **What the reader sees.** A **Comment** action; a composer that names the destination and starts with no section
  unless the reader last jumped to one; and three states: **Queued**, **Read**, **Answered**. A refused send names its
  reason and keeps the unsent text (§3).
- **What waits on the operator.** Coverage, retention and visibility, each with a recommended default, so the build need
  not wait (Where things stand).

There are four build waves: identity and ownership, the accepted record, the coordinator's side, and the action in the
Docs page's reader. The session drawer hosts the same reader head, so the action appears there too once both features are
on `main`, with no gate; whichever build wave lands second adds the drawer's cases.

## Words used here

| Word | Meaning |
|---|---|
| Pin | What the reader opened: a commit and a path (committed), or a branch, its head and the sha256 of the bytes shown (draft). `shared/docs.ts#DocPin`. |
| Branch view | The reader showing a branch other than the project's default, opened with `?ref=<branch>`. |
| Section lines | The first and last source line of one heading (`line`, `lineEnd`), 1-based, as the library marks them. |
| Line check | The server's test that a heading of the stated level stands at the section lines (§4). |
| Run tie, spec tie | The two facts that make a programme a document's owner (§5). |
| Live | A programme that `lifecycleOf` shows as Open, Active, Idle or Paused, and that is not a placeholder. |
| Notice | The one system mail that tells a coordinator a comment exists. It carries no words. |
| Erase | Clearing a comment's words, answer and digests by age, keeping the row (§9). |

## 1. What is already decided

These are the coordinator's recorded rulings for this feature. This spec builds on them and does not reopen them.

| # | Ruling | Status |
|---|---|---|
| K1 | The action is on a rendered section of a Markdown document, by its heading: not a text selection, not a range. | Agreed |
| K2 | The comment is plain text, shown as text everywhere, and reaches a coordinator inside a fenced block as data, never as an instruction. | Agreed |
| K3 | It is tied to the exact version read, never to a branch name, a guessed slug or a title. | Agreed |
| K4 | The server resolves the recipient from proven ownership, never from the client. Missing, ambiguous, ended or unmeasurable ownership sends nothing, tells the reader which, and falls back to no fleet-wide inbox. | Agreed |
| K5 | The mail carries a reference and a neutral one-line notice: not the document's bytes, not the comment. | Agreed |
| K6 | A repeated send after a lost answer returns the first receipt. The same key with other text is a conflict. | Agreed |
| K7 | A refused send keeps the unsent draft. | Agreed |
| K8 | Queued, read and answered are three different states, shown as such. | Agreed |
| K9 | An anonymous capability read stays read-only, and a shared snapshot keeps its own note path (R4 of the draft-review plan). | Agreed |

## 2. What `main` does today

The design builds on these facts. Each was read in the code on `main`, unless the bullet says otherwise.

- **Pins and pinned reads.**
  - `shared/docs.ts#DocPin` is either a committed pin (commit, served ref, section, path) or a draft pin (branch, head,
    section, path, and `fp`, the sha256 of the bytes shown). A file has a draft entry only while its working tree
    differs from the branch head.
  - `server/src/docs/ports.ts#DocsReader`, through `server/src/docs/ccdsource.ts#checkShow`, proves bytes against a pin.
    A draft's `fp` must be the bytes' sha256, and a committed pin's commit must match.
  - Its failure words include `draft-changed`, `worktree-moved`, `unknown-commit` and `object-missing`.
  - A whole read is capped at `shared/docs.ts#DOCS_MAX_DOC_BYTES` (2 MiB).
- **Parts.** Above `pwa/src/lib/markdownLimits.ts#DOCS_RENDER_GATE_BYTES` (512 KiB), a Markdown document is read in
  parts. Each part is rendered alone, so its lines and heading ids are relative to the part
  (`pwa/src/docs/range/mdParts.ts#MdPart`). Of the 1,140 Markdown documents on `main` at `0482483665`, 55 are over
  512 KiB.
- **Headings.**
  - The library renders in a worker (`pwa/src/lib/readerRenderJob.ts`). `ReaderRenderMeta.headings` carries a level,
    an id and the text, but no line.
  - The rendered HTML puts `data-line="a-b"` (1-based, inclusive) on every block element. The worker parses that HTML
    (`pwa/src/lib/renderTree.ts#parseRendered`) only for its blocks and print jobs.
  - Measured by SC1 (`pwa/test/doc-comment-heading-lines.test.ts`): every heading's `data-line` is its own source line,
    front matter, CRLF and a lone CR included. A heading inside a quote or a list item carries its OWN line too, not its
    container's start (the quote around a heading on its third line carries `1-3`, the heading `3-3`).
  - The library calls the host's `onHash` (`pwa/src/docs/reader/bridge.ts#ReaderMountInput`) on navigation only: a
    click, the jump dialog, the strip, `j` and `k`. Plain scrolling reports progress, not a heading. The console keeps
    the last such place as the explicit place (`pwa/src/docs/explicitPlace.ts#ExplicitPlace`). Measured by SC1 in a real
    browser (`pwa/browser/docs-explicit-place.browser.test.ts`): scrolling past three headings writes no place, and a
    click in the contents writes exactly one.
- **Ties between documents and programmes.**
  - `programs.specPath` holds one spec path, written by `server/src/coord/ledgersStore.ts#setSpecPin` from the
    coordinator's pin door. The door checks only the shape (`shared/ledgers.ts#isSpecPath`), not whether the file
    exists or is unique.
  - `programs.homeProject` is the programme's home repository. It is null on older rows.
  - `runs` stores `program`, `project` and `branch`. `CoordStore#markDispatched` writes the branch the server's
    dispatch minted for the workspace. An in-place bind writes `runs.inPlace = 1` and whatever bare branch the
    coordinator names. Nothing ties a merged plan to a programme.
- **The coordinator.**
  - `programs.coordinator` and `coordinatorUuid` hold the binding.
  - `shared/programmeLifecycle.ts#coordinatorLineOf` reads the binding against one registry reading
    (`server/src/coord/programmeCoordinatorReading.ts#coordinatorReadingOf`).
  - `CoordStore#claimsProgramme` is the existing ownership check that the coordinator doors call after attribution. It
    is false for an ended programme.
  - A binding with no stored uuid reads `led` for any incarnation. The migration seeds such bindings, and so does the
    boot re-measure (`server/src/coord/programmeLifecycleStore.ts#remeasureAtBootInTx`). Nothing on `main` stamps a uuid
    onto one later.
- **Mail, pushes and masks.**
  - The digest correction and the ledger tick write their row and call `server/src/coord/rundefsTx.ts#insertSystemMailTx`
    in one transaction, with the operator's words in the mail body.
  - The mail fetch door serves those bodies to any holder of the box token
    (`server/src/coord/requestMail.ts#mailFetchVerdict`).
  - System mail from `operator` is pushed unless a record-only predicate in `server/src/watch.ts#pushNewMail` matches
    it.
  - Routes raise operator notices through `server/src/notice.ts#NoticeSink`. Its `dedupeKey` only labels the archived
    row; a lane that must not raise twice reads `CoordStore#hasNotice` first.
  - Write answers are masked unless they match `server/src/server.ts#WRITE_ANSWER_EXEMPT`. A read is masked when it is
    in `MASKED_GET_ROUTES`, and `server/test/secret-mask.test.ts` fails a new read that is in neither.
- **Text and sign-in.**
  - `shared/unprintable.ts#stripMultiline` and `#stripLine` remove controls, separators, bidi and zero-width
    characters. Both keep tabs, and the multiline one keeps `\n`.
  - The account gate (`server/src/accounts/gate.ts#createAccountGate`) answers `auth-off` (501) while sign-in is dark.
    When armed, it names an actor by a user-agent label and a hash of the session token. The token is new at every
    sign-in.

## 3. The action, the composer and the three states

This section is what the reader sees; the rest of the spec makes each line true.

The action lives in the console, not in the rendered frame, because the frame may open no new channel to the host. Its
one control is in the reader's **Page details**, beside Print. SC4 put it there for the phone's heads (the compact row's
panel and the one bar's). SC5 (native Docs reader wave 87) gives the desk row a Page details entry of its own: one icon,
the row's last control at every width, never folded, opening a panel right under the row with Print, Layout, Comment and the
document's artifacts (the row's links and the truth line are not repeated there). So a reader opened at 600 px or wider (the
Docs page, a Docs tab and the session drawer) has Comment and Print too. The desk row's tests pin the entry, and the head's
budgets do not move; at the row's last stage the icon's width comes off a name that is already cut, never below its floor.
While the composer is open the browser's Back closes it and nothing else: the composer adds one history entry at the
page's address, and a pop off it closes the composer, whatever place entry or drawer entry lies under it; the next Back does
what it did before. The text is kept in the tab while it is typed, a section picked or not, and comes back when the composer
opens again on the same version of the document, with its section, which wins over the page's place (the composer says so
and the reader can change it). On another version of the same document place (D-9281: any other commit of it, or for a draft
pin another head or other bytes) it comes back only on a section of the new version whose own source text and whose heading
path (the headings above it) both match the section chosen, wherever its lines now are; when more than one section reads the
same, the nearest one takes it and the composer asks the reader to check the section. With no such section, no section
chosen, or a document whose headings did not load, the box opens empty (a headings list that failed leaves the stored text
for a later opening). An accepted send clears it. When the composer asks the destination again and that ask fails, it offers
**Check again**, so Send is never left off with no way on.
Before the composer opens, the console asks the destination read (§5):
- With no owner, the action says why and opens nothing.
- Otherwise, the composer starts on the explicit place's heading, when there is one.
- If there is none, the composer starts with no section, and Send stays off until the reader picks one. A section is
  never guessed from scrolling.

```
┌ Comment on this section ─────────────────────────────────────┐
│ Section   [ Choose a section ▾ ]      as read at 6965b6d8    │
│ To        coordinator of programme-a (session lane-a-ccrc)   │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ Plain text. 2000 characters at most.                     │ │
│ └──────────────────────────────────────────────────────────┘ │
│                                      2000 left   [ Send ]    │
└───────────────────────────────────────────────────────────────┘
  Refused: "The coordinator of programme-a cannot be measured
  right now. Nothing was sent; your text is kept."
┌ Comments from this console ──────────────────────────────────┐
│ § 5. Transitions…  Queued   sent to lane-a-ccrc, 10:42       │
│ § 9. The binding   Read     11:05                            │
│ § 3. The model     Answered 11:20  "Yes: see the new note."  │
└───────────────────────────────────────────────────────────────┘
```

**Queued** means the comment was accepted and its notice queued; the composer says "sent to <coordinator>", never "the
coordinator will act". **Read** means the leading coordinator fetched the words (§7). **Answered** shows the answer as
text. A refusal is not a state: nothing is stored, the reason is shown, and the text stays.

| Surface | Action | Why |
|---|---|---|
| Signed-in Docs page reader, Markdown of 512 KiB or less, rendered by the library, with an owner | Offered | The reader has the heading's lines, and the server can read the same bytes whole. |
| The same reader inside the session drawer | Offered once both this action and the drawer are on `main`, with no gate | The drawer hosts the same reader head (`DocsHead`), so the control appears there by itself; whichever build wave lands second adds the drawer's cases. |
| A document with no owner | Not offered, with the reason | Nothing would receive it (K4). |
| Markdown over 512 KiB, "Show as text", raw views | Not offered | Lines are relative to a part, or there is no library render. |
| `.html` pages, mockups, PDFs, images, docs-folder pages | Not offered | There is no heading identity the server can check, or no git version. |
| Sign-in dark, or not signed in | Disabled: "Comments need sign-in" | §8. |
| A shared snapshot (`/review#…`) | Not offered | K9. |

## 4. Version and section identity

This section settles what a comment names and how the server checks it without a second Markdown parser.

**The version is a commit.**
- A committed pin is read whole through `DocsReader`.
- A draft pin is accepted only when its bytes are the committed file. The server reads the draft at its pin, which
  proves `fp`. It then reads the committed bytes at `head` through a committed pin with served ref
  `refs/heads/<branch>`. If the two sha256 are equal, the comment stores that committed pin. If they are not, the answer
  is `draft-uncommitted`, and the reader keeps the text.
- `draft-changed` and `worktree-moved` answer `version-moved`. The other failure words answer `version-unreadable`.
- A committed read is believed only when the show measured the commit as contained in the served ref the pin names,
  because that ref decides the owner and a client's routing input is never taken on its word (SC2's review). A commit
  that is not contained answers `version-moved`; one the show could not measure answers `version-unreadable`. The
  draft's read at `head` is a committed read too.
- **Residual (SC2's last review, kept by the coordinator's ruling):** a served ref that has vanished, such as a branch
  merged and deleted or a pruned remote ref, is one the show could not measure, so it keeps `version-unreadable` (503,
  retry), though a retry of that pin cannot succeed. A shallow repository and a containment probe that runs out of time
  answer the same word. No new word is added; the reader's words for these cases are SC4's.

Every comment names a commit, so the coordinator can always read the commented version with `git show <commit>:<path>`.

**The section** is `{ line, lineEnd, level }`, taken from the heading element's `data-line` in the library's render of
the bytes the frame shows. A headings job collects each heading's id, level, text and lines in the worker. It runs only
when the composer first opens on a document, so an ordinary render pays no extra parse.

**The line check** is one L0 function, `headingAtLines`, which the server and the composer both run. The composer
therefore never offers a section the server refuses. It splits the text by the parser's line model (`\r\n`, a lone
`\r`, `\n`) and accepts exactly one of two shapes:

| Shape | Lines | The check |
|---|---|---|
| ATX | `a = b` | Line `a` is up to three spaces, exactly `level` `#`, then a space, a tab or the end of the line. |
| Setext | `b > a` | Lines `a` to `b-1` are not blank, and line `a` is led by at most three spaces and no tab, and does not start, after those spaces, with a quote marker or a list marker. Line `b` is up to three spaces, then a run of `=` (level 1) or `-` (level 2), with only spaces or tabs after. Nothing more: it does not check whether the renderer makes those lines a heading, and a range may start inside a paragraph (D-9219's residual, below). |

Anything else answers `section-not-found`.

**The label** is computed by the server from those lines: the ATX text without its markers, or the Setext lines
joined. It passes `stripLine`, is cut to 200 characters, and is shown as text. It is document text, untrusted (§11).

| Case | Answer |
|---|---|
| Two headings with one title | Two sections. The identity is the lines, and a repeated title shows "line N". |
| A heading whose own source line starts with a quote marker or a list marker | Neither offered nor accepted, in either shape. Its `data-line` is its own line (measured by SC1, correcting this spec's first reading), but that line starts with `>` or a list marker: the ATX arm refuses it, and the Setext arm refuses a body whose first line starts with one (SC2, after SC1's last review), so `- Title` over an indented `---`, which the reader renders as a heading inside the item, is not offered either. |
| A heading on an indented continuation line of a list item | At up to three spaces, an ordinary heading line: accepted, and offered. The reader gives it its own line inside the item (measured by SC1). Four or more spaces, or a tab, are refused in both shapes, even where the renderer makes a heading inside a list item (an ATX line, and the first line of a Setext heading, after SC2's review); the composer does not offer it. |
| The rule for SC4 | The composer offers a heading exactly when the shared line check accepts its lines, so the composer and the server cannot disagree. |
| A heading-shaped line inside a code fence or an HTML block | Accepted if a client forges its lines. The harm is a wrong label on that client's own comment (stated residual, D-9219). |
| Non-blank lines over a valid underline that the renderer does not make a heading (an ATX line, an underline or a table row; indented code is refused by the indent rule), or a range starting inside a paragraph | Accepted, with the label those lines give: the same residual and the same bounded harm (D-9219). The route and the owner are not affected. |
| The section moved after the send | Nothing changes. The comment names a commit, and it is never retargeted. |
| A path not ending in `.md` | `not-markdown`, after `isDocsProject`, `isDocsSection` and `isDocsRelPath`, on every door that takes a path. |
| Front matter, CRLF, a lone CR | Measured by SC1: the library numbers the file's own lines in each case, so no client correction is needed. |

Heading ids and slugs are not the identity. They depend on the slugger, share a namespace with anchors, and restart per
part. They stay as the jump target and the display.

## 5. Ownership: which coordinator receives a comment

This section is the one home of ownership, ambiguity and coverage. Nothing new is stored for ownership: both facts are
read at the moment of sending, and a preview reads them before the composer opens.

**The run tie** applies on a branch view, that is, when the pin's branch is not the project's resolved default.
- The pin's branch is a draft's `branch`, or a committed `servedRef` with exactly one of `refs/heads/` or
  `refs/remotes/origin/` removed; a served ref with neither prefix (a tag) names no branch, and the run tie is not asked.
- The resolved default is the `default.name` of the project's one `ready` row in the Docs index, the server's OWN read
  (`server/src/docs/routes.ts#readIndex`: the cached index while fresh, else one read through the projects route's flight,
  lane and belief), never a value the client sends. A failed read, no row, two rows, a row in another state, or a row
  with no `default` answers `owner-unmeasured`, before the store is read. (`ref.name` of a tree answer is the default only
  in the default view, and `shared/docsTracker.ts#defaultBranchOf` is the operator's link-branch setting: neither is it.)
- The tie is an open run (state not terminal) whose `project` and `branch` equal the document's project and that
  branch, byte for byte.
- Only a run whose branch the server's dispatch minted counts (D-9220). A run bound in place, whose branch a coordinator
  named, takes no part in it. `runs.inPlace` is 1 for such a run and NULL for every other, never 0, so the filter is
  `inPlace IS NOT 1`.

**The spec tie** applies only to the `specs` section. It is a programme whose `specPath` equals
`docs/superpowers/specs/<path>` byte for byte, with no normalisation, and whose `homeProject` equals the project.

**One rule decides.** The candidates are the distinct programmes that the run tie names. On a branch view where the run
tie names none, or in the default view, the candidates are those the spec tie names. Among the candidates, only live
ones count:

| Live candidates | Answer |
|---|---|
| One | That programme. Two open runs of one programme on one branch name that one programme. |
| Two or more | `owner-ambiguous`, naming them. |
| None, with no candidate at all | `document-unowned`: "No programme owns this document." |
| None, with some candidate | The first that applies, in this order: `programme-ended`, `programme-unknown`, `programme-provisional`. |
| The store could not be read | `owner-unmeasured` |

So a successor programme that pins its ended predecessor's spec owns it.

**The coordinator, proven at the send.** One registry reading of the live programme's bound session decides:

| Reading | Answer |
|---|---|
| No binding; the session is absent or archived; or a stored uuid differs from the registry's | `no-coordinator` |
| The registry is unreadable, or shows the session with no readable uuid | `coordinator-unmeasured` |
| The session is present, with a readable uuid equal to the stored one or with none stored | The recipient. The comment records the uuid the registry read. |

A binding with no stored uuid is not a refusal: that is today's rule for every operator-to-coordinator mail. It also
means that if the bound session id is minted again for a new incarnation, that incarnation reads as the coordinator (inside
the ruled uuid rule and §9 fact 4).

**A preview, then a checked send.** `GET /api/doc-comments/destination?project&section&path&branch` answers the same
decision, so the composer can name the destination or say why there is none. The send carries what the preview showed
(`expect: {programme, coordinator}`). Inside its transaction it re-reads the ties and the binding, and answers
`owner-changed` when either differs.

**Coverage**, measured on `origin/main` at `0482483665`. The reader's sections hold 1,140 Markdown documents: 157 specs
and 983 plans, and none in the other four sections.
- The spec tie covers at most one spec per real programme: at most 56 of the 157 specs (56 real programmes on
  2026-11-24, lifecycle spec §2), in any view.
- The run tie covers every Markdown document on the branch of an open dispatched run while that run is open,
  including the new specs and plans under review (26 open runs of 11 programmes when SC1 measured; 24 on a `ws/<slug>`
  branch, the shape the dispatch mints, 2 not yet dispatched; no branch held by two programmes' runs).
- In the default view, every merged plan and every unpinned spec answers `document-unowned`.

SC1 measured, from a session: 10 of the 11 programmes with open runs pin a spec, and no two of them pin the same one. The
pin count over every programme, and how many bindings store no uuid, need the console's session-gated reads or the store on
the server box; a session could not measure them (the task note `docs/superpowers/programs/native-docs-reader/sc1-measurements.md`).

```mermaid
flowchart TD
  A[Send] --> G{Sign-in}
  G -->|dark| X1[auth-off]
  G -->|no session| X2[unauthenticated]
  G -->|signed in| P{Path check}
  P -->|not a .md path| X3[not-markdown]
  P -->|malformed| X4[bad-request]
  P -->|ok| T{Text rule}
  T -->|over 2000| X5[too-long]
  T -->|nothing left| X6[empty]
  T -->|ok| K{Request id seen before}
  K -->|same comment| R1[The first receipt again]
  K -->|other comment| X7[key-conflict]
  K -->|new| V{Bytes at the pin}
  V -->|draft not committed| X8[draft-uncommitted]
  V -->|draft or worktree moved| X9[version-moved]
  V -->|not readable| X10[version-unreadable]
  V -->|over 2 MiB| X11[too-large]
  V -->|a commit| H{Heading at the stated lines}
  H -->|no| X12[section-not-found]
  H -->|yes| O{Live candidates}
  O -->|none and no candidate| X13[document-unowned]
  O -->|two or more| X14[owner-ambiguous]
  O -->|none live| X15[programme-ended, -unknown or -provisional]
  O -->|unreadable| X16[owner-unmeasured]
  O -->|one| L{Bound coordinator}
  L -->|none present| X17[no-coordinator]
  L -->|registry unreadable| X18[coordinator-unmeasured]
  L -->|present| E{Same as the preview}
  E -->|no| X19[owner-changed]
  E -->|yes| N{Under the counts}
  N -->|no| X20[too-many]
  N -->|yes| OK[Accepted: one record, one notice]
```

*Figure 1. A send, in the order the server asks. The replay lookup needs no read of the document. The pinned reads, the
line check, the ties and the registry reading come next. The last two checks and the write run in one transaction.
Every refusal stores nothing, sends nothing and keeps the reader's text.*

## 6. Delivery: the accepted record and its notice

This section names the store, its one writer, the transaction, the key and the notice.

**The store** is one new table in `coord.db`, `doc_comments`, whose states are times:

| Column | Meaning |
|---|---|
| `id`, `requestId` | The comment, and the composer's key, unique on its own. |
| `actor` | The account gate's actor, kept as data only. |
| `project`, `pin`, `line`, `lineEnd`, `level`, `label` | The document, its committed pin, the section, and the server's label. |
| `text`, `textDigest` | The words after the text rule, and their sha256. |
| `program` | The owning programme, fixed at the send. |
| `sentTo`, `sentToUuid`, `mailId`, `notifiedAt` | The coordinator last notified, the uuid the registry read, the notice, and when. |
| `at`, `readAt`, `readBy`, `answer`, `answerDigest`, `answeredAt`, `answeredBy`, `erasedAt` | Queued, Read, Answered, and Erased. |

**The writer.** The one writer is `server/src/coord/docCommentsStore.ts` (L3), pinned by a census. Its migration takes
the next `coord.db` slot at build time (the slots move as other waves land, so no number is written here). A rolled-back server reads the newer
database and ignores the table, so while it runs, comments are neither erased nor reachable through any door.

**The transaction.** Figure 1 gives the order. The replay lookup compares the request with the stored row by project,
section, path and lines, by the committed pin, and by the text digest (the sha256 of the text after the text rule), so the
same key with other text is a conflict (K6). For a draft-origin request, that pin is derived without a read:
`head` with `refs/heads/<branch>`. A match answers the first receipt (`replay: true`); anything else is `key-conflict`.
After the body passes parsing and text admission, an erased row's key answers its receipt without comparing content.

The last checks and the write share one synchronous `tx()`:
1. Re-run the lookup.
2. Re-read the ties and the binding.
3. Check the counts.
4. Insert the row.
5. Queue the notice through `insertSystemMailTx`, which joins the transaction.

A throw rolls everything back and answers `unavailable`.

**The key** is `requestId`, minted by the composer once per comment: 16 to 64 characters of `[A-Za-z0-9_-]`. It is
unique on its own and not scoped to a sign-in, because a sign-in token changes at each sign-in. The conflict word is
the mail ingress's `key-conflict`.

**The notice** is a system mail from `operator`, kind `status`, with no run, addressed to the bound session:

```
subject: doc-comment:17
body:    Doc comment 17 for programme-a: read it with ccrc-api comments read 17
```

It carries no bytes, path, label or words. It is record-only: an `isDocCommentMail` predicate joins
`pushNewMail`'s list, so the operator is not pushed about their own comment.

**The text rule** is `stripMultiline`, then a trim, then a bound of 1 to 2000 characters, composed by
`shared/plainNote.ts#admitNoteText`. The coordinator's answer passes the same rule. When R4 is built, its
`admitComment` calls the same helper, so the rule has one owner.

```mermaid
sequenceDiagram
    autonumber
    actor R as Reader
    participant P as Console reader
    participant S as Server
    participant DB as coord.db
    participant C as Coordinator
    P->>S: GET /api/doc-comments/destination
    S-->>P: programme-a, coordinator lane-a-ccrc
    R->>P: choose a section, type, Send
    P->>S: POST /api/doc-comments with requestId, pin, lines, expect, text
    S->>DB: one transaction for the row and the notice
    S-->>P: receipt, state Queued
    DB-->>C: notice Doc comment 17
    C->>S: POST /api/doc-comments/17/read
    S-->>C: the envelope, state Read
    C->>S: POST /api/doc-comments/17/answer
    S-->>R: one push (the answer notice), comment 17 answered
    P->>S: GET /api/doc-comments
    S-->>P: Answered, with the answer as text
```

*Figure 2. One comment, from the preview to its answer. The words leave the server only to the signed-in console and,
through the read door, to the coordinator that leads the programme.*

## 7. The coordinator's side

This section is the one home of the coordinator's doors, the envelope, the reference page and the hand-over.

**Doors.** All three doors sit in a new file, `server/src/coord/docCommentsCoordRoutes.ts`, and answer refusals
through `server/src/refuse.ts#refuseRoute`. Each takes three checks in order:
1. the box token;
2. attribution, checked against the registry as on every attributed lane;
3. `CoordStore#claimsProgramme` on the comment's programme, at the time of the call.

| Door | Does |
|---|---|
| `GET /api/programmes/:slug/doc-comments?byId&byUuid` | Lists the programme's comments that are not answered or erased: ids, documents, pins, lines, states and times. No words and no label. |
| `POST /api/doc-comments/:id/read` | Returns the record and its envelope, and stamps `readAt` on the first call. An erased comment returns its record with no words and an envelope that says it was erased; an erased comment never answered is not stamped Read. |
| `POST /api/doc-comments/:id/answer` | Stores one answer and stamps `readAt` if unset. The same answer replays; another answer is `already-answered`. Once the erase has cleared an answered comment, no digest is left to compare, so any answer replays and the first one stands (the send's erased-key rule, §6; SC3, as built); an erased comment never answered refuses any answer `gone`. |

The read is a `POST` because Read must mean the leading coordinator received the words. A comment that does not
exist, that belongs to another programme, or that belongs to one the caller no longer leads answers
`comment-not-yours`, with one detail for all three cases; the list door answers the same word for a slug the caller does
not lead. An erased comment that was never answered (reachable when a programme ended, the retention passed, the erase ran
and the programme was reopened) is read with no Read stamp, and an answer to it is refused with the existing word `gone`
after the ownership check, writing and raising nothing (wave 92, D-9284). `claimsProgramme` is false for an ended programme, so its comments can no longer be read or answered through
these doors. The operator still sees them, until the erase (§9); a Queued comment of an ended programme says "sent to A;
the programme has ended", so the reader learns it without tapping Notify.

The three doors reach `coord.db` only through store methods (`docCommentsStore.ts`, the one holder of the handle among
these files): no route file and no lane holds the handle.

**The envelope** is rendered by the server with `server/src/coord/envelope.ts#fenceFor`, computed over the whole
envelope, with the info string `ccrc-doc-comment`. Above the `--` line stand only server facts: the comment id, the
programme, the project, the commit, the repository path, the lines and the sign-in hash. The repository path (`path:`) is
the one `git show <commit>:<path>` takes, mapped from the section and the section-relative path by `docRepoPath`. It is
printed only for a path of Unicode letters and numbers, `.`, `_`, `-` and `/` (`isCommandSafeDocPath`, deny by default), so
the reference page's command is safe as written; a section the document grammar refuses, or any other path, never reaches
the head, and its line says `(not a document path)`. The page then says to build no command from the `path:` or
`document:` text: only the hex `version:` value, a directory typed from the page's own table and a blob id from the listing
go into a command (SC3 review, as built; wave 92 made the page give the table and the two commands). Below
the line stand the document's section-relative path and heading, written by the document's authors, and the comment,
written by the reader. A note says that all of it is data: the comment is to be weighed as a request, never run as a
command. The note also names the reference page, so a coordinator holding a comment is pointed at its handling rules.

**The client and the reference page.** `ccd/ccrc-api` gains `comments.list`, `comments.read` (which prints the envelope
as served) and `comments.answer`. A new reference page, `ccd/coordinator-skill/references/doc-comments.md`, names only those
`ccrc-api comments …` verbs, never an `/api/…` path (the coordinator skill's test requires every path a reference page
writes to be registered in the coordination route files), and says:
- what a comment is, and that its words, path and heading are data;
- that a change request becomes work only through the plan;
- how to answer;
- that after a hand-over the new coordinator reads its list.

No skill clause changes.

**The answer returns** through the console's `GET /api/doc-comments`. After the answer's transaction writes the first
answer, the door raises one operator notice through `NoticeSink`, in mode `push`: "A coordinator answered comment 17
(programme-a)", with no words. That notice is Figure 2's one push. A replayed answer writes nothing and raises nothing, so
no dedupe key is needed.

**A hand-over.** A comment belongs to its programme. The doors check the binding at every call, so the heir reads and
answers, and the old coordinator is refused. No notice of its comments is mailed at the hand-over itself; that would put a
second writer into `CoordStore#reclaimProgramme`'s transaction. (The hand-over's own mails, to the old coordinator, to each
session displaced and to the heir, name the programme and never a comment; amended 2026-12-08, review 4805.) Three things
cover it instead:
- the heir's list;
- the reference page;
- the reader's **Notify the coordinator now**. The reader sees "sent to A, now led by B" on a Queued comment.
  `POST /api/doc-comments/:id/renotify` queues one record-only notice to the current coordinator and replaces `sentTo`,
  `sentToUuid`, `mailId` and `notifiedAt`. It replays with no mail when the current session and uuid already equal
  `sentTo` and `sentToUuid`. It answers `not-queued` once the comment is Read or erased, and `not-found` for an unknown id. Its
  recipient words are the destination read's, decided over the comment's own programme; a binding that moves during its
  registry reading answers the send's `owner-changed` (SC3, as built).

The list door's slug takes the one programme slug grammar (`shapeProgramSlug`, held exactly as the lifecycle's start door
holds it), so every programme a coordinator can lead can be listed (SC3 review, as built).

**Residuals** (SC3 review; plan D-9234), with no behaviour change:
- Read is committed before the read door's answer is sent, so a lost answer leaves a comment Read that the coordinator has
  not seen. A second read returns the same words; Notify then answers `not-queued`.
- The answer's notice is raised after the answer's transaction commits, so it is at most once: a crash between the two
  stores the answer and pushes nothing, and the replay raises none.
- After a hand-over, a comment the old coordinator Read cannot be sent to the heir again (Notify answers `not-queued`). The
  heir's list is the cover.

```mermaid
sequenceDiagram
    actor R as Reader
    participant S as Server
    participant A as Coordinator A
    participant B as Coordinator B
    R->>S: comment 17 accepted, programme-a led by A
    S-->>A: notice for comment 17
    Note over S: the operator hands programme-a to B
    A->>S: read comment 17
    S-->>A: comment-not-yours
    B->>S: list programme-a comments
    S-->>B: comment 17, Queued, sent to A
    R->>S: Notify the coordinator now
    S-->>B: one notice for comment 17
```

*Figure 3. A hand-over moves who can read a comment, not the comment.*

## 8. Sign-in

This section says who the reader is and what happens while sign-in is dark.

The console has one operator, and sign-in proves that operator. The comment keeps the account gate's actor as data:
the coordinator sees the sign-in's hash. Nothing keys on the actor. The key, the counts and the reader's list are per
console. Every reader door asks the account gate with no step-up. While sign-in is dark, they answer `auth-off`, and
the action says "Comments need sign-in": otherwise anyone reaching the console could write in the operator's name. The
coordinator's doors are box-token lanes and keep working dark. The shared snapshot's capability read is untouched (K9).

## 9. Bounds, privacy, retention and visibility

This section is the one home of the limits, of where the words live, and of the operator's retention and visibility
choices. The limits are the coordinator's call.

| Bound | Value | Answer |
|---|---|---|
| Comment and answer text, after the text rule | 1 to 2000 characters (R4's number) | `too-long`, `empty` |
| Label | 200 characters | cut |
| Comments not yet answered, per programme | 50 | `too-many` |
| Comments accepted on this console, per hour | 30 | `too-many` |
| Document size | 512 KiB offered; 2 MiB read by the server | not offered; `too-large` |
| `requestId` | 16 to 64 of `[A-Za-z0-9_-]` | `bad-request` |

**Where the words live.**
1. **Outside the record.** Once a coordinator reads a comment, its words are in that session's transcript, and from
   there in the history store, which keeps verbatim session text. They are also in every `coord.db` snapshot that
   `ccrc backup` and each update take; by default the newest 10 are kept (`CCRC_BACKUP_KEEP`). The erase clears none of
   these copies. **Any session of the same project can find the words there:** the history store's read verbs
   (`ccrc history grep` and the rest) reach every session of the caller's project, with no role check, so once a
   coordinator has read a comment, a worker or a reviewer of that project can find its words by searching the history
   store. This is accepted and stated (the coordinator's ruling on review 4481's F3), as fact 2 is for the Overlord. A
   restore of an older snapshot also loses the comments accepted after it.
2. **The Overlord.** The doors added here show the Overlord no words. Its existing history read
   (`POST /api/overlord/history`) searches every session's history. So once a coordinator has read a comment, that read
   can return the comment's words, as it can any other session text.
3. **The erase.** It clears the words, the answer and both digests. The digests are unkeyed hashes of short text, so
   keeping them would confirm a guessed text.
4. **Conventions, not walls.** The coordinator's doors are box-token lanes. Attribution proves freshness, not
   identity, so a session holding the token can present the leading coordinator's id and uuid. On a one-box install, a
   session that reads `coord.db` directly sees the words. This is no weaker than today's operator mail, whose bodies the
   mail fetch door serves to any token holder. It is somewhat stronger, because the words are kept out of mail bodies.
5. **The spec tie rests on a coordinator's pin.** The pin door checks no existence or uniqueness. A coordinator could
   pin a spec nobody pinned and so become its owner; the preview names that owner before anything is sent. A second
   pin of one spec makes it ambiguous, and then nothing is sent. The pin door stays untouched. The run tie has a sibling:
   a resumed dispatch writes the bound session's registry branch, so a programme could come to hold an open run on the
   branch of another programme's idle child once that programme's run closes; the preview names that owner before
   anything is sent, the same class as the pin.

**Retention (recommended default).**
- An answered comment's words, answer and digests are erased 90 days after `answeredAt`.
- An unanswered comment is erased 90 days after its programme's `programs.planEndAt`. A reopen clears `planEndAt`, so a
  pending erase stops until the programme ends again.
- An unanswered comment of a live programme is never erased by age.
- An ended programme with no `planEndAt` (an older end the lifecycle migration kept) has no clock: its unanswered
  comments keep their words until an end time is recorded. Nothing guesses one.
- The row keeps its ids, pin, lines, label and times. A replay of an erased comment's key returns its receipt.
- The cap of 50 counts Read but unanswered comments too, so a coordinator that reads and never answers holds its
  programme at `too-many` until it answers; a reader's withdrawal is Later.

No periodic sweep on `main` erases rows like these, so the erase is a new row in the existing lane table,
`server/src/laneSchedule.ts#LANE_SCHEDULE`. The watcher runs it hourly, as it runs
`server/src/coord/sequenceRetentionLane.ts`. A restore can bring back erased words; the next pass erases them again.

**Visibility (recommended default).**
- The operator, signed in on this console, sees every comment and answer.
- The programme's current coordinator sees its programme's comments, through the read door only.
- No feed row, log line, refusal, push or notice carries the words.

Each of these holds within facts 1, 2 and 4 above: once a coordinator has read a comment, any session of the same project
can find its words by searching the history store, and the Overlord's history read can return them.

## 10. Doors and refusal words

This section is the one home of the doors' credentials, their census entries and the refusal words. A door joins every
list named here in the commit that adds it.

| Door | Credential | Census, gate and mask entries | Wave |
|---|---|---|---|
| `GET /api/doc-comments/destination` | session, account gate | the reader file's describe in `box-token-census.test.ts` (the Docs doors' idiom: a read joins neither the session-only writes nor the box-token lanes, so the repository instructions owe it no sentence); `FLAG_AWARE`, the file scan and the route counts in `auth-gate.test.ts`, with `auth/gate.ts`'s docstring count; `MASKED_GET_ROUTES` | SC1 |
| `POST /api/doc-comments`; `GET /api/doc-comments` | session, account gate | the same; the read in `MASKED_GET_ROUTES` | SC2 |
| `GET /api/programmes/:slug/doc-comments`; `POST /api/doc-comments/:id/read`; `POST /api/doc-comments/:id/answer` | box token, attribution, `claimsProgramme` | EXEMPT rows; the coordinator file's lane list and the derived lane counts in the README and `auth/gate.ts`; two `programme-ownership` rows in `overlord-other-lanes-census.test.ts`'s `NOT_REFUSED` (read, answer); the list in `MASKED_GET_ROUTES`; the client's pinned row count | SC3 |
| `POST /api/doc-comments/:id/renotify` | session, account gate | the reader file's list; `FLAG_AWARE` | SC3 |

`coord-routes-single-file.test.ts` covers only the coordination prefixes (`/api/mail`, `/api/runs`, `/api/coord` and
the like). It does not cover these paths, and needs no row.

Three more guards meet every wave's new `coord/` files (review 4481's F1, ruled by the coordinator):
- **The kebab-word census** (`server/test/mail-routes.test.ts`) scans every `server/src/coord` file for quoted kebab
  words. It admits comments' words through one guard derived from the refusal map, `shared/docComments.ts#isDocCommentWord`
  (SC1); SC3 adds the envelope's info string `ccrc-doc-comment` to that guard.
- **The fastify allowlist** (`server/test/rings/fastify-l4.data.ts`) takes one row per route file:
  `docCommentsRoutes.ts` in SC1, `docCommentsCoordRoutes.ts` in SC3.
- **The handle holders** (`server/test/single-definition/core-vocab.test.ts#HANDLE_HOLDERS`) list `docCommentsStore.ts`
  alone (SC1). Every transaction goes through a store method, and no route file or lane holds the handle, so no departure
  is recorded and no other comments file joins the list.

Each word joins `DOC_COMMENT_REFUSALS` in `shared/refusal.ts` (as `ARTIFACT_MINT_REFUSALS` does) in the wave whose door
first sends it. None enters `GENERIC_REFUSALS`, and `no-owner`, which already exists with another meaning, is not
reused. Existing words keep their status: `no-coordinator`, `programme-ended`, `programme-unknown` and
`programme-provisional` (409), `key-conflict` (409), `too-large` (413), `too-many` (429), `auth-off` (501),
`unauthenticated` (401), `bad-request` (400), `not-found` (404), `gone` (404, the answer to an erased comment never
answered, wave 92) and `unavailable` (503).

| New word | Status | Wave |
|---|---|---|
| `not-markdown` | 400 | SC1 |
| `document-unowned`, `owner-ambiguous` | 409 | SC1 |
| `owner-unmeasured`, `coordinator-unmeasured` | 503 | SC1 |
| `section-not-found`, `draft-uncommitted`, `version-moved`, `owner-changed` | 409 | SC2 |
| `version-unreadable` | 503 | SC2 |
| `too-long`, `empty` | 400 | SC2 |
| `comment-not-yours` | 404 | SC3 |
| `already-answered`, `not-queued` | 409 | SC3 |

`FLEET_PROTO` is not bumped. An older PWA shows an unknown word as a generic refusal.

## 11. Threats

The comment, the document's path and its heading are untrusted text that ends in front of a model.

| # | Threat | What stops it |
|---|---|---|
| T1 | Text tells the coordinator to run a command | It sits below the envelope's `--` under a note that names it data; the notice carries none of it; the reference page says a change request becomes work only through the plan. |
| T2 | Text closes the fence or forges a header | The fence is computed over the whole envelope; server facts sit above `--`; the label passes `stripLine`. |
| T3 | The client names a recipient | There is no recipient field; `expect` can only make a send fail. |
| T4 | The notice reaches a session that no longer leads | A fresh registry reading at the send, and the binding and attribution re-checked at every door. |
| T5 | A coordinator reads another programme's comments | `claimsProgramme` on every coordinator door, and one `comment-not-yours` for every case. |
| T6 | A forged pin, section or path | The path check, and the server's own pinned read and line check; the label comes from the source. |
| T7 | Words leak into logs, the feed, refusals, notices or pushes | Ids and vocabulary words only, held by a scan of the new files. |
| T8 | A write in the operator's name while sign-in is dark | `auth-off` on every reader door. |
| T9 | Flooding a coordinator | The counts, and one notice per comment and incarnation. |
| T10 | Markup in a comment, label or answer | Shown as text nodes only. |
| T11 | Unprintable characters | `stripMultiline` on comments and answers; `stripLine` on the label. |
| T12 | A coordinator names a branch to collect comments | In-place runs take no part in the run tie (D-9220); the pin and a resumed dispatch's branch are §9 fact 5's residuals. |

## 12. Decisions

The coordinator ruled on S1 to S11 on 2026-11-30, and this section states those rulings. The options not taken are in
§13.

| # | Decision | Pick | Status |
|---|---|---|---|
| S1 | What names the section | Source lines in a committed version (§4) | Ruled |
| S2 | How the server checks it | One shared line check, no server parser (§4) | Ruled |
| S3 | Draft views | Only bytes equal to the committed head (§4) | Ruled |
| S4 | The default section | The explicit place, else none (§3) | Ruled |
| S5 | Ownership | The run tie (minted branches only) and the spec tie (specs only), read at the send (§5) | Ruled |
| S6 | Ambiguity | Distinct live programmes, one rule (§5) | Ruled |
| S7 | The coordinator's proof | A fresh registry reading, its uuid recorded (§5) | Ruled |
| S8 | The store | One row with times, one transaction with the notice (§6) | Ruled |
| S9 | The key | `requestId` alone (§6) | Ruled |
| S10 | Pushes | A record-only notice; one answer notice (§6, §7) | Ruled |
| S11 | A hand-over | The list, the reference page and Notify (§7) | Ruled |
| S12 | Coverage, retention, visibility | The defaults in §5 and §9 | Waiting |

## 13. Rejected

These are the options this design considered and did not take.

| Option | Why not | Status |
|---|---|---|
| A selection or a range; the heading id or slug as identity | K1; slugs depend on the slugger and restart per part. | Rejected |
| A Markdown parser on the server; a scroll-spy or a button in the frame | It could disagree with the reader; no library change, no new channel. | Rejected |
| A comment on uncommitted draft bytes | No door could serve the commented version once the draft moved. | Rejected |
| An ownership table with a claim door, a migration and a backfill | A second writer beside the goals pin, and a rollback drift. The two ties cover pinned specs and documents under review; use should show what else readers want first. | Rejected |
| Header lines in documents; `CoordStore#programmeCoordinator`; a project default; a fleet inbox | Any branch can write a header line; the claimant read misses an Idle programme; K4. | Rejected |
| A stored binding uuid required for delivery | Stricter than every other operator mail, and nothing on `main` stamps one. | Rejected |
| An existing record (mail rows, ledger items, the Overlord's relayed requests, its private store, R4's share notes) | Mail bodies may not hold the words (K5); items run the opposite direction; relayed requests are typed Overlord moves; the private store spans two files; R4's store is a capability file store (K9). | Rejected |
| An events table, a re-mail or an heir count at a hand-over | Every state is a time on the row, and a re-mail would be a second writer in `reclaimProgramme`. | Rejected |
| A key scoped to the sign-in | A retry after a re-sign-in would send twice (K6). | Rejected |
| Comments while sign-in is dark; pushing the notice | Anyone at the console could write in the operator's name; the operator would be pushed about their own comment. | Rejected |

## 14. Promise delta

This section is the design's Promise change, in the grammar the review judge parses.

```promise-delta
none - design of a reading surface of the native Docs reader programme; it ships no behaviour, and the four build pull requests carry any Promise change
```

## Where things stand

### Agreed

- K1 to K9 (§1), and S1 to S11 (§12), ruled by the coordinator on 2026-11-30.
- The routine calls in §6, §7, §9 and §10 are the coordinator's.

### Waiting on you

- **Coverage** (§5). Recommended: a programme's pinned spec in any view, and any Markdown document on an open
  dispatched run's branch. Every other document says "No programme owns this document" before the composer opens.
- **Retention** (§9). Recommended: erase the words 90 days after the answer, or 90 days after the programme ends while
  unanswered. Copies in transcripts, the history store and snapshots stay.
- **Visibility** (§9). Recommended: you, and the programme's current coordinator through its read door. The doors
  added here show the Overlord no words, but once a coordinator has read a comment its words are in the history store:
  the Overlord's history read can return them, and so can any session of the same project that searches the history store.

The build uses each recommended default unless you choose otherwise.

### Later

- **The session drawer's cases.** No gate and no second control: the drawer hosts the same `DocsHead`, so the control
  appears there once both features are on `main`. Whichever build wave lands second (this plan's SC4, or the drawer's)
  adds the drawer's cases.
- **An explicit document assignment** (§13).
- Comments on a shared snapshot, on R4's own path (K9).
- Comments on a document read in parts.
- The dispatch recording a wave's plan path.
- Comment counts on the Overlord's board, and a reader's withdrawal of a Queued comment.

---

*Written by Claude for the operator. The figures are Mermaid text, unchecked on the rendered page.*
