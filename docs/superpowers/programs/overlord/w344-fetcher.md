# Overlord W2r PR 4: the fetcher, with the two storage edges first (wave 344, run 5192)

Plan: `docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md`. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`
§3.9 (C88 to C95) and §14's R24 item 4. The coordinator's go (call 3826) ruled all nine plan questions (a) and issued D-9477,
D-9478 and D-9479, each defined in the plan's ledger in the commit that first uses it.

**Harness dependence.** None added. The fetcher, its child, the resolver and the facts are product code. Nothing in this pull
request starts a body or composes the fetcher: no file in `server/src` imports it (D-9479, held by the census).

## The storage edges (first, red-first at the storage door)

- **F1: a padded value followed by an invisible character was stored readable.** The strip of trailing `=` ran before the fold,
  so `value==` followed by an ignorable kept its padding in the research row. `fingerprintRow` now sets the padding aside again
  after the fold, in the research row only (D-9477): the exact row keeps its first strip, because the transcript masker and the
  box answer's `len` read it. That exact row is carried to ticket `w2r-pr4-exact-row-carry`.
- **F2: a spaced operator value written with `+`, `_` or `-` for its spaces was stored `recorded`.** A new
  `registeredSpelling` (`shared/research.ts`) folds those joiners to a space. The saved side (the research row) and the text
  side both read it; the text side also keeps reading `storageSpelling`, so an exact-only row (a box lane) holding a joiner is
  still found. `storageSpelling` is unchanged.
- **The boot refresh needs no tag bump.** `ingest({ rekey: true })` keeps a lane's rows of the current generation and adds the
  new research rows beside them, so the boot pass writes them for every value already saved (a case pins it).

## What was built

- **The vocabulary** (`shared/research.ts`): `FETCH_LANE_REASONS` (`sign-in-dark`), `FETCH_FAIL_REASONS` (eight words), the page
  types the lane reads (and the `+json` suffix) and the fixed user agent `Overlord-research/1`.
- **The deciders** (L1): `fetchHostVerdict`, what a fetch checks before any lookup (sign-in first, read at every fetch, then the
  URL half, then the server's own names); `fetchTargetVerdict` now starts from it. `fetchHopVerdict` and `readHopAnswer`
  (`researchFetchHop.ts`): one hop's next step, and the one reader of the child's line.
- **The ports** (L2, `researchPorts.ts`): `PageFetcher`, whose answer is exactly a `research_pages` row's fields (a test reads the
  schema), and `NameResolver`, each with its failure contract.
- **The adapter** (`researchFetcher.ts`): facts read once a fetch; each hop through `fetchHostVerdict`, one lookup,
  `fetchTargetVerdict`, the child told the checked address with the name as its TLS server name and `Host`, and
  `fetchHopVerdict`; at most five redirects; one child link a fetch, made only after a hop passes and handed the fetch's
  deadline; the whole fetch bounded at 20 s, a child still running killed at the bound; any throw answers `child-failed`; no
  log line. `processFetchChild` runs the real child **one process a hop** through `shared/spawn.mjs#boundedStdinSpawn`: its own
  process group, an empty environment, three pipes, the request line on stdin then EOF, one answer line read, the group sent
  TERM at what is left of the fetch's deadline and KILL 200 ms later.
- **Approved adjustment, with no number (the coordinator's fix round, call 3919, on review 5230's S1 and S2):** the plan's
  Task 6 said "starts one child per fetch". The first build did (its own long-lived `spawn`), and the process-spawner census
  (`kernel-tail-spawn.test.ts`, "the set may only shrink", ceiling 8) went red on it. Rather than raise that ceiling, the child
  runs one isolated process a hop through the existing bounded stdin spawner, the plan's own precedent row (its "node child
  process" row names it), so no spawner is added. The coordinator accepted it; the allocation is spent, so it takes no
  number. The spec row, the plan's Task 7 line and its Deviations section, and the fetcher case's title now say a process a
  hop. Its bounds, and what pins each:
  - at most six processes a fetch, each only after its hop passed the check: the fetcher case "one child link a fetch (the real
    link starts one process a hop) ... the sixth redirect fails redirects", and RA-FETCHER-8 (the child started before the
    hop is checked);
  - none after the link is killed or past the fetch's deadline: "answers a hop over its pipes, one child a hop, and after a
    kill answers child-failed" and "a child still running at the fetch's deadline is killed there ... a hop past it starts
    none";
  - an empty environment: "starts with an empty environment" (measured by hand, below); its own process group, three pipes and
    the 1 MiB answer cap are the bounded stdin spawner's, not re-tested here;
  - each bounded by what is left of the fetch's deadline: the deadline case above (measured by hand, below);
  - its answer flushed before it exits (review 5230's S3): "delivers its largest bounded answer whole".
- **The child** (`researchFetchChild.ts`): imports `node:http`, `node:https`, `node:zlib` and `node:crypto` only, so it also runs
  from its source under type stripping. It connects to the address given (its `lookup` fails any call), sends `GET` with no
  cookie or `Authorization`, verifies TLS against the name, decodes gzip, deflate and br with the 2 MiB cap counted after
  decoding, makes HTML text with a small bounded extractor (no new dependency, ruling 7), keeps 64 KiB with its sha256, and
  never follows a redirect. It exits only once every answer line is flushed (fix round, review 5230's S3): an answer longer
  than the pipe's buffer was cut before, and the parent read it as `child-failed`. `hop` takes an optional test authority
  (`ChildTestTrust`), which only the in-process cases pass; `main` never does and the request line has no field for it, so
  the real child verifies against Node's default list, unchanged (review 5230's R1).
- **The resolver** (`researchResolver.ts`): the system resolver, every address of every family, a 5 s bound, no cache.
- **The facts** (D-9353 closed): `fleetNamesOf` reads each listed project's remote owner and repository from the watcher's repo
  cells, and the fleet box's host name from a new additive ready field, `boxNames` (`shared/agent-protocol.ts`, one reader
  `readReadyBoxNames`, stored on `FleetState`, never logged or sent to the console; no `FLEET_PROTO` bump). `researchOwnOf`
  (`researchOwnFacts.ts`) measures the server's, the fleet box's and the console's addresses and names, `unmeasured` when any
  source fails. `server.ts` hands the shadow ask the repo cells and the box names (packet to the file's holder, answered yes).
- **The census** (`research-callers.test.ts`): the hop decider and the ports join the research modules; the adapter, resolver,
  child and own facts join the callers; a new block holds the fetcher, resolver and child as the lane's one egress (nothing in
  `server/src` outside them imports one), the child's four imports, and that the research modules import no network module.
- **The spec**: rows in Tables 11.1b and 11.1c; the facts row updated. Table 11.6 unchanged (D-9478).

## Mutation rows

Every set below runs in `sim/mutation-floors.test.ts` with floor 1; every mutant was killed at the tip.

| Set | Rows | What each proves |
|---|---|---|
| `shared/research.ts#registeredSpelling` | RS-F2-1..3, RS-F2-6, RS-F2-7 | each joiner folded; edges trimmed; joiners folded after NFKC |
| `server/src/accounts/mask.ts#fingerprintRow` | RS-F1-1, RS-F1-2, RS-F2-5 | padding set aside after the fold, all of it; the saved side reads the registered spelling |
| `server/src/coord/researchFetchTarget.ts#maskStorageTokens` | RA-STOR-3, 3b, 7, 12, RS-F2-4 | the text side reads both spellings |
| `server/src/coord/researchFetchHop.ts#fetchHopVerdict` | RA-FETCH-2..13 | redirects bounded and checked again; types; Location; the line reader's every field |
| `server/src/coord/researchFetcher.ts#researchFetcher` | RA-FETCHER-1..12 | a second resolve; connect by name; a redirect unchecked; facts read once; one address checked; the link left open; a late lookup going on; the child started before the check; no server name; the host half skipped; a throw passed out; the child bounded by the full bound instead of the fetch's deadline |
| `server/src/coord/researchFetchChild.ts#hop` | RA-CHILD-1..16 | the decoded cap; the server name from the address; the certificate unchecked; a name resolved; a redirect read; user agent, encodings, method, sha256, extractor, kept-cap pair split, an unread encoding, `cut`; the name check off with the chain still verified (RA-CHILD-16, fix round: killed by "one a trusted authority signed for another name fails tls-failed") |
| `server/src/coord/researchFacts.ts#fleetNamesOf` | RA-FACTS-1..7 | an unmeasured cell, a missing cell, no cells, the box unmeasured or absent read as none; owner and host left out |
| `server/src/coord/researchOwnFacts.ts#researchOwnOf` | RA-OWN-1..7 | a failed own source dropped; the box's or the console's addresses left out; an unparsable console or unmeasured box read as none; a throw as an empty list |
| `shared/agent-protocol.ts#readReadyBoxNames` | RA-BOX-1..5 | absent read as an empty list; a bad address skipped; an unknown key kept; no count bound; a blank host |

Three rows measured by hand, because the runner loads a copy away from the file it would spawn or the shape is equivalent:

- **The child inheriting the parent's environment** (`processFetchChild`'s spawn options, `env: {}` to `env: process.env`): the
  case "starts with an empty environment" went red (`expected 2 to be 1`, the preload named in `NODE_OPTIONS` ran in the
  child), then the edit was reverted.
- **The real child bounded by the full 20 s instead of what is left of the fetch** (`timeoutMs: left` to
  `RESEARCH_BOUNDS.pageReadMs`): the case "a child still running at the fetch's deadline is killed there" went red (`Test timed
  out in 20000ms`), then the edit was reverted.
- **Dropping the TLS server name** survives as an equivalent mutant: Node derives the server name from the `Host` header, which
  is the same name. RA-CHILD-2 is the shape that matters instead: the server name taken from the address, which sends none.

## Residuals

- The text side may now run up to three lookups a text (the direct one and the two spellings) against the shared hash budget;
  past the budget it fails closed to the egress mask.
- **Whole-field mask for a joined value (review 5230's LC-4, accepted in call 3919).** An operator value saved with its own
  `+`, `_` or `-` has the research row of its spaced spelling, so text quoting it as saved matches in the registered spelling
  too, across that spelling's spaces, and the whole field is masked, not only the token. It fails closed. The shadow ask case
  "F2: a saved operator value with its own joiners ..., quoted as saved, is stored as [REDACTED]" pins it, beside a control
  without joiners that keeps the token mask.
- `kill` on a child link ends the link only (no later hop starts). A hop in flight is never left behind it: the fetch awaits
  each hop, so the only hop still running when a fetch answers is one at the deadline, and its own bound is that deadline.
- The child's descriptors: the spawn gives it exactly three pipes, but Node keeps its own internal descriptors beside them; the
  test proves the empty environment, not a descriptor count. Its resident memory is bounded by the decoded cap; no test reads
  its RSS. The case that pins the decoded cap is "each encoding is decoded, and the read cap counts decoded bytes, marking
  cut" (RA-CHILD-1 is killed there). The bomb case does not pin it: the 64 KiB kept cap alone cuts the bomb's text to what
  that case asserts (corrected in the fix round, review 5230's R2).
- `tls-failed` against `connect-failed` is told by whether the socket connected before the error.
- A declared charset Node does not know is read as UTF-8.
- The census matches calls by name, so `researchFacts.ts` walks the repo cells once instead of calling `Map#get`.
- This server's interface list and the fleet box's are read by two readers, one on each host and in each process
  (`researchOwnFacts.ts#serverOwnNames`, `agent/src/server.ts#readBoxNames`): legitimately different.
- **Address coverage, carried to PR 5 (review 5230's S5, call 3919).** C93 refuses every address measured for each connected
  agent. The own facts take the fleet box's addresses from its own interface list (ruling 6) and do not add the address the
  server measures for the agent's link. C93 is not changed and the verdict here is not changed. Before PR 5 turns fetching on,
  that coverage is resolved and verified: the link's measured address joins the own facts, or a measurement shows the
  interface list already holds it.
- **Rollout order:** in remote mode the shadow ask refuses `fleet-names-unmeasured` until the fleet box's agent sends `boxNames`,
  and until the watcher has a repo cell for every listed project (ruling 5, fail closed). A rollout moves the fleet box first.
- Tests run the child from its `.ts` source; on a Node that does not strip types by default the adapter passes
  `--experimental-strip-types`.

## What PRs 5 and 6 inherit

- **PR 5:** compose `researchFetcher` with `processFetchChild` and `systemResolver`, its facts from `researchFactsOf` plus
  `researchOwnOf` (sources: `serverOwnNames`, `fleetBoxNamesOf`, the console, the same resolver) and the console's sign-in;
  the body fetch door and its `research_pages` writes (the answer is the row); the per-question fetch count
  (`RESEARCH_BOUNDS.fetches`); and `fetch-refused` in `shared/refusal.ts` and Table 11.6 (D-9478). Before fetching is turned
  on, the address coverage above (review 5230's S5) is resolved and verified.
- **PR 6:** the blocklist and the public repositories' Settings rows (D-9352), which the fetcher already reads as facts.

## Process notes

- One hook refusal: a search whose pattern held a word the account guard reads as printing the whole environment. The act was
  a read-only search; it was redone once with that word left out.
- The whole-tree guards before the push caught two of mine: the repository cell's state read directly in `researchFacts.ts`
  (the core-vocabulary guard; it now reads the slug through `repoLabel`, after ruling `unmeasured` out) and the spawner census
  above. Five other guard files timed out under load and passed alone with a longer timeout. In the agent suite,
  `overlord-history-op` and `testbox-tools` failed under load (box load about 16). `testbox-tools` passed on a re-run;
  `overlord-history-op` passed one re-run of two, and failed the same way at the merge base, one run of three, under the same
  load.
- `server/test/researchChildCases.ts` was written before its claim (9905) was taken; it was claimed minutes later, before any
  other session could need it.
- **The first fast run, on `a1c0fabda3`, was red on two tests, both mine**, which the pre-push sweep did not run: the mail
  routes' code-word scan (the four new research modules were not in its research files list, and the child's four header
  names were not in its not-a-code list) and the fleet client's whole-object pin of `FleetState`'s keys (it did not name
  `boxNames`). Both are fixed in the second push: the pin names the field, and the scan's two lists gain the four files and
  the four names (a packet to that file's holder, answered yes).
- **Fix round (call 3919, on review 5230 at `9cb306b374`).** S1 and S2: the process a hop is approved with no number, and
  the spec row, the plan, the fetcher case's title and this note now say so. S3: the child flushes before it exits; the new
  case "delivers its largest bounded answer whole" was red first (`child-failed`, the 393 KB line cut) and is green with the
  fix. R1: a test authority, a certificate it signed for the name (the control) and one for another name; the new case is
  red under the review's mutant (the name check off, the chain verified) and green without it, and that mutant is row
  RA-CHILD-16; the self-signed case's title now says what it pins (the name sent, the chain checked). R2 and S5: this
  note. LC-4: accepted and pinned. The review's other advisories are out of this round's scope. The fetcher stays
  uncomposed.
