# Overlord wave 304: an item's document link opens an unmerged document

This note records what the item-doc-link-ref pull request built, and where it departs from the brief. The coordinator folds
it into the programme ledger. No D-number is defined here.

## In short

- **The problem, measured on `main` (6dc275a8cc):** an item's text names a document only by its repository path, and the
  console opened that path at the project's default branch, where an unmerged spec does not exist. A path written with
  `?ref=<branch>` was worse than the brief expected: the whole candidate was read as the path, so the console linked
  `/docs/<project>/specs/x.md%3Fref%3Dws/topic`, an address that names no document.
- **Built:** `docPathHref` in `pwa/src/ledgers/ledgerLinks.ts`, the one place `linkOf` reads a `docs/` candidate. A path
  followed by `?ref=<branch>` opens in the Docs reader at that branch when the branch passes the bare-ref grammar, read by
  `sessionBranchRef` (which asks `isDocsBareRef`, the one reader `?ref=` already uses). Any other ref leaves the path
  linked at the default branch. A path with no `?ref=` is read as before. The visible text is the text as written.
- **The routes need no change.** `outsideDocLink` reads only `http`/`https` addresses, so the raise route's fields and the
  return route's note already take `path?ref=<branch>`. The pull request pins that with tests, and pins that the same
  document is still refused as a Docs reader address on any host and as a code host's file view.
- **For the coordinator skill:** a coordinator may now write `docs/superpowers/specs/<file>.md?ref=<branch>` in an item's
  text to link a document that is not merged yet. The console opens it in the Docs reader at that branch.
- **Design rule:** this piece adds no dependence on the coding harness. It reads the item's text and the Docs reader's own
  ref grammar, both owned by the product.

## 1. Departures from the brief, by slug

| Slug | What the brief says | What this pull request does, and why |
|---|---|---|
| `doc-ref-grammar-is-the-one-reader` | The branch must pass the bare-ref grammar; "anything else (origin/, a sha, a tag, junk)" falls back to the default branch | The grammar is the one reader, as the brief also says. It accepts `origin/ws/topic`, because git allows a local branch with that name, and it cannot tell a branch from a tag or a sha. Those names open at that ref, and the Docs reader answers a ref it cannot find on its own page. `refs/…`, `HEAD`, a `..`, a `.lock` component, an `&` or `#`, a doubled slash, an empty ref and a name over 200 characters fall back to the default branch. A second rule that refuses `origin/` would be a second reader of the ref grammar. |
| `doc-ref-fallback-keeps-the-whole-text-as-the-link` | "the visible text stays what was written" | The link's text is the whole candidate, including `?ref=…`, for a good ref and for a bad one alike, so the runs still put back together to the item's text. |
| `doc-ref-other-query-unchanged` | (not stated) | Only `?ref=` is read. A path followed by another query (`?view=raw`) is read whole, as on `main`. |

## 2. Tests and mutation rows

| Arm | Test | Mutation | Result |
|---|---|---|---|
| The ref form links at the ref | `pwa/test/ledger-links.test.ts`, "a document path with ?ref=<branch> opens in the Docs reader at that branch" | The ref dropped: `docHref(path, home, null)` | killed |
| A bad ref falls back to the default branch | same file, "a ref outside the bare grammar leaves the path linked at the default branch" | The grammar skipped: the ref taken as a bare name whatever it is | killed |
| A bad ref falls back, never text | same test | A bad ref drawn as text: `ref === null ? null : …` | killed |
| A plain path is unchanged | the existing document path tests of the same file | A path with no `?ref=` returns no link | killed (three tests) |
| The raise route takes `path?ref` | `server/test/ledgers-coordinator-routes.test.ts`, "the raise route takes a repository path with ?ref=<branch>" | The raise check also refuses any field holding `?ref=` | killed |
| The raise route still refuses the Docs reader and code host addresses | the same case | The raise check refuses nothing | killed |
| The return route takes `path?ref` and refuses a code host's file view | "return with a note that links an artifact page or an outside document server" | The return check also refuses a note holding `?ref=` | killed |

`shared/ledgers.ts`, where `outsideDocLink` lives, was held by another wave's claim, so the route's mutation rows were run
on the raise and return checks in `server/src/coord/ledgersRoutes.ts` and reverted. Nothing in either file is changed by
this pull request.
