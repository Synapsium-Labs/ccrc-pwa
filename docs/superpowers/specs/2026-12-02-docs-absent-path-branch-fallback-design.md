# Docs links that open on the branch that has the page

**Spec** · 2026-12-02 · Status: Agreed · Owner: native Docs reader programme, wave 88 · Linear: none · Related:
`docs/superpowers/plans/2026-12-02-docs-absent-path-branch-fallback.md`,
`docs/superpowers/specs/2026-10-01-native-docs-reader-design.md`,
`docs/superpowers/specs/2026-11-18-native-docs-parity-design.md`

## In short

A Docs reader link to a document now opens it if any branch of its project has it, and the page says where it was
found. There are two failures today. A link with no ref opens the default branch, where a spec that is still a
draft on a branch does not exist yet, so the reader shows "Not in this listing". A link with a branch ref fails with
`unresolved-ref` once that branch is merged and deleted.

The cure is one new bounded read, `ccd docs-where`, behind its own capability token. It answers which branches carry
one path and whether the default branch does. One pure policy in the reader decides from that answer:

- open the page from the best branch, replacing the history entry, with a banner and the other branches;
- or, for a gone branch, open it on the default branch, or on the branch that has it, with a banner saying the old
  branch is gone;
- or show today's not-found page, plus one line when the lookup could not be completed.

A link takes one redirect at most. Item, chat and ledger links do not change. The coordinator accepted the design on
2026-12-02 with seven conditions, which are written in below, and ruled E11, where the argv's exact shape is enforced
(§2.1).

## 1. Context: the two failures, measured

Every Docs link to a repository path is built by `pwa/src/docs/docsLinks.ts#docHref`, and the ledgers call it through
`pwa/src/ledgers/ledgerLinks.ts#linkRuns`. It builds the address with no ref (sourced), so the page opens the project's
default view: origin's HEAD, then `main`, then `master`.

| Failure | Where the reader decides it today | What the person sees |
|---|---|---|
| A path on the default view that is not in its listing | The tree loads, the page is not a leaf of it, and `DocsTreeView`'s missing page renders (`pwa/src/screens/DocsScreen.tsx`'s body arm, `pwa/src/docs/DocsTreeView.tsx`) | "Not in this listing at {short}." |
| A bare branch ref whose branch is gone | ccd's `resolve_bare` answers `unresolved-ref {tried}`, and `DocsFailureView` renders it | "No branch by that name was found." |

The only fallback today is `docsLinks.ts#docsDefaultBranchFallback`. It fires only for a branch that the Docs settings
configure as a project's default. `docsResolvedRefLocation` follows only a tag or a commit that ccd resolved under the
same name.

Reading a branch's listing means one `ccd docs-tree --ref <b>` for that branch. No read today lists branches.
Asking `docs-tree` for each branch would cost one listing per branch, which is too many on a repository like this one.

**Cost, measured** on this repository's own clone on 2026-12-02, under a load average of about 12 on 16 cores:

| Read | Refs | Time |
|---|---|---|
| `for-each-ref refs/heads refs/remotes/origin`, sorted by committer date | 1,422 (1,001 local, 421 origin) | 26 ms |
| The same list piped into one `cat-file --batch-check` of `<tip>:<path>` | 1,422 probes | 32 to 41 ms |
| `log -1 --format=%ct <ref> -- <path>`, the newest commit that touched the path | 20 refs | 102 ms in all |
| The same `log -1` for the oldest spec in the repository | 1 ref, the full 4,388-commit history | 13 ms |

Both failures are reproduced in a fixture and pinned on `main` by this wave's characterization cases:
`server/test/ccd-docs-absent-path-today.test.ts` and `pwa/test/docs-absent-path-today.test.tsx`.

### 1.1 Acceptance cases

The build is accepted when each case below holds end to end. A1 is the case the operator met, in neutral words.

| # | Given | Expected after this wave |
|---|---|---|
| A1 | A Waiting on you item of another programme, whose step names a spec path in its home project `project-a`, which is not the console's own repository. The link opens that project's default view. The spec is absent at origin's `main` and present on exactly one workspace branch, `ws/a`, both locally and at origin. | The reader opens the spec from `ws/a` with the banner. `ws/a` counts once, not twice, and is served from the side the ref view serves. |
| A2 | The same spec on `ws/a` and `ws/b`; `ws/b` touched it last | `ws/b` opens; the banner links `ws/a` |
| A3 | A link at `?ref=ws/a` after `ws/a` was merged and deleted | The default view opens with "the branch is gone" |
| A4 | A fleet box without `docs-where-v1` | Today's not found, plus the line that other branches could not be checked |
| A5 | A link at `?ref=ws/a` after `ws/a` was deleted unmerged, while `ws/b` has the spec and the default branch does not | One redirect to `ws/b`, with a sentence saying `ws/a` is gone and the page is shown from `ws/b` |
| A6 | An outside folder's page, and a project that is not a git repository | No lookup is asked |

## 2. Design

The fix has three parts, each extending an owner that already exists:

- **ccd** gets a read verb beside `docs-tree`.
- **The server** gets a read route, with the docs lane's flight, lane booking and a micro-cache beside the index's.
- **The reader** gets a pure decision beside `docsDefaultBranchFallback`, which it replaces. `DocsScreen`'s existing
  redirect applies the decision.

```mermaid
flowchart TD
  A["Docs page at a path"] --> B{"Default view, and the path<br/>is missing from its listing?"}
  A --> C{"Bare branch ref,<br/>answered unresolved-ref<br/>with no tag or commit hint?"}
  B -- "yes" --> W["GET /api/docs/project/where<br/>section and path"]
  C -- "yes" --> W
  B -- "no" --> N["Page as today"]
  C -- "no" --> N
  W --> G{"Server: box lists<br/>docs-where-v1?"}
  G -- "no" --> U["unsupported"]
  G -- "yes" --> F["Flight, lane, 30 s cache"]
  F --> X["ccd docs-where: one for-each-ref,<br/>one cat-file batch (a second only when the refs are cut and a side lies past the cut),<br/>at most 8 log -1 reads"]
  X --> P{"Reader policy"}
  U --> P
  P -- "case 1: a branch carries it" --> O1["Replace the address with ?ref=best<br/>banner: not on the default branch yet,<br/>shown from best; also on: others"]
  P -- "case 2: the default branch carries it" --> O2["Replace the address with the default view<br/>banner: the branch is gone,<br/>the page is now on the default branch"]
  P -- "case 2: only another branch carries it" --> O5["Replace the address with ?ref=best<br/>banner: the branch is gone,<br/>shown from best"]
  P -- "none carries it, all checked" --> O3["Today's not found"]
  P -- "unmeasured or bounded" --> O4["Today's not found, plus one line:<br/>other branches could not be checked"]
```
*Figure 1. The lookup. The reader asks only in the two failure states. The server sends the verb only to a fleet box
that lists the capability token. The reader's policy reaches one of five outcomes. The three that open a page replace
the address, and the page they open is final.*

### 2.1 The ccd read: `docs-where`

`ccd docs-where --project P --section S --path X` has exactly 6 tokens in that order, as `docs-log`'s argv has. It runs
in the Docs helper under its own deadline. It finds the project through the helper's own discovery, as `docs-tree`
does, so it works for every project the reader serves, not only this repository (A1). It takes only a section of the six and a path the section grammar admits (amended 2026-12-03, native Docs reader wave 94: a section of `DOC_SECTIONS`, seven once `programs` ships; see `docs/superpowers/specs/2026-12-03-docs-programme-documents-design.md`),
and the helper passes that path as a value, never as a pathspec. It writes nothing.

1. **Refs.** One `for-each-ref --sort=-committerdate` over `refs/heads/*` and `refs/remotes/origin/*`. `origin/HEAD` and
   any ref that does not peel to a commit are left out, and so is any name outside the bare-ref grammar (`valid_bare_ref`;
   counted as `unaddressable`). The newest `DOCS_WHERE_MAX_REFS` tips are checked. When that cuts the refs, a name
   with a checked side still takes its other side from every ref. At most one more batch reads those sides, and, for a name
   `origin/<rest>` with no local branch of that whole name, origin's branch `<rest>`, which the ref view serves for it; when
   every such side is already among the checked refs the list is empty and no second batch is made (amended 2026-12-08,
   review 4762 F1).
   That batch runs after step 4, once the candidates are grouped by name (step 5) and before any row is chosen, so never when
   the default carries the path (§5).
2. **The default branch first.** The verb resolves the default view with `resolve_default`, the same chain as a ref-less
   `docs-tree`. When no default resolves, `default` is null and the verb does not fail.
3. **Carriers.** One `cat-file --batch-check='%(objectmode) %(objecttype)'` reads `<commit>:<section dir>/<path>` for
   the default view's commit and for every checked tip. The path reaches git only as text in that batch input, never as
   an argument. A ref carries the path only when the object is a blob with mode `100644` or `100755`, which is what the
   ref view lists and opens. A symlink (`120000`) is a blob to the batch, but the ref view refuses it, so it never
   carries. The mode atom was measured on git 2.53. A git that refuses the atom fails the batch, so the answer is
   `git-failed`, which reads as unmeasured and never as absent.
4. **When the default carries, stop.** If the default view's commit carries the path, carriers are not computed: the
   answer is `carriers: null` with `skipped: 'default-carries'`. That is never an empty list, which would read as
   measured. On this repository, a path that every branch carries is the worst case: 768 of 1,422 tips carry an old
   spec. Case 2 needs only the default's answer then.
5. **One row per name.** A local branch and its origin branch share a name and are one candidate (A1). The row keeps
   the side that `resolve_bare` would serve: the only side, or, when both exist and differ, the newer by the same
   `relation_of` rule. Candidates are taken in tip order until `DOCS_WHERE_MAX_LISTED` rows hold. Each two-sided name
   whose sides differ costs one ancestry check, and at most `DOCS_WHERE_MAX_SIDES` are made; past that, `bounded` is
   true. When an ancestry check is not measured (a shallow repository, the check's soft bound passed, a git failure, or
   the helper's deadline spent), the answer is `bounded` true, counted in `counts.unmeasured`. In a shallow repository
   the ref view cannot compare either and serves the local side, so the row keeps that side. In any other repository the
   ref view compares again under its own deadline and may serve origin's side, so the name is listed only when both
   sides carry the path: either side it serves then opens. A name `origin/<rest>` with no local branch of that whole name is
   served as the ref view serves it: origin's branch `<rest>`, when that peels to a commit. A name whose served side does
   not carry the path is dropped. So every listed name, opened as `?ref=<name>`, serves a commit that has the path and
   that the ref view opens, as long as the ref view's own comparison measures what the lookup's did; the one exception is
   recorded under §5's refs row. An empty list after an unmeasured check reads as unmeasured, never as absent.
6. **Last touch.** For the newest `DOCS_WHERE_MAX_TOUCH` listed rows by tip, one `log -1 --format=%ct <commit>` of the
   path. The verb runs it with git's literal pathspecs (`--literal-pathspecs`, so `*` or `:(` match only themselves),
   after `--`. A row left unread has `touched: null`. When the helper's deadline is spent during this step, the
   remaining rows have `touched: null` and the answer is still ok, with `bounded` true.
7. **Order.** Rows are sorted by `touched` (newest first, null last), then by tip time (newest first), then by name.

The answer (L0, `shared/docs.ts`) is one JSON line, as every docs verb answers:

| Field | Meaning |
|---|---|
| `project`, `section`, `path` | The ask, echoed; the server checks that they match |
| `default` | `{served, commit, carries}`, or null when no default branch resolves |
| `carriers` | `[{name, served, commit, tip, touched}]`, best first, at most 12; `tip` and `touched` are Unix seconds, `touched` may be null. Null exactly when `skipped` is set |
| `skipped` | `'default-carries'` when step 4 stopped, else null |
| `counts` | `{refs, checked, unaddressable, sides, touched, unmeasured}`: the refs found, the tips probed, the names dropped by the grammar, the ancestry checks and last-touch reads made, and the ancestry checks not measured. `unmeasured` is additive: an older ccd omits it, and the server reads absence as none |
| `shallow` | True when the repository is shallow, so no ancestry check can be measured. Additive, like `unmeasured` |
| `bounded` | True when any bound cut something: `checked < refs`, the ancestry cap, an ancestry check not measured, a candidate past the 12th left unexamined, or a last-touch read that was not made |

Failures use the docs words that already exist, with no new word and no changed meaning:

- the grammar words (`bad-project`, `bad-section`, `bad-path`);
- discovery (`unknown-project` and its family);
- `git-failed` and `git-timeout` when step 1, 2 or 3 cannot complete, and `too-many-entries` when step 3's answer passes
  the helper's output cap;
- the server's own gate words (`caps-unknown`, `unsupported`, `docs-busy`, the link words).

**The argv boundary.** The same must-refuse set is pinned at each layer that sees the argv:
- a seventh token;
- a flag in place of a value;
- a value beginning with a dash;
- an empty value;
- a path holding a newline;
- a `--ref` or `--commit` flag.

The server refuses each at its parse, and `CCD_ARGV.docsWhere` takes only values L1 admitted. ccd refuses each with
its usage refusal or `bad-*` word before any git call. The shared path grammar refuses an empty path and every control
character, a newline among them, but it admits a leading dash, since a file may be named `-x.md`. So `docs-where` alone
adds that refusal, at the server's parse and in ccd. The limit: a document whose path begins with a dash is never
looked up, and its link stays at today's not found.

The agent's exec whitelist is prefix data. Every docs row there is the verb and its one flag (`['docs-log',
'--project']`), enrolled in `REQUIRED_VERB_FLAG`, and leaves the values to ccd and the server. `docs-where` gets a row of
that shape, and the agent's tests pin that a bare verb or a wrong flag is refused. The coordinator ruled this way
(E11). The three value layers therefore carry the boundary alone, and two things are pinned there:
- ccd reads the six tokens by position and refuses any other shape before discovery. A value that begins with a dash
  can never be taken for an option by ccd or by git.
- `CCD_ARGV.docsWhere` is the only way the server makes this argv. Its case shows it cannot emit a seventh token or a
  value outside the grammar.

### 2.2 The server read

`GET /api/docs/:project/where?section=<s>&path=<p>` is a read on the docs plugin's own instance, registered beside
`/tree` and `/history`. It is session-gated like every docs read and takes no box token.

- **Parse in L1.** `parseDocsApiQuery('where', …)` admits exactly `section` and `path`, under the same grammar as the
  file route. Any other key, `ref` or `at` among them, is `bad-request` before any read.
- **Gate.** `readDocs` adds a `docs-where` arm. It is asked through `ccdCan`'s new `docsWhere` row, whose token is
  `docs-where-v1` and which refuses on no evidence. A section that came with `DOCS_SECTIONS_CAP` keeps its own gate, as
  in `docs-log`.
- **Flight, lane, cache.** The read joins one flight keyed by (node, project, section, path, the project's current
  generation). The flight books a listing-sized job on the node's read lane. A believed answer fills a micro-cache in
  `cache.ts`, beside the index micro-cache: `DOCS_WHERE_CACHE_MS = 30000` and at most `DOCS_WHERE_CACHE_ENTRIES = 256`
  entries, least recently used out first. The generation is part of the key, so a Refresh or a Fetch from origin,
  which bump it, retire every cached answer of the project at once. A failure is never cached, and neither is an answer
  with an ancestry check not measured (`counts.unmeasured` above zero), so the line's Retry asks ccd again.
- **Believe in L3.** `ccdsource.ts` holds the line to the ask it echoes, each name to the bare grammar (again, on the
  server), each `served` to one of the ref view's three arms for the name (its local branch, its origin branch, or, for
  `origin/<rest>` with no local branch of that whole name, the origin branch of the rest), each commit to the sha
  grammar, and an answer that counts an unmeasured comparison to `bounded`. Anything else is the adapter's `schema`
  failure, never a partial answer.

### 2.3 The reader's decision and act

The decision is a new pure module, `pwa/src/docs/branchFallback.ts` (L1). It replaces `docsDefaultBranchFallback` and
takes that function's arm whole, so the configured-default case keeps its exact behaviour and precedence. It answers one
of four things:

| Answer | When |
|---|---|
| `ask` | **Case 1:** a path page at the default view (`ref` null, no `at`, not `view=committed`), its tree `ok` and the page missing from it. **Case 2:** a path page at a bare ref, the tree `unresolved-ref` with no `resolved` and no `hint`, and not the configured default. In both, never on a page the address reached by a fallback (below). |
| `open` | Case 1 with at least one carrier: the best one. Case 2 with `default.carries`: the default view. Case 2 when the default lacks the path and a carrier exists: that carrier, in one redirect. |
| `line` | No page to open and the lookup did not measure everything: an `unsupported` box, any other failure, or an ok answer with `bounded` true. Also (wave 90) on the page a fallback landed on in this visit, when its listing loaded and lacks the page: the landed line below. |
| `none` | Everything else, which is today's view unchanged. That includes case 2 when nothing carries the path, and case 1 when the answer says the default carries it (a listing older than the lookup, which Refresh cures). |

**Where the lookup is never asked** (condition 5). The policy takes only a project's path page:
- an outside folder's page is `FolderPage`'s and never reaches it;
- a project that is not a git repository answers its tree with `not-a-git-repo`, which is neither ok nor
  `unresolved-ref`;
- a listing page (a project, a section or a directory) is not missing;
- a page whose tree is loading, or failed for any other reason, matches no arm.

One pinned case each covers the outside folder and the non-git project.

`DocsScreen` (L4) acts on that answer:

- **On `ask`,** the visit asks once per page key. A failed ask is not retried until the person taps Retry on the line.
- **On `open`,** the redirect goes through the existing `refRedirect` arm, so precedence, history replacement, fragment
  hand-over and place hand-over are the code that already does them.
- **On `line`,** the line renders under today's not-found body or failure view.

The banner is the redirect note, which already lives on the target address until the person leaves it. It grows one
optional field, the list of other carriers. Case 1's text: "This page is not on the default branch yet. Shown from
{branch}." When there are other carriers it adds "Also on:" and a link for each of them. Case 2's text: "Branch
{branch} is no longer in the repository. This page is now on the default branch." Case 2 to a carrier says both:
"Branch {gone} is no longer in the repository, and this page is not on the default branch. Shown from {branch}." It
also lists the others.

Every branch name is drawn as text. Each one becomes an address only through `parseDocsRef` and `docsLocation` (the
bare-ref rule), and a name that fails the rule is shown without a link.

**One redirect, never two.** A fallback's note records the address it was written for. The policy never asks on an
address the current note says a fallback reached. So the page a fallback lands on is final, even when its listing
disagrees with the lookup because the branch moved in between. A ref view that cannot serve the path shows that view's
own not-found or failure, and nothing asks again.

**The landed line** (amended by wave 90). The term names all three lines below, the configured-default one, which carries no
Retry, among them (amended 2026-12-08, review 4762 F4). The note keeps which fallback wrote it, and the decision reads that
back on the page it landed on. When that page's listing loaded and lacks the page, the not found gets one line, and never a
second redirect or a second ask:
- a branch the lookup chose: "This page was found on branch {branch}, but this read of that branch does not have it.
  The branch may have moved." with Retry;
- the default view the lookup chose for a gone branch: "This page was found on the default branch, but this read of it
  does not have it." with Retry;
- the default view the configured-default fallback reached (that arm never asks the lookup): "Other branches were not
  checked: the configured default branch {branch} is gone, and this view already fell back to the repository's default
  branch." with no Retry. That fallback lands only on the default view, so its note on a ref view says nothing.

Retry reads the same address's listing again; it asks no lookup and moves nothing, and a second miss shows the same line
again. Only a landing of this visit says it: a ref view opened by hand, or a reload that lost the note, reads as today's
plain not found. A landing whose listing failed keeps its own failure view. Pinned cases cover:
- each of the three `open` arms;
- a landing page whose listing lacks the path;
- Back, which passes over the redirect because the redirect replaced the history entry.

## 3. Which branch to open

When several branches carry the path, the reader opens the one whose newest commit touching the path is newest. The
operator leaned this way. It is affordable within the bound.

- **Cost.** One `log -1` takes 5 to 13 ms here, so 8 of them cost at most about 100 ms (measured, §1). The probe over
  all 1,422 refs costs 40 ms.
- **Why 8 is enough.** A commit that touched the path is an ancestor of every tip that carries it, so its committer
  date is no later than that tip's (allowing for clock skew between machines). Last touch is read for the 8 carriers
  with the newest tips. When the best last touch found is at least as new as the 8th tip, no unread carrier can beat it,
  and the choice is exact.
- **Otherwise,** and on a deadline, the order falls back to tip time, and `bounded` says so. The page still opens; the
  banner lists the others, so a person can move to another branch in one tap.

## 4. The address

When the reader opens a page from another branch, it moves to that branch's `?ref=<name>` address by replacing the
history entry. The address then names what is shown, a copied or shared link carries the ref, and Back does not return
to the failing address. The page's head already names the served ref on every ref view (`DocsHead`'s served-ref text),
so a page shown from a branch never looks like the default branch's. This holds even after a reload drops the
banner.

## 5. Bounds

| Bound | Value | What the person sees at the bound |
|---|---|---|
| Refs checked (`DOCS_WHERE_MAX_REFS`) | 4,000, newest tips first (this repository: 1,422) | Not found, plus "Docs checked the newest {checked} of the repository's {refs} branch refs (a branch both here and on origin counts twice)." The numbers count refs, so a branch with a local and an origin copy is two of them. When the refs are cut, a name with a checked side takes both its sides from every ref, as the ref view does, and at most one more `cat-file` batch (none when every such side is already among the checked refs), inside the same deadline and failing as the first does, reads whether the sides past the cut carry the path: those of every candidate, not only of the names it lists, and for a name `origin/<rest>` with no local branch, origin's branch `<rest>`, which the ref view serves; so a listed name opens there too (closed by wave 90; before it, a name's sides came from the checked refs only). Still not checked past the cut: a name with no checked side, which is never listed. A second accepted window, for any number of refs (amended by wave 90): the lookup measures a name as behind and lists origin's side, then the ref view's own comparison runs out under its own bound and serves the local side, which lacks the page. It needs two comparisons of one pair to disagree across a 2 s bound. The landed line then says the lookup named that branch and offers Retry, which reads the same ref view again (§2.3) |
| The probe, worst case measured | A path 768 of the 1,422 tips carry: 35 ms (a path one tip carries: 40 ms) | Nothing |
| Default carries (step 4) | Carriers not computed: `carriers: null`, `skipped: 'default-carries'` | Case 2 opens the default view. Case 1 shows today's view, whose Refresh re-lists |
| Ancestry checks (`DOCS_WHERE_MAX_SIDES`) | 16, in tip order, only for two-sided names whose sides differ. Here 39 names have two sides and 9 differ: 220 ms for all 9 | Past 16: the answer is `bounded`. Rows already held still open; with none held, the line |
| Ancestry not measured (`counts.unmeasured`, `shallow`) | A shallow repository, the check's 2 s soft bound, a git failure, or the spent deadline | The answer is `bounded`. Shallow: the name keeps its local side, as the ref view serves it there. Otherwise: the name is listed only when both sides carry the path. Rows already held still open; with none held, the line says why. Shallow: "Other branches could not all be checked: the repository's history is shallow, so Docs cannot compare a branch's two copies, and trying again will not help." with no Retry. Otherwise: "Other branches could not all be checked: comparing a branch's two copies did not finish in time." with Retry |
| Last-touch reads (`DOCS_WHERE_MAX_TOUCH`) | 8 | Nothing changes; the order uses tip time past the 8th |
| Carriers listed (`DOCS_WHERE_MAX_LISTED`) | 12 | "Also on:" lists the other 11, then "Docs lists at most 12 branches." The lookup stops at 12 and never counts the rest, so no number can be told (D-9270) |
| Helper deadline (`HELPER_DEADLINE_S['docs-where']`) | 8 s; a single git call 5 s | During steps 1 to 3: `git-timeout`, then the unmeasured line with Retry. During step 5: an ancestry check not made is unmeasured, and the answer is `bounded` (the row below). During step 6: the order falls back to tip time |
| Server micro-cache | 30 s, 256 entries, keyed with the generation. An answer with an ancestry check not measured is not kept, so Retry asks ccd again | Refresh or Fetch from origin clears it |
| Read lane | One listing-sized job, behind the lane's existing queue bound | `docs-busy`, then the unmeasured line with Retry |
| Reader asks | Once per page key; again only on Retry | None |

**Absent stays distinct from unmeasured.** Today's not-found page appears with no extra line only when the lookup
answered ok, unbounded, with no carrier. Every other outcome adds the line: a failure, `unsupported`, `caps-unknown`, a
busy lane, a timeout, or a bounded answer. The line names which of these happened.

## 6. What the lookup reveals

The lookup never shows the reader a document's bytes: it answers refs, commits and times only. Every name it lists,
opened as `?ref=<name>`, serves that path at that commit. The ref view would answer the same for anyone who typed the
name, and its head and history (`docs-log`) already show the commits and their dates.

**Ruled: one thing is new, and it is accepted (E9).** The lookup enumerates the names of the branches that carry one
path, so a reader learns names without having to guess them. The coordinator accepted it on 2026-12-02:
- the read is session-gated like every docs read;
- each name already opens in the ref view;
- the console already shows workspace branches.

It stays bounded to the carriers of one admitted path, and to 12 names.

## 7. Old fleet box and rollout

The capability token `docs-where-v1` gates the lookup. ccd echoes it in `ccd caps` beside `docs-log-v1`, and the agent's
exec whitelist gets a `docs-where` row. The server sends the verb only behind the token. A box whose `ccd caps` lacks the
token answers `unsupported` before any exec. A box whose caps were never measured answers `caps-unknown`. The reader
shows today's not-found page or failure view plus one line. That line follows the reader's standing sentence for an
unsupported box, which names no product: "Other branches could not be checked: the fleet box's ccd predates this
check; roll out a newer release." A server that has no `where` route is a different case, with a different remedy. It has
just served the page, so the standing "predates" sentence would not be true there; its line has a sentence of its
own, which names no product: "Other branches could not be checked: this server is older than this check; update the
server box." It is never the fleet box's line, and it offers no Retry. Any other failure's line is "Other branches could not be checked:" followed by that failure
word's standing sentence.

**The fix reaches people only when the fleet box, and then the server box, run the release that holds it.** The pull
request says so in one line.

**Rollout: fleet box first.** The fleet box gets the ccd verb, the token and the whitelist row. The server box follows
with the route and the reader. The other order is safe, because a new server only ever asks less of an old box, but
until the fleet box moves the line shows. Nothing on the wire changes number: the verb is new, its answer is new, and
`FLEET_PROTO` does not move.

## 8. Decisions

The coordinator ruled E1 to E10 on 2026-12-02 (its go), with seven conditions. The conditions are written into §2.1,
§2.3, §5 and §7, and into the plan. It ruled E11 the same day: option (a).

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| E1 | How to find the branches | (a) the reader asks `docs-tree` per branch; (b) a new ccd read, one batched probe; (c) a search index | (b): one for-each-ref and one cat-file over every ref in 40 ms; (a) is one listing per branch; (c) is a second store | Agreed |
| E2 | Which branch opens | (a) newest last touch; (b) newest tip; (c) the session's branch | (a) within 8 reads, exact under the ancestry argument of §3, falling back to (b); (c) has no session in an item link | Agreed |
| E3 | Open or offer | (a) open the best, with a banner and the others; (b) offer a list on the not-found page | (a): the complaint is that links never open; the banner, the list and the head's served ref keep it honest | Agreed |
| E4 | The address | (a) replace with `?ref=<best>`; (b) push; (c) keep the address and render the branch | (a): the address says what is shown and Back does not loop; (c) makes a copied link wrong | Agreed |
| E5 | Where it is cured | (a) in the reader, for every source; (b) put a ref into each link at its source | (a): item, chat and old links are cured at once; (b) decays again when the branch is deleted | Agreed |
| E6 | Case 2's lookup | (a) the same read, which carries `default`; (b) the reader loads the default view's tree | (a): one mechanism and one capability; (b) is a second path to the same fact | Agreed |
| E7 | The banner's home | (a) the redirect note, with an optional list; (b) a new banner in `DocsBanners` from a stored flag | (a): the note already lives on the target address; (b) needs state that a reload loses anyway | Agreed |
| E8 | Server cache | (a) a 30 s micro-cache keyed with the generation, beside the index's; (b) no cache; (c) the listing map | (a): a link opened twice reads once, and Refresh clears it; the listing map keys by commit, not by path | Agreed |
| E9 | Enumerating carrying branch names | (a) accept, bounded to 12 names of carriers; (b) answer only the best name | (a) is §6's argument; (b) loses the list the operator asked for | Agreed |
| E10 | Drafts not yet committed | (a) out of scope: committed refs only; (b) look in worktrees too | (a): a draft is shown only on its own branch's ref view today; the lookup does not widen that | Agreed |
| E11 | Where the six-token argv is enforced | (a) the server's parse and argv builder and ccd, with the agent row as prefix data like every docs row; (b) a value check in the agent's whitelist for this verb alone | (a) keeps the whitelist one mechanism; the must-refuse set is pinned at each layer that sees values. (b) is a second check in the file that guards every exec | Agreed |

## 9. Promise delta

This section is the design's Promise change, in the grammar the review judge parses.

```promise-delta
none - a defect fix in an existing reading surface of the native Docs reader; no Promise capability or scenario changes
```

## Where things stand

**Agreed**
- The cause, measured: an address with no ref opens the default view, where a draft spec is missing; an address with a
  branch ref fails once the branch is deleted.
- The cure lives in the reader. `linkRuns` and `docHref` do not change: the measurement gives no reason to change them.
- E1 to E10, the go (2026-12-02), and its seven conditions: one redirect at most, the default-carries stop and the
  ancestry cap, a symlink never carries, the must-refuse argv set, no lookup outside branches, the older-box sentence,
  and the census counts re-derived at the last fetch.

- E11 (a): the agent row stays prefix data. The must-refuse set is pinned whole at the server's parse, the argv
  builder and ccd.

**Waiting on you**
- Nothing.

**Later**
- Putting a ref into item and chat links at their source. An item step often names the branch in the same sentence as
  the path ("on branch ws/…"), which a source could use as a hint. That stays outside this wave.
- A path that is a directory: the lookup answers files only.
