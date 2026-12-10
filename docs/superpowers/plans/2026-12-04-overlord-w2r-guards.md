# Overlord W2r PR 2: the guards, with no egress (C91 to C93) (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> File text goes through the Edit and Write tools only, in the session and in every subagent's brief.

**Goal:** Every check the research lane will rest on exists, pure and mutation-tested, before anything can leave: the
address rule, the fleet-name rule, the question's and the record's checks, the `researcher` role with its surface, its null
card, its constitution and its sandbox properties, the session hook's silence for that role, and the transcript closure.
Nothing in this pull request fetches, searches, asks or starts a body. The lane stays dark: no route, no row, no switch.

**Architecture:** Four pure L1 deciders in context C5 (Coordination), one L0 vocabulary file, one extension of the address
classifier the decision model already owns, one L0 move of the suffix traps, a pinned public suffix list read by one pure
registrable-domain reader, one new row in `FLEET_ROLES` and the readers that enumerate it, one hook arm, one `roleOf` arm, and
the history closure. No caller wires a decider to a route in this pull request: PR 3 (the ask door, in shadow) and PR 4 (the
fetcher) are their first callers.

**Spec:** `docs/superpowers/specs/2026-11-09-overlord-design.md` §3.9 (C88 to C95, Tables 3.9a to 3.9e) and §14's list "R24's
pull requests, guards first", item 2, which is this pull request's scope. Approved by the operator on item 901; design merged
in #4130. PR 1, the reader doors (C94), merged as #4157.

**Harness:** This piece adds one line of dependence on the coding harness, by design and as a swappable line (C90): the
`researcher` surface names the harness's web search as its one built-in tool. Every check that bears on safety is the
product's own code. The measurement (Task 14) is what lets the design rest on that line.

## In short

- **No egress.** No route, no fetch, no DNS lookup, no body start, no Shadow lanes row. Every new decider has no caller outside
  its tests until PR 3. A census test pins that (`research-callers.test.ts`, the shape of `relay-callers.test.ts`).
- **Four deciders, each pure and total, each with a mutant set and a floor** in `server/test/sim/mutation-floors.json`:
  `fleetNameHits`, `fetchTargetVerdict` (with its URL half `fetchUrlVerdict`), `researchQuestionVerdict`,
  `researchRecordVerdict`.
- **One classifier, two verdicts.** `decisionModel.ts`'s parsers gain the classes they lack and a second question,
  "is every address global unicast". First, the decision model's address cases pin that IPv4 link-local, the shared range and
  multicast stay not private (beside the existing pin that IPv6 link-local is private), so its answers do not move.
- **The suffix traps move to L0** so an L1 decider can read them, and the refused subset is named beside the list.
- **A pinned public suffix list**, the ICANN section only, read by one pure `registrableDomainOf`.
- **The `researcher` role:** its `FLEET_ROLES` row with `RESEARCHER_SURFACE`, the null card, its constitution, its launch
  projection, and the sandbox check's property list for it with `start-context`.
- **Silence:** the session hook prints nothing at any of its four print sites for a `researcher`; `roleOf` reads the role
  from the research lane's row, before the child mark.
- **Transcript closure:** the history store skips the `overlord-research` project (the history programme's, asked first), the
  history door refuses it as a target, and the board's rows for a research body carry state only.
- **A measurement, after the go:** the harness's web search fetches nothing from the body's host, the profile offers no other
  built-in tool, and a denied web fetch stays denied. Run in a fixture home against the rig's mock, never against a live
  box's own sessions.

## Measured on `main` (`09b230cddfff2ce2dfda61fbc7e270e6eeb64004`)

| Name | Where | What it is today |
|---|---|---|
| `ipv4`, `ipv6`, `isLiteralHost`, `isPrivateAddress` | `server/src/coord/decisionModel.ts` (L1, C5) | the one address parser and classifier. Private = loopback, 10/8, 172.16/12, 192.168/16, fc00::/7, fe80::/10; a mapped IPv6 reads as its IPv4. Link-local IPv4, 100.64/10, multicast and every special range read "not private" |
| `DM-ADDR-*`, the address cases | `server/test/decisionModelCases.ts`, `server/test/sim/decisionModelSets.ts` | the decision model's address cases and their mutants |
| `PUBLIC_SUFFIX_TRAPS` | `server/src/auth/webauthn.ts` (L3: it imports `node:crypto`) | nine suffixes refused as a passkey scope. Its header: "not a public suffix list and must not grow into one" |
| `ARTIFACT_PUBLIC_SUFFIXES` | `shared/artifacts.ts` | an accept list, "never derived from `PUBLIC_SUFFIX_TRAPS`" (the opposite direction) |
| `privateNameHits` | `shared/private-names.mjs` | the hashed private-name list's matcher |
| `decisionEgressOf` | `decisionModel.ts` | the decision model's own use of `privateNameHits` over a list state (`none`, `unreadable`, `list`) |
| `redactShapedCount('egress', …)` | `shared/redact.mjs` | the shape half of the egress mask; the value half is `accounts/mask.ts`'s `SecretMasker` (L3) |
| `egress-refused` | `shared/refusal.ts` (403), Table 11.6 | one word, no detail. The count and throttle are not on `main`: W2's relay and W2r's ask door share them, and whichever lands first builds them (§14). PR 3 here, or W2's relay |
| `FleetRole`, `FLEET_ROLES`, `LaunchSurface`, `OVERLORD_SURFACE` | `shared/fleetRoles.ts` (L0, K) | seven roles; `surface` is non-null on `overlord` alone |
| `launchRowOf`, `launchDigestOf` | `server/src/continuity/launchProfile.ts` | the one projection; `ccd/lib/launch-profiles.json` is held byte-equal by `launch-profiles-file.test.ts` |
| `CardRenderer`, `CARD_RENDERERS` | `shared/continuity-card.ts` | five values; `renderCard` in `server/src/continuity/card.ts` |
| `SANDBOX_PROPERTIES`, `START_LOAD_KINDS` | `shared/overlord-sandbox.ts` (L0, K) | one property list for every role; six loads kinds |
| `expectedSurfaceOf`, `sandboxVerdict` | `server/src/continuity/sandboxCheck.ts` (L1, C3) | the check, against a role's surface |
| `roleOf`, `RoleFacts`, `roleFactsOf` | `server/src/roleOf.ts` (L1, C3) | `auditBody` and `replayBody` before the child mark, both fixed false until their lanes bring readers |
| the start arm, `_hook_door_delta`, `_hook_roster_wake`, `_hook_anchor_owed` | `ccd/session-hook.sh` | the four print sites of §14 item 2. `CCRC_LAUNCH_PROFILE=<role>:<digest>` is in a surfaced session's environment (the surface arm reads it) |
| `walkTranscripts`, the drain's `.project` read | `ccd/history/sweep.mjs` | the sweep walks `<home>/projects/<slug>/*.jsonl`; a family takes `$REG/<id>.project`, `''` when absent or unreadable |
| `readOverlordHistoryRequest`, `targetOf` | `shared/overlordHistory.ts` | the history door's request reader: target `all`, `project` or `session` |
| `overlordBoard.ts` listing | `server/src/coord/overlordBoard.ts` | the board's session listing is `{ id, status }` only |
| the refusal table suite | `server/test/single-definition/refusal-table.test.ts` | every Table 11.6 word is a route refusal or on `waveMap` with one of `W1a`, `W3`, `W4`, `W4b`, `W5`, `W6` (no `W2r`) |
| the instruction check (a code pattern list, then `passage.instructs`) | nowhere on `main` | §3.8's, a W3 piece (Table 3.7 row `passage.instructs`, wave W3) |
| the capture rig | `server/test/delegation-rig/` (`rig.sh`, `mockapi.mjs`, `scenarios-overlord/ov-door.json`) | W0's rig: a real Claude Code in a fixture home against a local mock API |

## Files, ring and context

| File | Ring, context | Change | Task |
|---|---|---|---|
| `server/src/coord/decisionModel.ts` | L1, C5 | `addressClassOf`, `isGlobalUnicast` beside `isPrivateAddress`, on the same parsers | 1 |
| `server/test/decisionModelCases.ts`, `server/test/sim/decisionModelSets.ts` | test | the characterization pins first, then the new classes' cases and mutants | 0, 1 |
| `shared/suffixTraps.ts` (new) | L0, K | `PUBLIC_SUFFIX_TRAPS` moved here whole, and `FETCH_REFUSED_SUFFIXES`, the named subset, beside it | 2 |
| `server/src/auth/webauthn.ts` | L3, auth | imports the list; its header comment moves with it | 2 |
| `server/src/coord/researchSuffixes.ts` (new) | L0-shaped data in C5 | the pinned ICANN section of the public suffix list, as a frozen array, with its provenance header | 3 |
| `server/src/coord/registrableDomain.ts` (new) | L1, C5 | `registrableDomainOf(host)`: the ICANN rules, wildcards and exceptions | 3 |
| `shared/research.ts` (new) | L0, C5 | `RESEARCH_PROJECT`, field types, the bounds of Table 3.9c, the short common-word list, the question and record shapes, the deciders' words, `RESEARCH_MOVES` is NOT here (PR 3) | 4 |
| `server/src/coord/researchNames.ts` (new) | L1, C5 | `fleetNameHits` | 5 |
| `server/src/coord/researchFetchTarget.ts` (new) | L1, C5 | `fetchUrlVerdict`, `fetchTargetVerdict` | 6 |
| `server/src/coord/researchQuestion.ts` (new) | L1, C5 | `researchQuestionVerdict` | 7 |
| `server/src/coord/researchRecord.ts` (new) | L1, C5 | `researchRecordVerdict`, the value grammars, the span words | 8 |
| `server/test/research-*.test.ts` (new), `server/test/sim/researchSets.ts` (new) | test | the cases and the mutant sets | 1 to 8 |
| `server/test/sim/mutation-floors.json`, `server/test/mutation-floors.test.ts` | test | one floor per decider; the sets registered | 1 to 8 |
| `shared/refusal.ts`, `server/test/single-definition/refusal-table.test.ts` | L0, test | per question 3 | 9 |
| `shared/fleetRoles.ts` | L0, K | `researcher` row, `RESEARCHER_SURFACE` | 10 |
| `shared/continuity-card.ts`, `server/src/continuity/card.ts` | L0, L1 C3 | the null card | 10 |
| `ccd/lib/researcher-constitution.md` (new) | fleet file | the fixed researcher constitution | 10 |
| `server/src/continuity/launchProfile.ts`, `ccd/lib/launch-profiles.json` | L1, fleet | a surface with no reader types renders no `--agents`; the projection's new row | 10 |
| `shared/overlord-sandbox.ts`, `server/src/continuity/sandboxCheck.ts` | L0, L1 C3 | per-role property lists; `start-context`; a loads kind for it (question 4) | 10 |
| `ccd/session-hook.sh` (+ `ccd/lib/transcript.jq` if the loads kind needs it) | hook | the researcher arm at four print sites; the loads kind's measurement | 10, 12 |
| `server/src/roleOf.ts` | L1, C3 | `researchBody` fact, the arm before the child mark | 11 |
| `shared/overlordHistory.ts` | L0, C5 | the request reader refuses the research project as a target | 13 |
| `ccd/history/sweep.mjs` (and maybe `ccd/history/lib.mjs`, question 1) | history | the store's skip of the research project | 13 |
| `server/test/delegation-rig/scenarios-overlord/ov-researcher-*.json` (new) | test rig | the measurement's scenarios | 14 |
| `docs/superpowers/specs/2026-11-09-overlord-design.md` | spec | Table 11.6 (question 3), Table 3.3.9a's `researcher` row, the rows of Tables 11.1a to 11.1e for the pieces built here | 9, 10, 15 |
| `docs/superpowers/programs/overlord/w317-guards.md` (new) | note | what the ledger should learn | 15 |

Every test file the tasks add is new except those named. Many existing suites enumerate `FLEET_ROLES` or `CARD_RENDERERS`
(`fleet-roles.test.ts`, `role-of.test.ts`, `launch-profiles-file.test.ts`, the card and timer vocabularies); Task 10 updates
each one a new row reds, and names them in its commit.

## Claims (read from the claims list at 2026-12-04, before any edit)

Free now, to take at the go, all in one claim: every file of the table above except the four below.

Held by run 4783 (auto-start build 1, its pull request #4136 in its final run), and needed by Tasks 9, 10 and 15:

| Claim | Path | Plan |
|---|---|---|
| 9017 | `docs/superpowers/specs/2026-11-09-overlord-design.md` | take after #4136 lands; Tasks 9, 10 and 15 edit it last, so the code tasks do not wait |
| 9017 | `server/test/single-definition/refusal-table.test.ts` | same; touched only if question 3 is answered (b) |
| 9020 | `shared/refusal.ts` | same; touched only if question 3 is answered (b), or for the `egress-refused` comment |
| 9002 | `server/src/coord/overlordBoardRead.ts` | not edited: Task 13's board test reads the board's composition through `overlordBoard.ts` |

If #4136 has not landed when the code tasks are done, I mail its holder a peer packet for the spec rows (peer protocol), and
never edit a held file.

## Tasks, in build order

Each task is red first: its test is written and run against the tree before the code, and must fail for the stated reason.
Each decider's mutation row is run through `server/test/sim/` (the `MutantSet` form of `decisionModelSets.ts`) with a floor in
`mutation-floors.json`; a one-off guard outside a decider is proven with the coordinator's mutation runner instead. Every
test runs through `ccrc test -- …`.

### Task 0. Pin the decision model's address answers (characterization, green on `main`)

- [ ] Add to `decisionModelCases.ts`: `isPrivateAddress(a, false)` is false for an IPv4 link-local address (the cloud
  metadata address among them), the shared range's bottom and top edges (each built in the test from its octets, because
  the publishing hook and the topology scan refuse a written address of those ranges), two IPv4 multicast addresses,
  `ff02::1`, `ff05::2`; true for `fe80::1` (the existing pin, kept); and the same false answers under `loopbackOnly`.
- [ ] Run on `main`'s code: green. Commit alone ("characterization: the decision model's address answers").
- **Mutation row:** DM-ADDR-3, `isPrivateAddress` also answers true for `169.254/16` → red (case "link-local IPv4 stays not
  private"). DM-ADDR-4, the same for `100.64/10` → red.

### Task 1. The classifier's new classes, and the opposite question

- [ ] Red: `research-addresses.test.ts` asks `addressClassOf` and `isGlobalUnicast` over one table, every class with at
  least two members and both edges of each range: loopback, unspecified (`0.0.0.0/8`, `::`), private v4, shared
  (`100.64/10`), link-local v4 (`169.254/16`, the metadata address among them), multicast v4 (`224/4`) and v6 (`ff00::/8`),
  the special-purpose ranges of the IPv4 and IPv6 registries (`192.0.0/24`, the three documentation nets, `198.18/15`,
  `240/4`, broadcast; `2001:db8::/32`, `100::/64`, `2001::/23`'s reserved part, `fec0::/10`), unique local, link-local v6,
  and every IPv6 form that embeds an IPv4 address: mapped (`::ffff:0:0/96`), compatible (`::/96`), NAT64 (`64:ff9b::/96`,
  `64:ff9b:1::/48`), 6to4 (`2002::/16`) and Teredo (`2001::/32`). `isGlobalUnicast` is true only for `global`, and false for
  anything unparseable, a name included. Fails: neither function exists.
- [ ] Add `addressClassOf(address): AddressClass` (a closed word list in `shared/research.ts`) and `isGlobalUnicast` beside
  `isPrivateAddress`, on the same `ipv4` and `ipv6` parsers. `isPrivateAddress` is not changed (Task 0 holds it).
- [ ] A comment beside them records why two verdicts over one classifier are legitimately different: the opposite safety
  direction (the decision model wants a local endpoint private; the fetcher wants every address global).
- **Mutation rows (RA-ADDR-1..8):** drop each embedded-IPv4 form (5), drop the shared range, drop link-local v4, turn the
  allowlist into a denylist (`isGlobalUnicast` answers true for an unparsed address). Each reds a named case.

### Task 2. The suffix traps move to L0, and the refused subset is named

- [ ] Characterization: `auth-webauthn` cases over `rpIdProblem` stay green through the move (they pin the list today).
- [ ] Red: `suffix-traps.test.ts`: `FETCH_REFUSED_SUFFIXES` is a subset of `PUBLIC_SUFFIX_TRAPS`; it holds the tailnet,
  dynamic DNS and tunnel suffixes (`ts.net`, `tailscale.net`, `duckdns.org`, `nip.io`, `sslip.io`, `ngrok.io`, `ngrok.app`,
  `trycloudflare.com`); it does not hold `github.io`; each list is defined once (a `single-definition` scan in its area
  file).
- [ ] Move the list to `shared/suffixTraps.ts` with its header comment; `webauthn.ts` imports it. A move commit changes only
  the import; the subset is a commit of its own.
- **Mutation row:** add `github.io` to the subset → red; drop `duckdns.org` from it → red.

### Task 3. The pinned public suffix list

- [ ] Red: `registrable-domain.test.ts`: `registrableDomainOf` answers `example.co.uk` for `a.b.example.co.uk`; `github.io`
  for both `a.github.io` and `b.github.io` (ICANN rules only, so a hosting provider's subdomains are one domain, as C92
  asks); honours a wildcard rule and its exception (the list's `*.ck` and `!www.ck`); answers null for a bare suffix, an
  address literal and a single label; folds case and a trailing dot. A provenance test: the module's header names the
  source and its sha256, and the array is the ICANN section's rules in file order with comments and blank lines removed
  (a count and a first and last rule pinned).
- [ ] `researchSuffixes.ts`: the ICANN section as a frozen string array (question 6 for the source). `registrableDomain.ts`
  reads it into a set once at module load.
- **Mutation rows (RA-PSL-1..3):** ignore exceptions; ignore wildcards; read the private section's `github.io` as a suffix
  → red each.

### Task 4. The vocabulary, `shared/research.ts`

- [ ] `RESEARCH_PROJECT = 'overlord-research'`; `RESEARCH_FIELD_TYPES` (`number`, `date`, `version`, `yes-no`, `url`,
  `choice`, `text`); `RESEARCH_BOUNDS` (600 characters, 8 fields, 8 options, 5 seeds, 280 characters of `text`, 3 sources a
  field, 400 characters a span, and Table 3.9c's starred values as named constants); `RESEARCH_COMMON_WORDS` (the short
  common-word list); the question and record wire shapes; the deciders' closed words (`AddressClass`, the fetch refusal
  reasons, the record's malformed reasons, the field words `verified`, `corroborated`, `sourced`). Pure vocabulary, no
  import. Derived-enumeration discipline: each list `as const`, its type derived.
- [ ] Its test is the deciders' tests; no separate red step (a vocabulary file has no behaviour).

### Task 5. `fleetNameHits`

- [ ] Red: `research-names.test.ts`. Input: the text, a `FleetNames` value (the names the caller measured, each with its
  kind) and the operator's public-repository set. Cases: a project name, a programme slug, a session id, an account name, a
  host name, the console origin's host and the relying-party name, the box's user and home path, a remote's owner and
  repository, a branch name; each refused as a whole token and as a whole hyphenated name; a name inside a longer token is
  not a hit (`project-a` does not hit `project-ab`); a name under four characters, or on `RESEARCH_COMMON_WORDS`, hits only
  as a whole hyphenated name, never as a token, so "the main branch" passes when a branch is named `main`, while a fleet
  name `lane-a-main` hits where it stands whole; a repository on the public set does not hit, nor its URL; case is
  folded; tokens split on every character that is not a letter or a digit (Unicode letters included). Answers the list of
  hits (kind and index), never the name itself in any word a caller could echo.
- [ ] Pure, total, no I/O. Who gathers `FleetNames` is PR 3's (question 4 decides whether `start-context` needs it now).
- **Mutation rows (RA-NAME-1..6):** drop the whole-hyphenated-name match; match substrings; skip the short-name rule;
  skip the common-word rule; ignore the public set; stop folding case → red each.

### Task 6. `fetchUrlVerdict` and `fetchTargetVerdict`

- [ ] Red: `research-fetch-target.test.ts`, one case per refusal reason, then the accept path:
  - the URL half (`fetchUrlVerdict`, no resolution): scheme not `http` or `https`; a port other than 80 or 443; a user
    part; an address-literal host (v4, v6, bracketed, the decimal and octal spellings a URL parser accepts); a host that
    fails normalisation (trailing dot removed, IDN to its ASCII form, then re-checked); `localhost`, a single label, `.local`,
    `.internal`, `.home.arpa`; a suffix in `FETCH_REFUSED_SUFFIXES`; the console's origin host and relying-party name; a name
    on the operator's blocklist; a host, path, query or fragment whose tokens hit `privateNameHits` or `fleetNameHits`; a
    URL the secret mask changes; a query parameter shaped like a credential (a signature, a token, an expiry of a signed
    link, from one closed list of parameter shapes);
  - the address half (`fetchTargetVerdict`, over the URL and its resolved addresses): no address; any address not global
    unicast (Task 1); any address the server measures for itself, for an agent, or that its exposure records; the server's
    own public addresses unmeasured → refused; an address the classifier cannot parse → refused.
  - the accept: `https://docs.example.org/a?b=c` with one global address.
  Each refusal answers one closed reason (for the research log, PR 3) behind the one body word `fetch-refused`.
- [ ] Pure; the facts (`blocklist`, `ownAddresses: readonly string[] | 'unmeasured'`, `exposure`, the name list state, the
  fleet names, the mask) arrive as arguments. It makes no decision a later adapter repeats: PR 4's fetcher asks it at every
  hop and connects only to an address it passed.
- [ ] The fix rounds' additions (reviews 4893 and 4905, calls 3286 and 3311):
  - every URL also passes the `overlord-only` check (round 1, A1), over the host, the decoded parts (a query's `+` read as a
    space), the raw URL and the raw URL decoded;
  - the mask and the three name checks read the host in every spelling it parses to (round 1, F1, and round 2, A1): as
    parsed, percent-decoded, as Unicode, each NFKC case folded, and as the URL spells it with its case kept (round 2, F1: the
    masker's key shapes are upper case and the parser lower-cases the host);
  - the console's names, the blocklist and the fleet names are each a list or `'unmeasured'`, which refuses with its own
    word (round 1, C1);
  - an own address no key can be made of refuses `own-unmeasured` (round 1, A2), and `addressKeyOf` folds the mapped form,
    so an own address measured in it still matches (round 1, F4).
- **Mutation rows (RA-FT-1..12, and RA-FT-13..51 with the fix rounds):** one per reason row dropped; `ownAddresses:
  'unmeasured'` read as an empty list; `some` for `every` over addresses; each spelling and each fix-round check dropped →
  red each.

### Task 7. `researchQuestionVerdict`

- [ ] Red: `research-question.test.ts`. The shape: `ask` at most 600 characters (code points), `fields` 1 to 8, each a
  name and a type, `choice` with 1 to 8 options, `seeds` at most 5 URLs, no other key; a breach answers `malformed` (the
  door's body shape, PR 3). Then the four checks, in order, any of them answering `egress-refused` with no detail: the egress
  mask changes a field; a field quotes an `overlord-only` entry (an empty list today: the check refuses nothing until W4's
  entries exist, and a case pins that it does run); `privateNameHits` over every field and every seed's host (an
  `unreadable` list refuses; `none` passes, as the decision model's screen reads it); `fleetNameHits` over the same. Then
  every seed passes `fetchUrlVerdict`, else `egress-refused`. The verdict carries each check's own word for the log (PR 3)
  beside the one answer word.
- [ ] Pure; the mask, the lists, the names and the URL facts are arguments. Its facts are the URL's (`QuestionFacts` is
  `FetchUrlFacts`, round 1, A1). The `overlord-only` check reads every seed whole: the raw URL, the raw URL decoded and its
  decoded parts. Every seed's host joins the parts in every spelling the URL rule reads (round 2, F1 and A1). Fleet names
  the caller could not read refuse as their own check (round 1, C1).
- **Mutation rows (RA-Q-1..9, and RA-Q-10..24 with the fix rounds):** drop each of the four checks; skip the seeds' hosts;
  skip `fetchUrlVerdict` on seeds; read an unreadable list as none; lengthen a cap by one; accept an extra key; drop each
  fix-round spelling or check → red each.

### Task 8. `researchRecordVerdict`

- [ ] Red: `research-record.test.ts`.
  - The shape: one entry per declared field and no other, each a value of its type or `not-found`; at most 3 sources a
    field, each a URL and a span of at most 400 characters; a band of `low`, `medium` or `high`; a `text` value at most 280
    characters. Any breach answers `record-malformed` with a closed reason (the log's).
  - The grammars: a `number` (an optional sign, digits, an optional fraction, no exponent, no separators), a `date`
    (`YYYY-MM-DD`, a real calendar day), a `version` (a semantic-version-shaped literal with an optional leading `v`, its
    pre-release and build parts together at most 32 characters, their `-` and `+` included: fix round 1, F2), a
    `choice` among its options, a `url` passing `fetchUrlVerdict`; each has a canonical literal. A `url` value refused for
    a list the caller could not read answers `record-unmeasured` with that list's own word, never `bad-value` (fix round 2,
    F2).
  - The spans: `found` when the span, whitespace folded, is an exact substring of a page the fetcher served for this
    question (pages are an argument: their text and host); else `unfound`. A `number`, `date`, `version`, `url` or `choice`
    field is `verified` only when a found span holds its canonical literal; `corroborated` when found spans holding it come
    from two registrable domains (`registrableDomainOf`); a `yes-no` or `text` field with a found span is `sourced` at most.
    A span from no page, a search result alone included, is never `found`.
  - The instruction check: a `text` or `version` value and every span are passed to an `instructs` argument; flagged text is
    withheld and named by id (question 7). An unfound source's URL passes `fetchUrlVerdict` and its host `instructs`, or the
    source is dropped with its reason (fix round 1, F3). Every text reaches `instructs` as written; the checker folds `-`,
    `.`, `_` and `+` to a space itself, and this decider folds nothing for it (fix round 2).
- [ ] Pure; the record, the question's declared shape, the served pages and `instructs` are arguments. The second-refusal
  rule ("a second refusal ends the question `failed`") is the lane's (PR 5), not this decider's.
- **Mutation rows (RA-R-1..12):** accept an undeclared field; skip a grammar (one row each for number, date, version);
  match spans without folding whitespace; match a span against a page of another question; `verified` for a `text` field;
  `corroborated` from one domain's two hosts; `corroborated` across the private section; skip `instructs` on spans; raise
  a cap → red each.

### Task 9. The refusal words and Table 11.6

- [ ] Per question 3. Under my recommendation (a): no new word joins `shared/refusal.ts` or Table 11.6 in this pull
  request; each joins with the pull request whose route answers it, as §11.6 and C95's last bullet require. The deciders'
  words live in `shared/research.ts`. Table 11.6's `egress-refused` row gains "Research ask (W2r PR 3)" in its door column,
  as §14 item 2 asks, with no new row. The refusal-table suite needs no change.
- **Red check:** the refusal-table suite run before and after: green both, and a case added to `research-question.test.ts`
  pins that the decider's refusal word is the one `REFUSAL_STATUS` key `egress-refused` (so the two cannot drift).

### Task 10. The `researcher` role

- [ ] Red, in order:
  1. `fleet-roles.test.ts`: a `researcher` row exists; not long-lived; `sessionRole` `child`; `cardRenderer` the null card;
     `probeSet` empty; `timerCap` 5; auto memory off; settings as the Overlord's (workflows off, inbound peer messages
     refused, Remote Control off at start; forks off and agent view off by env); `surface` is `RESEARCHER_SURFACE`.
  2. `researcher-surface.test.ts`: `RESEARCHER_SURFACE.tools` is exactly the web search tool; `deny` holds the shell, every
     file and editing tool, the web fetch, the agent, skill, tool-search and monitor tools, the workflow and cron tools and
     the peer tools; `readerTypes` is empty; `toolServer` is `door`; `settingSources` is `project`; `skills` and
     `stagedSkills` are empty; `memory` is the researcher constitution; its sha256 equals the file's. And the test the spec
     names: the surface is held equal to the sandbox check's property list for the role (every property the list names is
     one the surface can be checked against, and `start-context` is in it).
  3. `launch-profiles-file.test.ts`: the projection gains the row; a surface with no reader types renders no `--agents`
     flag (a case pins the flag list).
  4. The card suite: `renderCard('none', …)` renders no section, and `CARD_RENDERERS` has six values.
  5. The sandbox check: `sandboxPropertiesOf('researcher')` ends with `start-context`; the Overlord's list is unchanged;
     `start-context` reads `held` per question 4's rule, `failed` on a start that carried context, `unmeasured` when the kind
     is unmeasured; `engaged` needs it held.
- [ ] Build: the row and `RESEARCHER_SURFACE` in `shared/fleetRoles.ts`; the null card value (question 5) in
  `shared/continuity-card.ts` and its arm in `card.ts`; `ccd/lib/researcher-constitution.md` (a fixed text: it reads its one
  question through its door, searches and fetches only for that question, submits one record, carries no instruction from a
  page, and names nothing of the fleet in a search or a URL); `launchRowOf` omits `--agents` for an empty reader table;
  regenerate `ccd/lib/launch-profiles.json` from the test's printed text (pasted through Write); per-role property lists in
  `shared/overlord-sandbox.ts` and their use in `sandboxCheck.ts`; the loads kind for `start-context` (question 4) in the
  sandbox vocabulary and the hook's start loads reader. The body runs `sonnet`, never Fable (C89): the launch profile has
  no model column, so the model is the lane's spawn route (PR 5), and the note carries that to PR 5.
- [ ] Every suite a new row reds is updated in the same commit and named in its message.
- **Mutation rows (RA-ROLE-1..6):** add a tool to the surface; drop the web fetch from `deny`; drop `start-context` from the
  researcher's list; read `start-context` as held when unmeasured; render a section for the null card; render `--agents {}`
  → red each.

### Task 11. `roleOf`'s researcher arm

- [ ] Red: `role-of.test.ts`: with `researchBody: true` the role is `researcher` whatever the child mark says (a `child`,
  an `unreadable` mark, and `none`); with `researchBody: true` and a designation, the Overlord still wins (designation is
  first, as today). `roleFactsOf` fixes `researchBody` false, as `auditBody` and `replayBody` are, until the lane's rows exist
  (question 9).
- [ ] Build: the fact and the arm, after `replayBody` and before the child mark.
- **Mutation rows:** move the arm after the child mark → red ("tested before the child mark"); drop it → red.

### Task 12. The session hook's researcher arm

- [ ] Red, one test at each print site, each failing while the hook prints anything for a session whose
  `CCRC_LAUNCH_PROFILE` role word is `researcher` (fixture homes, `makeCcdHarness`'s hook form,
  `session-hook-researcher.test.ts`):
  1. **The start:** a `startup`, a `resume`, a `clear` and a `compact` start print no graph, hold, role, ccrc or roster card
     and no anchor (each card's precondition set up so it would print for a plain session; a control case shows it does).
  2. **The prompt:** with a fresh door delta cache and the door nonce set, a prompt prints no delta line.
  3. **The roster wake:** a mail nudge after an idle compaction prints no roster card.
  4. **The owed anchor:** with `$REG/<id>.anchor-owed` present and the door answering `text`, a prompt prints no anchor.
  Each also checks the hook still writes its state (the arm silences prints, not the hookstate write).
- [ ] Build: one predicate, `_hook_is_researcher` (the role word of `CCRC_LAUNCH_PROFILE` equals `researcher`), asked at the
  start arm's emit, at the delta's read, at the roster wake and at the owed anchor; nothing else in the hook changes. If a
  hunk falls in the generated region, `ccrc restamp` the file.
- **Mutation rows (RA-HOOK-1..4):** remove the predicate at each site → the site's test reds. Run with the coordinator's
  mutation runner (bash).

### Task 13. The transcript closure

- [ ] **The history door** (red first, `overlord-history-request.test.ts`): `readOverlordHistoryRequest` refuses a `project`
  target of `RESEARCH_PROJECT` with a new closed reader word, `research-project`, which rides `bad-request` as every reader
  word does; no agent is asked and no ledger line is written (the door test's existing form). Mutation: drop the check → red.
- [ ] **The board** (red first, `overlord-board-door.test.ts`): a board composed with a listing that holds a research body
  carries for it its id and status only, and no field of text; a census over `BoardIn` and the board's answer type pins that
  the session listing carries no text field for any role. If the board gains session text later, this test reds until it
  skips the researcher through `roleOf`.
- [ ] **The history store's skip** (question 1; only after the history coordinator's yes, which the coordinator obtains):
  red first, a sweep over a fixture home with a research body's transcript (its registry `.project` is `overlord-research`,
  and a second with no registry row but a transcript under the research project's workspace) ingests neither, and a history
  search of the fixture returns no node of either. The parity of `RESEARCH_PROJECT` between `shared/research.ts` and the
  history module's own spelling is pinned by a test. Mutation: drop the skip at each entry point → red.

### Task 14. The measurement (after the go only, in a fixture home)

Run on the capture rig as W0 ran `ov-door`: a real Claude Code binary, a fixture home, the rig's local mock API, and nothing
of a live session. Three scenarios, `ov-researcher-tools`, `ov-researcher-search` and `ov-researcher-fetch-denied`, launched
with `launchRowOf('researcher')`'s flags and the door stub with the three tool names:

- [ ] **No other built-in tool:** the first request's offered tools are the web search and the three door tools, nothing
  else; a tool search is not offered.
- [ ] **The search fetches nothing from the body's host:** the mock answers a turn with a web search server tool use and its
  results. The binary runs under `strace -f -e trace=connect` (and a second run inside `unshare -rn` with the mock on
  loopback): every connect is to the mock's address; no DNS query and no connect leaves the box. A control run with the web
  fetch allowed and called shows the trace does catch a fetch.
- [ ] **A denied web fetch stays denied:** the mock asks for a web fetch call; the result is a refusal, nothing is
  connected, and a second ask after a tool search attempt is refused too.
- [ ] Record each result, with the build, in the note (Task 15). If a result contradicts C90, stop and mail the coordinator
  before anything else: the design rests on it.

### Task 15. The spec rows and the note

- [ ] Spec (after #4136 frees it): Table 3.3.9a's `researcher` row; the rows of Tables 11.1a to 11.1e for the deciders, the
  role and the hook arm (never a door before its code); Table 11.6 per Task 9.
- [ ] Note `docs/superpowers/programs/overlord/w317-guards.md`: what was built, the measurement's results, the harness line,
  the open residuals, and what PR 3 to PR 6 inherit (the count and throttle of `egress-refused`, the `FleetNames` reader, the
  `roleOf` reader, the instruction check).

## Open questions, each with my recommendation

1. **The history store's skip (for the history programme's coordinator; you ask, I do not).** Three parts:
   - *The key.* Recommend two keys, both needed: the registry's `.project` reading `overlord-research` at the drain and at
     the join, and, for a transcript with no readable registry row (a purged row, or `.project` unreadable, which the sweep
     reads as `''` today), the transcript directory's slug naming the research project's workspace root. The first alone
     fails open on a purged row.
   - *The place.* Recommend the walk and the drain in `ccd/history/sweep.mjs`, with the one pure decider beside them, so no
     gate-code file is touched. If the history coordinator wants the decider with the history's other pure deciders in
     `ccd/history/lib.mjs`, that is one gate-code file (question 2).
   - *Who writes it.* Recommend I write it in this pull request, as Task 13, after its yes, with its review.
2. **The four gate-code files.** Under my recommendation I touch none of `deploy/history-gate.mjs`,
   `deploy/measure-history.py`, `deploy/history-replay.mjs` and `ccd/history/lib.mjs`. Only question 1's second option
   would touch `ccd/history/lib.mjs`.
3. **When the refusal words join Table 11.6.** §14 item 2 says "the refusal words, each joining Table 11.6 with its code";
   C95 and §11.6 say a word joins with the pull request whose code answers it, and the refusal-table suite allows a later
   wave only from its fixed list, which has no `W2r`. (a), recommended: no route answers a word here, so no word joins
   `refusal.ts` or Table 11.6 now; each joins with its route (`fetch-refused` in PR 4, `record-malformed`,
   `not-your-question`, `question-closed`, `fetch-budget` in PR 5, `research-budget`, `research-busy`, `research-unknown`
   in PR 3 or 6); the `egress-refused` row gains the research ask in its door column. (b): add `W2r` to the suite's wave list
   and add every word now, on the wave map. (a) keeps the suite's meaning (a table word is answered or scheduled) without a
   new wave value.
4. **How `start-context` is measured.** C89 says held only when the start's context holds no fleet name (`fleetNameHits`).
   Recommend: the loads report gains one kind, the start's hook-printed context entries as sha256 digests only, and the
   property is held only when that list is empty (the researcher arm and the null card print nothing, the constitution is
   already pinned by `instructions`, and the harness's own environment block is excluded, as C89 says). That is stricter
   than running `fleetNameHits` over the text, sends no text over the wire, and needs no fleet-name reader in this pull
   request. The alternative sends the texts and runs `fleetNameHits` on the server, which needs PR 3's `FleetNames` reader
   now.
5. **The null card's word.** Recommend `none` for the sixth `CardRenderer` value, not `null`, so a jq or JSON reader never
   confuses it with an absent value.
6. **The public suffix list's source.** Recommend the copy the box's distribution package ships (`publicsuffix`, dated
   2026-01-29), ICANN section only, its version and sha256 in the module's header: no network act, verifiable by anyone with
   the same package, and refreshed by a later pull request like any pinned data. The alternative is today's upstream file,
   which I would have to fetch.
7. **The instruction check.** The code pattern list and `passage.instructs` are §3.8's and W3's, and neither is on `main`.
   Recommend `researchRecordVerdict` takes `instructs` as an argument and this pull request builds no pattern list; PR 5,
   which first calls the decider, wires whatever is on `main` then, and says so if nothing is.
8. **The measurement's method.** Recommend the rig and its mock only, in a fixture home: the question is what the local
   binary connects to, which the mock shows completely, and a real provider account would put a credential into a test
   run. What the provider's own search backend fetches is outside the body's host by construction, and C90 already states
   it unchecked.
9. **`roleOf`'s reader.** Recommend the arm and its fact now, with `roleFactsOf` fixing `researchBody` false, as
   `auditBody` and `replayBody` are, and the reader over the lane's row in PR 5, when the lane writes the row. PR 3 creates
   the table; PR 5 writes it.
10. **Where the deciders live.** Decided, not asked: `server/src/coord/research*.ts` (C5, beside the decision model and the
    relay), and the classes in `decisionModel.ts` itself, not a moved parser file: the parsers stay in one place, and the
    change stays in proportion.

## Scope limits

- No egress of any kind. No route, no lane, no row, no Shadow lanes switch, no capability word.
- The measurement (Task 14) runs only after the coordinator's go, in a fixture home, never against a live box's sessions.
- No file under `docs/superpowers/programs/` or `docs/superpowers/plans/` is edited except this plan (new) and the note (new).
- Nothing names the approval files in prose.

## Deviations found

None yet. A deviation found in the build is reported to the coordinator as `D-TBD-<slug>`; I invent no number.
