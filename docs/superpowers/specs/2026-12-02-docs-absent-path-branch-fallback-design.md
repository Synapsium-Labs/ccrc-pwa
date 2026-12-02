# Docs links that open on the branch that has the page

**Spec** · 2026-12-02 · Status: Proposed · Owner: native Docs reader programme, wave 88 · Linear: none · Related:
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
- or open it on the default branch, with a banner saying the old branch is gone;
- or show today's not-found page, plus one line when the lookup could not be completed.

Item, chat and ledger links do not change. **Check:** the branch choice and its bound (§3), the address rule (§4), the
bounds table (§5), and one open question on what the lookup reveals (§6).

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
  F --> X["ccd docs-where: one for-each-ref,<br/>one cat-file batch,<br/>at most 8 log -1 reads"]
  X --> P{"Reader policy"}
  U --> P
  P -- "case 1: a branch carries it" --> O1["Replace the address with ?ref=best<br/>banner: not on the default branch yet,<br/>shown from best; also on: others"]
  P -- "case 2: the default branch carries it" --> O2["Replace the address with the default view<br/>banner: the branch is gone,<br/>the page is now on the default branch"]
  P -- "none carries it, all checked" --> O3["Today's not found"]
  P -- "unmeasured or bounded" --> O4["Today's not found, plus one line:<br/>other branches could not be checked"]
```
*Figure 1. The lookup. The reader asks only in the two failure states. The server sends the verb only to a fleet box
that lists the capability token. The reader's policy reaches one of four outcomes; the two that open a page replace
the address.*

### 2.1 The ccd read: `docs-where`

`ccd docs-where --project P --section S --path X` has exactly 6 tokens in that order, as `docs-log`'s argv has. It runs
in the Docs helper under its own deadline. It finds the project through the helper's own discovery, as `docs-tree`
does, so it works for every project the reader serves, not only this repository (A1). It takes only a section of the six and a path the section grammar admits,
and the helper passes that path as a value, never as a pathspec. It writes nothing.

1. **Refs.** One `for-each-ref --sort=-committerdate` over `refs/heads/*` and `refs/remotes/origin/*`. `origin/HEAD` and
   any ref that does not peel to a commit are left out, and so is any name outside the bare-ref grammar (`valid_bare_ref`;
   counted as `unaddressable`). The newest `DOCS_WHERE_MAX_REFS` tips are checked.
2. **Carriers.** One `cat-file --batch-check` reads `<tip>:<section dir>/<path>` for every checked tip, plus the default
   view's commit. A ref carries the path when the object there is a blob.
3. **One row per name.** A local branch and its origin branch share a name. The row keeps the side that `resolve_bare`
   would serve: the only side, or, when both exist and differ, the newer by the same `relation_of` rule. That is one
   ancestry check per carrying name that has two sides. A name whose served side does not carry the path is dropped.
   So every listed name, opened as `?ref=<name>`, serves a commit that has the path.
4. **Last touch.** For the newest `DOCS_WHERE_MAX_TOUCH` carriers by tip, one `log -1 --format=%ct <commit>` of the
   path, with literal pathspecs. A carrier left unread has `touched: null`. When the helper's deadline is spent during
   this step, the remaining carriers have `touched: null` and the answer is still ok.
5. **The default branch.** The verb resolves the default view with `resolve_default`, the same chain as a ref-less
   `docs-tree`, and step 2 answers whether that commit carries the path. When no default resolves, `default` is null and
   the verb does not fail.
6. **Order and cut.** Carriers are sorted by `touched` (newest first, null last), then by tip time (newest first), then
   by name. The first `DOCS_WHERE_MAX_LISTED` are returned.

The answer (L0, `shared/docs.ts`) is one JSON line, as every docs verb answers:

| Field | Meaning |
|---|---|
| `project`, `section`, `path` | The ask, echoed; the server checks that they match |
| `default` | `{served, commit, carries}`, or null when no default branch resolves |
| `carriers[]` | `{name, served, commit, tip, touched}`, best first; `tip` and `touched` are Unix seconds, `touched` may be null |
| `counts` | `{refs, checked, carriers, touched, unaddressable}`; `carriers` counts before the cut |
| `bounded` | True when any bound cut something: `checked < refs`, `carriers` above the cut, or a last-touch read that was not made |

Failures use the docs words that already exist, with no new word and no changed meaning:

- the grammar words (`bad-project`, `bad-section`, `bad-path`);
- discovery (`unknown-project` and its family);
- `git-failed` and `git-timeout` when step 1 or 2 cannot complete;
- the server's own gate words (`caps-unknown`, `unsupported`, `docs-busy`, the link words).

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
  which bump it, retire every cached answer of the project at once. A failure is never cached.
- **Believe in L3.** `ccdsource.ts` holds the line to the ask it echoes, each name to the bare grammar (again, on the
  server), each `served` to the name's own two refs, and each commit to the sha grammar. Anything else is the adapter's
  `schema` failure, never a partial answer.

### 2.3 The reader's decision and act

The decision is a new pure module, `pwa/src/docs/branchFallback.ts` (L1). It replaces `docsDefaultBranchFallback` and
takes that function's arm whole, so the configured-default case keeps its exact behaviour and precedence. It answers one
of four things:

| Answer | When |
|---|---|
| `ask` | **Case 1:** a path page at the default view (`ref` null, no `at`, not `view=committed`), its tree `ok` and the page missing from it. **Case 2:** a path page at a bare ref, the tree `unresolved-ref` with no `resolved` and no `hint`, and not the configured default. |
| `open` | Case 1 with at least one carrier: the best one. Case 2 with `default.carries`. |
| `line` | No page to open and the lookup did not measure everything: an `unsupported` box, any other failure, or an ok answer with `bounded` true. |
| `none` | Everything else, which is today's view unchanged. |

`DocsScreen` (L4) acts on that answer:

- **On `ask`,** the visit asks once per page key. A failed ask is not retried until the person taps Retry on the line.
- **On `open`,** the redirect goes through the existing `refRedirect` arm, so precedence, history replacement, fragment
  hand-over and place hand-over are the code that already does them.
- **On `line`,** the line renders under today's not-found body or failure view.

The banner is the redirect note, which already lives on the target address until the person leaves it. It grows one
optional field, the list of other carriers. Case 1's text: "This page is not on the default branch yet. Shown from
{branch}." When there are other carriers it adds "Also on:" and a link for each of them. Case 2's text: "Branch
{branch} is no longer in the repository. This page is now on the default branch."

Every branch name is drawn as text. Each one becomes an address only through `parseDocsRef` and `docsLocation` (the
bare-ref rule), and a name that fails the rule is shown without a link.

**No loop.** Case 1 asks only at the default view and always lands on a ref view, where case 1 never asks. Case 2 asks
only at a ref view and always lands on the default view. So one link takes at most two redirects: a branch view that is
gone, then a default view missing the path, then a third branch that has it. A pinned case holds this, and Back passes
over every redirect because each one replaces the history entry.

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
| Refs checked (`DOCS_WHERE_MAX_REFS`) | 4,000, newest tips first (this repository: 1,422) | Not found, plus "Docs checked the newest {checked} of {refs} branches." |
| Last-touch reads (`DOCS_WHERE_MAX_TOUCH`) | 8 | Nothing changes; the order uses tip time past the 8th |
| Carriers listed (`DOCS_WHERE_MAX_LISTED`) | 12 | "Also on:" lists 11 links, plus "and {n} more" |
| Helper deadline (`HELPER_DEADLINE_S['docs-where']`) | 8 s; a single git call 5 s | During steps 1 and 2: `git-timeout`, then the unmeasured line with Retry. During step 4: the order falls back to tip time |
| Server micro-cache | 30 s, 256 entries, keyed with the generation | Refresh or Fetch from origin clears it |
| Read lane | One listing-sized job, behind the lane's existing queue bound | `docs-busy`, then the unmeasured line with Retry |
| Reader asks | Once per page key; again only on Retry | None |

**Absent stays distinct from unmeasured.** Today's not-found page appears with no extra line only when the lookup
answered ok, unbounded, with no carrier. Every other outcome adds the line: a failure, `unsupported`, `caps-unknown`, a
busy lane, a timeout, or a bounded answer. The line names which of these happened.

## 6. What the lookup reveals

The lookup never shows the reader a document's bytes: it answers refs, commits and times only. Every name it lists,
opened as `?ref=<name>`, serves that path at that commit. The ref view would answer the same for anyone who typed the
name, and its head and history (`docs-log`) already show the commits and their dates.

**Open: one thing is new.** The lookup enumerates the names of the branches that carry one path, so a reader learns
names without having to guess them. This is bounded to the branches that carry a path in the six sections, and to 12
names. Today, `unresolved-ref`'s `suggest` names a branch too, and the console's session rows already show every
workspace's branch. I propose to accept it. The brief makes this the coordinator's call.

## 7. Old fleet box and rollout

The capability token `docs-where-v1` gates the lookup. ccd echoes it in `ccd caps` beside `docs-log-v1`, and the agent's
exec whitelist gets a `docs-where` row. The server sends the verb only behind the token. A box whose `ccd caps` lacks the
token answers `unsupported` before any exec. A box whose caps were never measured answers `caps-unknown`. The reader
shows today's not-found page or failure view plus one line: "Other branches could not be checked: the fleet box runs
an older Overlord."

**Rollout: fleet box first.** The fleet box gets the ccd verb, the token and the whitelist row. The server box follows
with the route and the reader. The other order is safe, because a new server only ever asks less of an old box, but
until the fleet box moves the line shows. Nothing on the wire changes number: the verb is new, its answer is new, and
`FLEET_PROTO` does not move.

## 8. Decisions

The coordinator rules each row. "Proposed" means this spec's recommendation.

| # | Decision | Options considered | Chosen, and why | Status |
|---|---|---|---|---|
| E1 | How to find the branches | (a) the reader asks `docs-tree` per branch; (b) a new ccd read, one batched probe; (c) a search index | (b): one for-each-ref and one cat-file over every ref in 40 ms; (a) is one listing per branch; (c) is a second store | Proposed |
| E2 | Which branch opens | (a) newest last touch; (b) newest tip; (c) the session's branch | (a) within 8 reads, exact under the ancestry argument of §3, falling back to (b); (c) has no session in an item link | Proposed |
| E3 | Open or offer | (a) open the best, with a banner and the others; (b) offer a list on the not-found page | (a): the complaint is that links never open; the banner, the list and the head's served ref keep it honest | Proposed |
| E4 | The address | (a) replace with `?ref=<best>`; (b) push; (c) keep the address and render the branch | (a): the address says what is shown and Back does not loop; (c) makes a copied link wrong | Proposed |
| E5 | Where it is cured | (a) in the reader, for every source; (b) put a ref into each link at its source | (a): item, chat and old links are cured at once; (b) decays again when the branch is deleted | Proposed |
| E6 | Case 2's lookup | (a) the same read, which carries `default`; (b) the reader loads the default view's tree | (a): one mechanism and one capability; (b) is a second path to the same fact | Proposed |
| E7 | The banner's home | (a) the redirect note, with an optional list; (b) a new banner in `DocsBanners` from a stored flag | (a): the note already lives on the target address; (b) needs state that a reload loses anyway | Proposed |
| E8 | Server cache | (a) a 30 s micro-cache keyed with the generation, beside the index's; (b) no cache; (c) the listing map | (a): a link opened twice reads once, and Refresh clears it; the listing map keys by commit, not by path | Proposed |
| E9 | Enumerating carrying branch names | (a) accept, bounded to 12 names of carriers; (b) answer only the best name | (a) is §6's argument; (b) loses the list the operator asked for | Open |
| E10 | Drafts not yet committed | (a) out of scope: committed refs only; (b) look in worktrees too | (a): a draft is shown only on its own branch's ref view today; the lookup does not widen that | Proposed |

## Where things stand

**Agreed**
- The cause, measured: an address with no ref opens the default view, where a draft spec is missing; an address with a
  branch ref fails once the branch is deleted.
- The cure lives in the reader. `linkRuns` and `docHref` do not change: the measurement gives no reason to change them.

**Waiting on you**
- E9: whether the lookup may list up to 12 names of branches that carry the path (§6).
- A go on E1 to E8 and E10 as proposed, so the build can start.

**Later**
- Case 2 when the default branch lacks the page but another branch has it. That case shows today's failure in this wave.
- Putting a ref into item and chat links at their source. An item step often names the branch in the same sentence as
  the path ("on branch ws/…"), which a source could use as a hint. That stays outside this wave.
- A path that is a directory: the lookup answers files only.
