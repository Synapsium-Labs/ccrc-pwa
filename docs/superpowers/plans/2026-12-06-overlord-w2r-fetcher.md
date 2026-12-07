# Overlord W2r PR 4: the fetcher, opening with the two storage edges (C90, C93) (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief.

**Goal:** Two things, in order. First, the two storage edges #4276's final review found are closed at the storage door, each
red first: a padded operator value saved with a trailing invisible character (F1), and a spaced operator value written with
`+`, `_` or `-` for its spaces (F2). Then the research lane gets its fetcher: the `PageFetcher` port, the server's adapter that
drives every hop through `fetchTargetVerdict`, and a child process of its own that connects only to an address the parent
checked, reads at most 2 MiB after decoding and returns text and a sha256. The fleet-name gaps PR 3 carried here (D-9353) are
closed before the fetcher can send anything. Nothing calls the fetcher in production yet: PR 5's body `fetch` door is its first
caller, and the lane stays gated.

**Architecture:** The storage fixes stay in the one owner of each fold: the research lookup spelling (`shared/research.ts`)
and the fingerprint owner (`server/src/accounts/mask.ts`); no second masker. The fetcher is the spec's three layers: pure L1
deciders in C5 (the address rule, extended by one sign-in reason, and a new hop decider), an L2 port declared by its consumer
(`PageFetcher`, with its failure contract), and L3 adapters in C5 (the hop loop, a resolver, the child process, the facts of
the server's own names and addresses). The child holds no handle on `coord.db` or the private store and runs with an empty
environment. No route, no lane row, no migration.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.9 (C88 to C95, Tables 3.9a to 3.9e) and §14's list "R24's
pull requests, guards first", item 4, which is this pull request's scope; items 5 and 6 read for the seams it leaves. PR 1
(#4157), PR 2 (#4259, plan `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`, note `w317-guards.md`) and PR 3 (#4276,
plan `docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md`, note `w325-rows-switch.md`) are on `main`. The two
storage edges are the coordinator's call 3615.

**Harness:** This piece adds no dependence on the coding harness. The fetcher, its child, the resolver and the facts are
product code; nothing here starts a session or reads a transcript.

## In short

- **F1, padding then an invisible character.** `fingerprintRow` sets trailing `=` aside before it folds, so in `TOK==` plus
  a trailing invisible character the padding is not at the end yet, and the folded spelling keeps it: the research row is the
  fingerprint of `TOK==`, and text carrying `TOK` alone matches neither row. The fix sets the padding aside again after the
  fold. Red first at the storage door.
- **F2, a spaced value with joiners.** A saved value `alpha bravo charlie delta` written as `alpha+bravo+charlie+delta` in a
  URL query, or `alpha_bravo_charlie_delta` in a joined option, folds to a different spelling on the text side, so it is
  stored readable and recorded with no refusal. The fix folds `+`, `_` and `-` to a space in the registered lookup's one
  spelling, on both sides of the lookup (question 2). Red first at the storage door.
- **The fetcher.** `PageFetcher.fetch(url)` answers a page or one refusal reason. The adapter checks sign-in, then the URL,
  then resolves the name once, checks every address, and tells the child to connect to that address with TLS verified against
  the name; a redirect goes back through the same checks, at most five. The child decodes with a cap after decoding, so a
  compressed bomb stops at 2 MiB, keeps 64 KiB of text and answers its sha256.
- **The facts the fetch is checked against.** The server's own addresses and names (its interfaces, the fleet box's reported
  addresses, the console's origin and relying-party name resolved), and the fleet names PR 3 could not measure: each project's
  git remote owner and repository, and the fleet box's host name (D-9353). A source that cannot be read makes its fact
  `unmeasured`, which refuses every fetch.
- **No migration.** `research_pages` is on `main` (private-store migration 5); PR 5's fetch door writes it. No coord.db entry.

## Measured on `main` (`532824d789b2fb14ddf569d3a1c7a52e33177fbf`)

| Name | Where | What it is today |
|---|---|---|
| `fingerprintRow` | `server/src/accounts/mask.ts` (L3, C11) | `bare = secret.replace(/=+$/, '')`, then `folded = storageSpelling(bare)`; a research row only when `folded !== bare` and the lane is an operator slot |
| `storageSpelling` | `shared/research.ts` (L0) | NFKC, strip ignorables, collapse Unicode white space to one space, trim. Read by `fingerprintRow` and by `maskStorageTokens`/`maskRegisteredTokens` (`researchFetchTarget.ts`) on the text side, and by the shared-mask path there |
| `researchSubstringSpans` | `mask.ts` | the bounded lookup over exact and tagged (`research-v1:`) fingerprints, at every character boundary |
| the composed storage rig | `server/test/overlord-research-route.test.ts` (`rig({ composed: true, registeredSecret })`) | a real `SecretMasker` over a fixture coord.db; asserts the stored row, its state, its verdict and the counted refusal |
| `fetchUrlVerdict`, `fetchTargetVerdict` | `server/src/coord/researchFetchTarget.ts` (L1, C5) | the whole address rule over a URL and its resolved addresses; `own` facts or `own-unmeasured`; no caller (`research-callers.test.ts`) |
| `addressClassOf`, `isGlobalUnicast`, `addressKeyOf` | `server/src/coord/decisionModel.ts` | the one classifier, with PR 2's classes (link-local, shared range, multicast, special-purpose ranges, embedded IPv4 forms) |
| the pinned public suffix list | `server/src/coord/researchSuffixes.ts` | taken in by PR 2 (its question 6), so not this pull request's |
| `FETCH_URL_REASONS`, `FETCH_ADDRESS_REASONS`, `FETCH_REFUSED`, `RESEARCH_BOUNDS` | `shared/research.ts` | the closed log reasons; the one body word; `pageReadBytes` 2 MiB, `pageReadMs` 20 s, `pageKeptBytes` 64 KiB, `redirects` 5 |
| `fleetNamesOf`, `serverResearchSourcesOf` | `server/src/coord/researchFacts.ts` (L3, C5) | sessions, projects, workspaces, branches, programmes, accounts, the server's host, user and home, the console's names; no git remote, no fleet box host name (D-9353) |
| the repo cell per project | `server/src/watch.ts#currentProjectRepos` | `named` (a slug), `absent` (no remote) or `unmeasured`, kept by the PR sweep for every project (`retainRepo`'s keep-last rule) |
| `AgentReady` | `shared/agent-protocol.ts` | additive fields; `host` carries the agent's uid and keyed digests only, never a name |
| sign-in armed | `cfg.authEnabled` (`server/src/config.ts`) | all three of `CCRC_AUTH=on`, `CCRC_RP_ID`, `CCRC_ORIGIN`, or off |
| a node child process | `server/src/accounts/ops.ts` (`boundedStdinSpawn`) | the precedent for a server-owned node script run as a child |
| `RESEARCH_MODULES`, `RESEARCH_CALLERS`, `EGRESS_IMPORT` | `server/test/single-definition/research-callers.test.ts` | the research census; `child_process`, `dns`, `http(s)`, `net`, `tls` are egress imports a research module may not take |

## Files, ring and context

| File | Ring, context | Change | Task |
|---|---|---|---|
| `shared/research.ts` | L0 | `registeredSpelling` (question 2); `FETCH_LANE_REASONS` (`sign-in-dark`); `FETCH_FAIL_REASONS`; the page content types; the fixed user agent | 2, 3 |
| `server/src/accounts/mask.ts` | L3, C11 | `fingerprintRow`: padding set aside after the fold (F1); the research spelling is `registeredSpelling` (F2) | 1, 2 |
| `server/src/coord/researchFetchTarget.ts` | L1, C5 | `maskRegisteredTokens` reads `registeredSpelling`; `fetchTargetVerdict` refuses `sign-in-dark` first | 2, 4 |
| `server/src/coord/researchFetchHop.ts` (new) | L1, C5 | `fetchHopVerdict`: from one child answer, the next step (follow, a page, or a reason) | 4 |
| `server/src/coord/researchPorts.ts` (new) | L2, C5 | `PageFetcher` and its failure contract, declared by the lane (PR 5 its first caller); `NameResolver` | 5 |
| `server/src/coord/researchFetcher.ts` (new) | L3, C5 | the adapter: the hop loop, each step decided by `fetchTargetVerdict` and `fetchHopVerdict` | 6 |
| `server/src/coord/researchFetchChild.ts` (new) | L3, C5 (its own process) | connects to the address it is given, `GET`, decodes under the cap, extracts text, answers one line | 7 |
| `server/src/coord/researchResolver.ts` (new) | L3, C5 | `NameResolver` over the system resolver, bounded, one lookup per call | 6 |
| `server/src/coord/researchFacts.ts` | L3, C5 | the fleet box's host name and each project's remote owner and repository in `fleetNamesOf` (D-9353); `researchOwnOf` | 8 |
| `shared/agent-protocol.ts`, `agent/src/server.ts`, `server/src/remote/client.ts` | L0 / agent / L3 | an additive ready field: the fleet box's host name and interface addresses, one reader (question 6) | 8 |
| `server/src/server.ts` | L5-adjacent composition | the research sources read the repo cells and the agent's names (two lines) | 8 |
| tests (new): `research-storage-edges.test.ts` (or cases in the route suite), `research-fetch-hop.test.ts`, `research-fetcher.test.ts`, `research-fetch-child.test.ts`, `research-own-facts.test.ts`; sets in `server/test/sim/researchSets.ts` | test | the cases and mutants | 1 to 8 |
| tests (edited): `overlord-research-route.test.ts`, `ledgers-secrets.test.ts`, `research-fetch-target.test.ts`, `research-facts.test.ts`, `research-callers.test.ts`, the rings data, `sim/mutation-floors.json`, an agent ready test | test | each new case or census row reds without its code | 1 to 9 |
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | spec | the rows of Tables 11.1a to 11.1e for the port, the adapter, the child and the resolver; Table 11.6 per question 4 | 9 |
| `docs/superpowers/programs/overlord/w344-fetcher.md` (new) | note | what the ledger should learn | 9 |

## Claims (read from the claims list at 2026-12-06, before any edit)

Free now, to take at the go in one claim: every file above except those below.

| Claim | Holder | Path | Plan |
|---|---|---|---|
| 9884 | effortless install, first-run screen | `server/src/server.ts` | peer packet: the two composition lines, before the edit |
| 9843 | collab produced clock | `server/src/watch.ts` | not edited: `currentProjectRepos` is already public; no packet unless the build needs an edit |

Each packet goes to the holder only; the coordinator is copied only if a holder is silent.

## Tasks, in build order

Each task is red first: its test is written and run against the tree before the code, and must fail for the stated reason.
Each decider's mutation rows join `RESEARCH_MUTANT_SETS` with a floor of 1 in `mutation-floors.json`; a guard outside a
decider (a census, the hop loop's order, the child's caps) is proven with the coordinator's mutation runner. Every test runs
through `ccrc test -- …`. No test fetches from any outside host: the child's tests use a server on the loopback address, given
to the child directly, and the adapter's tests use a stub resolver and a stub child.

### Task 1. F1: the padding is set aside after the fold

- [ ] Red, at the storage door (the composed rig, a real masker): a fixture value of at least `RUN_MIN_BYTES`, saved in an
  operator slot as `<value>==` followed by each of U+200B, U+2060, U+FEFF, a no-break space and an ASCII space; an ask
  carrying `<value>` alone, and one carrying `<value>==`, each store `[REDACTED]` in its place, the row `refused` with check
  `mask`, one counted egress refusal. Today the first is stored readable and recorded.
- [ ] Red, at the owner (`ledgers-secrets.test.ts`, the "bounded research storage lookup" block): `researchSubstringSpans`
  over `<value>` finds its span after a save of `<value>==` plus an invisible character; the exact row is unchanged (question 1).
- [ ] Fix, in `fingerprintRow` only: the folded spelling sets trailing `=` aside after the fold, so a value whose padding is
  followed by an invisible character or a space gets the research row of its unpadded, folded spelling.
- **Mutation rows (RS-F1-1..2):** fold after the strip only (today's order) → the composed cases red; strip only one `=` → the
  `==` case reds.

### Task 2. F2: joiners fold to a space in the registered lookup

- [ ] Red, at the storage door: a saved spaced value `alpha bravo charlie delta` (fixture words, at least `RUN_MIN_BYTES`);
  asks carrying it as a URL query (`?q=alpha+bravo+charlie+delta`) in the ask text and in a seed, as a joined option
  (`--label=alpha_bravo_charlie_delta`), hyphenated, and with the three joiners mixed. Each stores no readable copy, records
  `refused` with check `mask` (a seed: `seed` with reason `secret` at its index) and counts one egress refusal. Today each is
  stored readable and `recorded`.
- [ ] Red, at the owner: a saved value with no space and its own `-` or `_` (`sk-abc_def` shape, fixture) is still found in
  text spelled as saved, and in text spelled with spaces; a value saved before the change is found after the boot refresh.
- [ ] Fix: `registeredSpelling(text, trimEdges)` in `shared/research.ts`: NFKC, strip ignorables, each `+`, `_` and `-` to a
  space, collapse Unicode white space, trim. `fingerprintRow`'s research spelling and `maskRegisteredTokens`' text spelling and
  its per-part projection read it; `storageSpelling` stays the shared-mask path's spelling, unchanged (question 2). If the boot
  refresh adds a research row only where none stands, the tag moves to `research-v2:` so every saved value gets the new
  spelling at the next start; measured at the build and said in the note.
- **Mutation rows (RS-F2-1..5):** drop `+`, `_` or `-` from the joiner class (three rows); fold joiners on the saved side only;
  fold them on the text side only → red each.

### Task 3. The fetcher's vocabulary

- [ ] `shared/research.ts`: `FETCH_LANE_REASONS = ['sign-in-dark']`, joined into `FetchRefusalReason`; `FETCH_FAIL_REASONS`
  (`resolve-failed`, `connect-failed`, `tls-failed`, `timeout`, `redirects`, `bad-redirect`, `content-type`, `child-failed`), each a
  log reason; `RESEARCH_PAGE_TYPES` (`text/html`, `text/plain`, `text/markdown`, `text/x-markdown`, `application/json`, and a
  `+json` suffix); `RESEARCH_FETCH_USER_AGENT`, one fixed literal that names the product and no operator.
- [ ] Red: `research-fetch-hop.test.ts` pins each list is closed and disjoint from `FETCH_URL_REASONS` and
  `FETCH_ADDRESS_REASONS`, and `research-callers.test.ts` keeps the user agent in one source.

### Task 4. The deciders: sign-in first, then the hop

- [ ] Red: `research-fetch-target.test.ts`: `FetchTargetFacts.signedIn: false` refuses `sign-in-dark` before every other reason,
  a URL that would pass included; `true` changes no other answer.
- [ ] Red: `research-fetch-hop.test.ts` over `fetchHopVerdict(state, answer)` (L1, C5, pure): a 2xx page of an allowed type is
  the page; a 2xx of another type is `content-type`; a 301, 302, 303, 307 or 308 with a `Location` is `follow` with the absolute
  URL resolved against the current one; a redirect with no or an unparsable `Location` is `bad-redirect`; the sixth redirect is
  `redirects`; any other status is a page with that status and no text; a child failure answers its own reason. The decider
  never resolves and never connects.
- **Mutation rows (RA-FETCH-1..7):** `sign-in-dark` after the URL checks; allow a sixth redirect; follow a redirect without
  re-checking (answer `page`); accept an unlisted type; take a relative `Location` as absolute; keep the text of a non-2xx;
  drop `+json` → red each.

### Task 5. The port

- [ ] `PageFetcher` in `researchPorts.ts`, declared by the lane: `fetch(url: string): Promise<PageFetchAnswer>`, where the
  answer is `{ kind: 'page', url, host, status, contentType, text, sha256, cut }` (text at most 64 KiB, `cut` when the page
  or the text was cut), `{ kind: 'refused', reason: FetchRefusalReason }` or `{ kind: 'failed', reason: FetchFailReason }`.
  Its failure contract: it never throws; every hop's refusal and every failure is one of the closed reasons; a page answer's
  fields are exactly what a `research_pages` row holds, so PR 5's door writes it as it comes. `NameResolver.lookup(host)`
  answers every address or `'failed'`, once per call.
- [ ] Red: a type-level case pins the page answer's fields against the store's page insert shape (PR 5 adds the insert).

### Task 6. The adapter: every hop through the deciders

- [ ] Red: `research-fetcher.test.ts`, the adapter over a stub resolver, a stub child and fixture facts:
  - **each address class refuses**, one case each, with no child started: loopback (IPv4 and IPv6), the private ranges,
    link-local with the metadata address, the shared range, unique local IPv6, IPv6 link-local, multicast (both), unspecified
    (both), a documentation and a benchmarking range, the reserved range and the broadcast address, and the embedded forms
    (mapped, compatible, NAT64, 6to4, Teredo); a name answering one global and one private address refuses;
  - **a redirect into one** refuses at that hop, and the child is never told to connect there;
  - **a second resolve never happens**: the resolver is asked once per hop; a resolver that answers a global address first
    and a private one after (rebinding) still sees one call, and the child is told to connect to the checked address, with
    the name as the TLS server name and the `Host` header;
  - **a URL whose path or query carries a fleet name or a credential** refuses before any lookup: a project name, a branch, a
    session id, the fleet box's host name, a remote's owner, a registered secret, a signed link's parameters;
  - **a fetch while sign-in is dark** refuses `sign-in-dark` before any lookup, read at every fetch (armed, then dark between
    two fetches, refuses the second);
  - **the server's own** addresses and names refuse; `own` unmeasured refuses every fetch;
  - the whole fetch is bounded at 20 s across its hops; a child that does not answer is killed and answers `timeout`;
  - the answer carries no reason to anything but the caller, and the adapter writes no log line naming a URL or a host.
- [ ] `researchFetcher.ts`: sign-in, `fetchUrlVerdict`'s half through `fetchTargetVerdict` after one lookup, the child told
  `{ connect: address, port, servername: host, url }`, its answer through `fetchHopVerdict`, at most five redirects. It makes
  no decision of its own. `researchResolver.ts`: the system resolver, every address, a bound, no cache.
- **Mutation rows (by the runner):** resolve again before connecting; connect by name; skip the check on a redirect; read
  sign-in once at construction; check only the first address → red each.

### Task 7. The child: bytes parsed apart from the authority

- [ ] Red: `research-fetch-child.test.ts`, the real child against servers on the loopback address, given to it directly:
  - it connects to the address it was given and never resolves (its lookup throws if called);
  - over TLS it verifies the certificate against the server name: a self-signed certificate for the name refuses `tls-failed`;
  - it sends `GET` only, the fixed user agent, no cookie, no `Authorization`, and accepts `gzip`, `deflate` and `br`;
  - **a compressed body past the cap** (a gzip and a brotli bomb, each over 2 MiB after decoding) stops at 2 MiB decoded,
    answers `cut`, and the child's resident memory stays bounded;
  - an HTML page answers its text (scripts, styles and tags removed, entities decoded, white space collapsed), cut at 64 KiB
    with `cut`, and the sha256 of the kept text; a redirect answers its status and `Location` only;
  - it starts with an empty environment (no proxy setting reaches it) and holds no descriptor but its three pipes.
- [ ] `researchFetchChild.ts`: `node:http`, `node:https`, `node:zlib`, `node:crypto` only; one request line in, one answer
  line out; the HTML text extraction is a small bounded function in this file, no new dependency (question 7). The adapter
  starts one child process for each hop it checked (at most six a fetch), through the existing bounded stdin spawner, with
  `env: {}`, and kills it at what is left of the fetch's deadline. (This line said "one child per fetch" until the fix round
  of call 3919, which approved the process a hop; see the approved adjustment under "Deviations found".)
- [ ] `research-callers.test.ts`: the child's imports are pinned to those four modules and nothing under `server/src` but the
  research vocabulary; the adapter, the resolver and the child join `RESEARCH_CALLERS`; the hop decider joins
  `RESEARCH_MODULES`; the egress census names the three as the research lane's one egress, which nothing else in the lane
  imports.
- **Mutation rows (by the runner):** cap before decoding instead of after; drop the TLS server name; inherit the parent's
  environment; follow a redirect inside the child → red each.

### Task 8. The facts: the server's own, and the fleet names PR 3 could not measure (D-9353)

- [ ] Red: `research-facts.test.ts`: `fleetNamesOf` gains each project's remote owner and repository from the repo cells
  (`named` gives both, `absent` gives none, `unmeasured` or a project with no cell makes the whole list `unmeasured`), and the
  fleet box's host name from the agent's ready report (absent or unreadable: `unmeasured`). The shadow ask door reads the same
  list, so it refuses `fleet-names-unmeasured` until both are measured (question 5).
- [ ] Red: `research-own-facts.test.ts` over `researchOwnOf(sources)`: the server's interface addresses, the fleet box's
  reported interface addresses, and the addresses the console's origin host and relying-party name resolve to; the names are
  the origin host and the relying-party name. Any source that fails answers `unmeasured` (question 6).
- [ ] The agent's ready frame gains one additive field, the fleet box's host name and interface addresses, with one reader in
  `remote/client.ts`; an older agent omits it and reads `unmeasured`. No `FLEET_PROTO` bump. Read only by the research facts;
  never logged, never on a wire to the console.
- [ ] `server.ts`: the research sources read `currentProjectRepos()` and the agent's report (packet to the file's holder).
- **Mutation rows (by the runner):** an `unmeasured` repo cell read as none; the agent's field absent read as an empty list;
  one failed own source dropped instead of `unmeasured` → red each.

### Task 9. The spec rows, the census and the note

- [ ] Spec: rows of Tables 11.1a to 11.1e for `PageFetcher`, `NameResolver`, the adapter, the child and the hop decider (never
  a door before its code); Table 11.6 per question 4; Table 3.9c's page row unchanged.
- [ ] Rings data for each new file; `RESEARCH_MUTANT_SETS` and the floors; the single-definition home of the user agent.
- [ ] Note `docs/superpowers/programs/overlord/w344-fetcher.md`: the storage fixes and their mutation rows, what was built,
  the rulings, the residuals, and what PRs 5 and 6 inherit (the fetch door and its page writes, the per-question fetch count,
  the composition of the adapter, the `fetch-refused` row if moved).

## Refusal words and answers, with their codes (Table 11.6)

| Word | Code | Door | Status |
|---|---|---|---|
| `egress-refused` | 403 | the ask door (live arm, PR 6); in shadow recorded only | on `main`; F1 and F2 add refusals it records |
| `fetch-refused` | 403 (proposed) | the research body's `fetch` door | question 4: joins `shared/refusal.ts` and Table 11.6 with PR 5's door; this pull request's port answers the closed reason, never an HTTP word |
| `sign-in-dark` | none | a log reason of the fetcher, not a word any door answers | new in `shared/research.ts` |

No word joins `shared/refusal.ts` in this pull request under question 4's recommendation.

## Open questions, each with my recommendation

1. **F1's exact row.** The exact fingerprint (the transcript masker's, and the box answer's `len`) also keeps `==` before a
   trailing invisible character. (a), recommended: fix the research row only, which is the storage door the edge names; carry
   the exact row to a follow-up with the transcript masker's owner, because changing it moves the box fingerprint wire. (b): fix
   both rows here.
2. **F2's place.** (a), recommended: a registered-lookup spelling, `registeredSpelling`, that folds `+`, `_` and `-` to a space,
   read by both sides of the registered lookup; `storageSpelling` stays the shared-mask path's spelling. (b): change
   `storageSpelling` itself. (b) would also fold the joiners inside the normalized spelling the shared shapes read, and a
   shaped key whose own `-` or `_` the shape needs would stop matching there (a zero-width split shaped key, today masked
   through that spelling).
3. **Who resolves.** (a), recommended: the server resolves through `NameResolver`, decides with `fetchTargetVerdict`, and the
   child only connects to the checked address and parses; a rebinding resolver cannot be asked twice. (b): the child resolves
   and reports the addresses back. (a) keeps every decision and every lookup out of the process that reads web bytes.
4. **Where `fetch-refused` joins.** PR 2's note put it in PR 4. Its HTTP code is answered by the body's `fetch` door, which needs
   PR 5's key binding (`not-your-question`, `question-closed`). (a), recommended: the word joins `shared/refusal.ts` and Table
   11.6 with PR 5's door; this port answers the closed reason only. (b): join now, with no route answering it.
5. **Unmeasured fleet names in the shadow ask.** Closing D-9353 adds two sources to the list the shadow ask door reads. (a),
   recommended: the same fail-closed rule as PR 3: until both are measured every ask records `fleet-names-unmeasured`, which in
   shadow refuses and counts, and the fleet box updates first in a rollout. (b): the fetcher alone reads the two new sources.
6. **The fleet box's names and addresses.** (a), recommended: one additive field on the agent's ready frame (its host name and
   interface addresses), one reader; the link's peer address stays as `measurePeer` keeps it, compared and dropped. (b): a
   `ccd` read verb through the existing exec path.
7. **HTML to text.** (a), recommended: a small bounded extractor in the child, no new dependency (a dependency change runs the
   full suite and adds a supply-chain edge). (b): a parser package.
8. **Composition.** (a), recommended: the adapter is built and tested but not composed in `index.ts`; PR 5's `fetch` door
   composes it with the facts. The fleet-name sources are composed now, because the shadow ask reads them. (b): compose the
   adapter now behind the gated row.
9. **A deviation block.** Rulings (a) on questions 1, 4 and 8 each depart from a sentence of the spec, the brief or PR 2's note;
   I ask for a block of three numbers and use only those I need.

## Scope limits

- No route, no lane row, no Settings row, no migration. Nothing composes the fetcher in production (question 8).
- No test reaches an outside host; the child's tests use loopback servers given to it directly.
- Never the quiz, a history writing form or the live home; fixtures only. No history gate-code file is touched.
- No file under `docs/superpowers/programs/` or `docs/superpowers/plans/` is edited except this plan (new) and the note (new).
- Nothing names the approval files in prose.

## Deviations found

The coordinator's go (call 3826) ruled all nine questions (a) and issued D-9477 to D-9479.

- **D-9477** (ruling 1). F1 is closed in the research row only. The exact fingerprint keeps its first strip of trailing `=`,
  so a value saved as `<value>==` followed by an ignorable or a space keeps an exact row of that whole spelling: the
  transcript masker and the box answer's `len` read it, and changing it moves the box fingerprint wire. The research row,
  which the storage door reads, sets the padding aside again after the fold. The exact row is carried to ticket
  `w2r-pr4-exact-row-carry`, with the transcript masker's owner.
- **D-9478** (ruling 4). `fetch-refused` is not added to `shared/refusal.ts` or to Table 11.6 in this PR: no door answers it
  yet, and a row in that table names a door that answers it. It joins both with PR 5's body fetch door, the first door that
  answers it. Table 11.6 is unchanged here.
- **D-9479** (ruling 8). The fetcher (`researchFetcher.ts`, with `researchResolver.ts` and the child `researchFetchChild.ts`)
  is built and tested in this PR but composed by none: no file in `server/src` imports it (`research-callers.test.ts`'s
  `FETCH_EGRESS` census), and PR 5's body fetch door composes it with `processFetchChild` and `systemResolver`. The fleet-name
  sources the shadow ask reads (the repo cells and the fleet box's names) are composed now, in Task 8.

A deviation found in the build beyond these is reported to the coordinator as `D-TBD-<slug>`; I invent no number.

**Approved adjustment, with no number (the coordinator's fix round, call 3919).** The build's first child (its own long-lived
spawn, one a fetch) put a ninth spawner past the process-spawner census's ceiling of eight, which may only shrink. The child
now runs as one isolated process for each hop the parent checked, through the existing bounded stdin spawner
(`shared/spawn.mjs#boundedStdinSpawn`); no spawner is added. The coordinator accepted it and ruled that the allocation is
spent, so it takes no number. Its bounds (the task note names the tests that pin them):

- at most six processes a fetch (the first request and five redirects), each started only after its hop passed
  `fetchTargetVerdict`, and none after the link is killed or the fetch's deadline has passed;
- each with an empty environment, its own process group and three pipes; one request line in, then EOF; one answer line out,
  capped at 1 MiB, and flushed before the process exits (review 5230's S3);
- each bounded by what is left of the fetch's 20 s deadline: TERM to the group there, KILL 200 ms later;
- the parent still makes one lookup a hop, reads the facts once a fetch and tells the child only the checked address.

**Carried to PR 5 (review 5230's S5, the coordinator's fix round, call 3919).** C93 refuses every address measured for each
connected agent. This PR's own facts take the fleet box's addresses from its own interface list (ruling 6) and do not add the
address the server measures for the agent's link. C93 is not changed and the verdict here is not changed. Before PR 5 turns
fetching on, that coverage is resolved and verified: the link's measured address joins the own facts, or a measurement shows
the interface list already holds it.
