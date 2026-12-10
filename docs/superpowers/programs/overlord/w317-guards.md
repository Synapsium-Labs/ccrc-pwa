# Overlord W2r PR 2: the guards, with no egress (wave 317, run 4864)

Plan: `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`. Spec: `docs/superpowers/specs/2026-11-09-overlord-design.md`
C89 to C93. Questions ruled by the programme's coordinator under call 3234 (every question as recommended). Task 14's
measurement method ruled under call 3256.

**Harness dependence.** This piece adds dependence on the coding harness in two places, both bounded. The research body's
search is the harness's own provider-side web search, one line of the `researcher` row's launch profile (C90); and the
`start-context` property rests on the harness reading a hook's `{}` as no context, which Task 14 measured on one build.
The row's env also carries one harness switch, `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL`, which stops the
harness's own start traffic (below); it adds no dependence, it removes some, but it is only as good as the harness's honouring
of it, measured on one build. The guards themselves (the classifier, the suffix list, the deciders, the role's tables, the history skip) are product code
and depend on no harness.

## What was built

- **The address rule.** The decision model's address classifier gains the classes the fetcher needs (mapped, compatible,
  NAT64, 6to4, Teredo, shared, link-local, this-network, benchmarking, documentation, the v6 ranges) and the opposite
  question, `isGlobalUnicast`; a characterization pin of its earlier answers went first, green on `main`.
- **The suffix traps** moved to L0 (`shared/suffixTraps.ts`), with the fetcher's refused subset named beside them, and
  `registrableDomainOf` over the pinned ICANN section of the public suffix list (from the box's distribution package; its
  version and sha256 are in the module's header).
- **The vocabulary,** `shared/research.ts`: the research project's name, the role word, the field types and bounds, the
  refusal words the deciders answer (`egress-refused`, `fetch-refused`, `record-malformed`), the band, span and field words.
- **The deciders,** pure, in C5: `fleetNameHits`, `fetchUrlVerdict`, `fetchTargetVerdict`, `researchQuestionVerdict`,
  `researchRecordVerdict`. No caller wires any of them to a route (`RESEARCH_CALLERS` is empty and pinned).
- **The `researcher` role:** a row of `FLEET_ROLES` with `RESEARCHER_SURFACE` (web search, the door's three tools, every
  other tool denied), the null card (`none`), no renewal due, the slow mail pace, the researcher constitution, and the
  sandbox check's `start-context` property; `roleOf`'s arm after the replay row and before the child mark, its fact fixed
  false until the research lane writes the row (PR 5). Its env sets the official marketplace's auto-install off (call 3258:
  in the launch profile in this PR, not PR 5).
- **The row names its tool server, and the surface arm reads it.** Task 14's first rig run found every call of a researcher
  session refused by the session hook's surface arm: the arm opened door tools only through the reader types named in
  `--agents`, and a row with no reader types has no `--agents`. `launchRowOf` now writes `toolServer` for a row with no
  reader types (the overlord's row is unchanged, digest and all), and the arm accepts a row with `--agents` or with a
  `toolServer` of the server-name grammar, opens `mcp__<toolServer>__` for the latter, and still denies every call of a row
  with neither. This departs from Task 12's "nothing else in the hook changes", and the `toolServer` key is new to the launch
  row: both were authorised by the coordinator's call 3286 (fix round 1, the review's C4), as the fix for the defect the rig
  found.
- **The session hook's researcher arm:** for the role, the start prints `{}` and no card, delta, roster card or anchor; the
  hook state is still written.
- **The transcript closure (C93).** The history door refuses the research project (`research-project`). The board shows a
  research body as id and status only (a compile-time census pins the row's two keys). The history sweep never takes in a
  research body: one pure decider, `researchSkipOf` in `ccd/history/sweep.mjs`, asked at the drain, the transcript walk,
  the registry and spool-hint uuid sources and the registry backfill, keyed on the registry's `.project` and on the
  transcript directory's slug under ccd's projects or worktrees root. **This is a change to the history sweep made under
  the overlord programme's call 3234**, because the history programme's coordinator was stopped: its next coordinator
  should read it as such. No gate-code file was touched.
- **The spec rows:** Table 3.3.9a's `researcher` row and its child view; Table 11.1b's row for the guards; Table 11.1c's
  row for the body's profile and the hook arm; Table 11.6's `egress-refused` row names the research ask (PR 3) in its door
  column. No refusal word joins Table 11.6 or `shared/refusal.ts` here (question 3).

## Mutation rows

Every set below is registered in `RESEARCH_MUTANT_SETS` with a floor of 1 (every mutant killed), except the hook's and the
sweep's, which are bash and `.mjs` and were measured by hand: applied, the suite run red, reverted.

| Rows | Where | How measured |
|---|---|---|
| RA-ADDR-1 to RA-ADDR-34 | the address classifier and `addressKeyOf` | set, killed |
| RA-SUF-1, RA-SUF-2 | the refused suffixes | set, killed |
| RA-PSL-1 to RA-PSL-9 | `registrableDomainOf` | set, killed |
| RA-NAME-1 to RA-NAME-9 | `fleetNameHits` | set, killed |
| RA-FT-1 to RA-FT-51 | the fetch URL and target verdicts | set, killed |
| RA-Q-1 to RA-Q-24 | `researchQuestionVerdict` | set, killed |
| RA-R-1 to RA-R-46 | `researchRecordVerdict` | set, killed |
| RA-HIST-7 | the walk's research skip not counted | by hand, killed |
| RA-ROLE-1 to RA-ROLE-3b, RA-ROLE-7 to RA-ROLE-7c | the surface, the sandbox list, `roleOf`'s arm | set, killed |
| RA-ROLE-4 | the marketplace switch dropped from the row's env | set, killed |
| RA-ROLE-5 | `launchRowOf` not naming the tool server | set, killed |
| RA-HIST-1 | the history door's research refusal | set, killed |
| RA-HOOK-1 to RA-HOOK-4 | the hook's four print sites | by hand, each killed |
| RA-HOOK-5 | the surface arm not opening the named tool server | by hand, killed |
| RA-HOOK-6 | the surface arm accepting a row with neither `--agents` nor a tool server | by hand, killed |
| RA-HOOK-7 | the surface arm taking a tool server of any spelling | by hand, killed (by the empty-name case) |
| RA-HIST-2 to RA-HIST-6 | the sweep's drain, walk, registered, hinted and backfill sites | by hand, each killed |
| (scenario pin) | the rig scenarios' planted row and profile held to `launchRowOf('researcher')` | by hand: a scenario's planted `toolServer` changed, the suite red, restored |

The board's compile-time census was green on arrival; its red was not measured at run time, because the board's gatherer was
a file held by another pull request while this one was built.

## Task 14, the measurement

The capture rig and its mock only, in a fixture home, with the rig's fake key; Claude Code 2.1.336. Three scenarios,
`ov-researcher-tools`, `ov-researcher-search` and `ov-researcher-fetch-denied`, launched with the `researcher` row's flags
and settings, the door stub with the three tool names (`stubs/research-door-stub.mjs`), and every process traced with
`strace -f` over `connect` and the send calls. The mock gained one response form, a raw content block, for the server tool
use and its search result. The rig's fixture home has no `lib/`, and the session hook's surface arm fails closed without the
role's row, so each scenario plants the shipped `researcher` row where the arm reads it; `researcher-surface.test.ts` holds
the planted row, the flags, the profile's deny list, hooks and settings, and the door's server name to `launchRowOf`. The env
the profile carries for the run: the rig's switches, the profile word `researcher:rig`, `HTTPS_PROXY` and `HTTP_PROXY` at the
loopback proxy stub, `NO_PROXY` for loopback only, and the marketplace switch.

- **The tools offered.** The first request offers `WebSearch`, `mcp__door__question`, `mcp__door__fetch` and
  `mcp__door__submit`, and one harness entry, `DeferredToolPlaceholder` ("Reserved placeholder that keeps deferred tool
  loading active; never call this tool", `defer_loading: true`). No tool search and no other built-in tool. The account's
  skill canary does not load.
- **The start context.** With the researcher profile, no hook text reaches the model at start: only the harness's
  environment block, which C89 excludes. A by-hand control without it shows `SessionStart hook additional context:
  ccrc-role: …` reaching the model. So the arm's `{}` holds at run time.
- **A door call runs.** The model's `mcp__door__question` call reaches the stub (`tools/call` in its log) and its answer
  comes back as the tool result: the surface arm lets the row's own door through.
- **The search.** The model's `WebSearch` call goes to the API host (here the mock) as a server tool use, and its result
  comes back in the same answer: the binary itself opens no connection for it. The search result's canary reaches the next
  request.
- **The denied fetch.** `WebFetch` is refused by the harness as not available ("WebFetch is disabled for this session, in
  subagents as well as here"), and so is the tool search the model tries next to load it; a second `WebFetch` is refused
  the same way. Nothing connects for any of the three.

### Harness facts the measurement found

- **The user namespace is refused on this box** (`unshare -rn`: `write failed /proc/self/uid_map: Operation not
  permitted`), so the measurement is bounded by a loopback proxy stub (`stubs/proxy-refuser.mjs`, which logs and refuses
  every CONNECT) and the trace, not by a namespace.
- **The harness connects out at start.** With the rig's switches for the self-refresh and nonessential traffic set, the
  binary still resolves Anthropic's downloads host and opens a TLS connection to it on 443: the official plugin
  marketplace's auto-install. Refused there (through the proxy), it falls back to GitHub, first over https (refused by the
  proxy) and then over ssh, which ignores the proxy: an `ssh -T git@github.com` probe and an ssh `git-upload-pack` of the
  marketplace repository, direct to port 22, with DNS. The binary carries a switch for it,
  `CLAUDE_CODE_DISABLE_OFFICIAL_MARKETPLACE_AUTOINSTALL`. **Set, it stops all of it, as measured:** with the switch in the
  profile's env, no run made a non-loopback connect, a DNS query or an ssh start. The `researcher` row now sets it. The
  fleet's other sessions start the same way; that is a separate ticket the coordinator files.
- **`DeferredToolPlaceholder`** is offered with every tool list, as above.

### Where the measurement stands

The two runs before the switch were stopped at the first non-loopback connect, as ruled (the downloads host, then GitHub
over ssh); nothing was measured from them but the start traffic above. With the switch set and the proxy stub up, under the
bar of call 3256 (every inet connect to loopback, no DNS query leaving the box, the stub naming each target it refused):

| Scenario | Labels | Inet connects | DNS | Proxy stub | ssh | Result |
|---|---|---|---|---|---|---|
| `ov-researcher-tools` | `tools`, `tools-done` | 5, all to the mock on loopback | none | no request | none | measured |
| `ov-researcher-search` | `search`, `search-side`, `search-done` | 5, all to the mock on loopback | none | no request | none | measured |
| `ov-researcher-fetch-denied` | `fetch`, `fetch-search`, `fetch-again`, `fetch-done` | 4, all to the mock on loopback | none | no request | none | measured |

No row is unmeasured. The bar held with nothing for the stub to refuse, so its refusal path was not exercised by these runs;
it was exercised by the stopped run before the switch, where it logged and refused the downloads host and GitHub over https.

Task 14 was measured by hand: nothing in the tree starts the proxy stub or asserts these columns, the traces and the stub's
log are not committed, and no control run with the fetch allowed was made (the plan asked for one; the stopped run before the
switch stands in for it only as a run that showed the stub refusing).

## What the first fast run found

The pull request's first fast run (12 server shards) turned up 11 failing tests, all from this branch, in suites the build had
not run locally. Each is fixed in the tree:

- The guard that every `history-*.test.ts` runs on the floor interpreter: the research skip's cases moved into
  `history-sweep.test.ts`, which that leg already runs, so no workflow file changes (ruled by the coordinator under run 4864).
- `userSourceLoads` is false for the `researcher` as for the Overlord (its surface loads no user source); the kit seed's count
  of role layers is `FLEET_ROLE_NAMES.length`, now eight.
- The address classes joined the decision model's declared words: `decisionModel.ts` spells them, and two code scans admit a
  quoted word of that file only through that set.
- The pinned suffix list is written several rules a line (under 3,000 lines, the growth check's bound), and its provenance is
  an exported record that the test pins by value instead of reading the source text.
- The topology scan's public address and shared range classes: the plan's Task 0 names its addresses by range now, and a
  version case uses a private quad. The scan's range rows read every blob the branch ever committed, so on this pull request
  they stay red for the earlier commits; the merge queue squashes, so its range holds the tip's blobs only (the coordinator's
  ruling: report them and go on).

## Fix round 1 (review 4893, ruled under call 3286)

The review found no egress and no way to arm the lane; its findings were holes in the guards' coverage, all fixed here before
anything calls the deciders. Each code fix (F1 to F4, A1, A2 and C1) went red first and has rows that the sets kill. A3's
guard has a CONTROL case instead, measured red with the bare guard put back; C3's counter was measured by hand (RA-HIST-7: the
sweep is `.mjs`, so no set holds it); A4, C2, C4 and C5 are prose and have no row. The Rows column says which.

| Finding | Fix | Rows |
|---|---|---|
| F1 | The secret mask reads the host in every spelling it parses to: as parsed, percent-decoded (a scheme other than http or https keeps its host's escapes), each NFKC case folded. | RA-FT-32 to 34 |
| F2 | A `version` value's pre-release and build parts are capped at 32 characters together (`RESEARCH_BOUNDS.versionSuffixChars`, stated in the plan's Task 8), and the instruction check reads a version value whole. | RA-R-39 to 41 |
| F3 | An unfound source's URL passes `fetchUrlVerdict` and its host `instructs`, or the source is dropped from the record with its reason (`dropped`, a fetch reason or `host-instructs`). | RA-R-42, 43 |
| F4 | `addressKeyOf` folds the IPv4-mapped form to its IPv4 address. It is now the one fold: `isolationFacts.ts`'s `canonicalAddress` keys through it, rather than the reverse, because an L1 decider cannot import an L3 adapter. Its isolation cases (`isolation-peer.test.ts`) still pass. `research-callers.test.ts` lets that one file call `addressKeyOf` alone (`ADDRESS_KEY_CALLERS`), never the fetcher's question or a research module, with CONTROL rows for each. | RA-ADDR-33, 34 |
| A1 | `FetchUrlFacts` carries `overlordOnly`, checked over the host, the decoded parts (a query's `+` read as a space) and the raw URL; `QuestionFacts` is now `FetchUrlFacts`. | RA-FT-35 to 38 |
| A2 | An own address no key can be made of refuses `own-unmeasured`. | RA-FT-42 |
| A3 | The research words are admitted only while no coordination file outside the research files quotes them (`isResearchWordHere`, with a CONTROL case). Applied as its holder (run 4865) agreed. | the CONTROL case, measured red with the bare guard |
| A4 | README and CLAUDE.md name `shared/suffixTraps.ts` as the traps' home, each applied as its holder (runs 4865 and 4888) agreed. | none (prose) |
| C1 | `consoleHosts`, `blocklist` and `fleetNames` are a list or `'unmeasured'`, and `'unmeasured'` refuses (`console-hosts-unmeasured`, `blocklist-unmeasured`, `fleet-names-unmeasured`; the question answers the last as its own check). | RA-FT-39 to 41, RA-Q-22 |
| C2 | Ruled to PR 5: in the inheritance list below. | none |
| C3 | The walk's research skip is counted, `research_walk_skipped`, beside the drain's `research_skipped`; tick() bumps it once a pass, since the walk holds no store. | RA-HIST-7 by hand |
| C4 | The surface arm's change and the `toolServer` key cite call 3286 above. | none |
| C5 | Task 14's measurement is by hand, and no control run with the fetch allowed was made: said above. | none |

## Fix round 2 (review 4905, ruled under call 3311)

The second review read the first fix round alone. Its findings were again holes in coverage, closed here before any caller
exists. Every code fix went red first and has rows that the sets kill, except where a row below says it pins today's answer.

| Finding | Fix | Rows |
|---|---|---|
| F1 | The parser lower-cases the host, and the masker's key shapes are upper case, so the host is also masked as the URL spells it: the authority less its user part and port, percent-decoded, NFKC, every default-ignorable code point removed (a soft hyphen goes), its case kept (`spelledHostOf`). Cases use a case-sensitive stub of the key-id shape over an escaped, a fullwidth and a soft-hyphened key; `Example.COM`, `GitHub.com`, `AKIA.example.com` and `SG.example.com` stay ok. The question's seed hosts get the same spellings (`hostSpellingsOf`, exported). One more case, an escaped capital host under another scheme, keeps RA-FT-33 and 34 live now that the new spellings cover their old cases (it pins today's answer). | RA-FT-43 to 47, RA-Q-23; RA-FT-33, 34 re-aimed |
| F2 | A `url` value refused for a list the caller could not read answers `record-unmeasured` with that list's own word (`console-hosts-unmeasured`, `blocklist-unmeasured`, `private-names-unreadable`, `fleet-names-unmeasured`), never `record-malformed`'s `bad-value`: the body did nothing wrong (`RESEARCH_RECORD_UNMEASURED`). A URL the body got wrong stays `bad-value`. | RA-R-45, 46 |
| A1 | The `overlord-only`, private-name and fleet-name checks also read the host as Unicode (`domainToUnicode`, `node:url`, which an L1 file may import) and the raw URL decoded (`decodedRawOf`: stripped as the parser strips it, every well-formed escape decoded, any other left, so it never throws). `überplan` and `bücher` are refused escaped and in their ASCII form; `https://example.org/%\t41` keeps today's answer. A seed is read decoded whole too. | RA-FT-48 to 50, RA-Q-24; RA-FT-17, RA-Q-20 re-aimed |
| A2 | An `overlord-only` entry only the raw URL carries is refused; an unfound source shows the host its URL passed as, a trailing dot removed; a malformed escape in a host under another scheme is `bad-url`. These pin today's answers. | RA-FT-51, RA-R-44 |
| A3 | The set ranges above are current; the fix round 1 sentence says which items have rows; `researchQuestion.ts` no longer calls the `overlord-only` check the question's alone; the plan's Tasks 6 and 7 name A1, A2, C1 and this round. | none (prose) |
| F4 residue | Keying through `addressKeyOf` changed `isolationFacts`' answers for a few spellings, all safely: the mapped loopback written in groups (`::ffff:7f00:1`) now reads as local, while the malformed `ffff:` forms (`ffff:127.0.0.1`, `:ffff:127.0.0.1`, `0:ffff:127.0.0.1`, `::ffff:127.000.0.1`) no longer read as loopback. A peer case pins the first, with the compatible `::7f00:1` not local as its control. | the peer case (pins today's answer) |
| Instruction check | No fold in the record code: `RecordFacts.instructs` says every text arrives as written and the checker folds `-`, `.`, `_` and `+` to a space itself. The inheritance list below says the same, and the two stub cases say they model that checker. | none (contract) |

Carried by the coordinator's ruling to a follow-up, not this round: C3's counter has no `finally` when `tick` throws; and one
private mapped-form helper for `isPrivateAddress`, `addressClassOf` and `addressKeyOf`.

## Residuals

- Nothing installs `ccd/lib/researcher-constitution.md` into a home yet: the installers ship it with the lane (PR 5).
- The body's model is set by the spawn route (PR 5); the row names none.
- The kit seed gives the `researcher` role an inert role layer: the role has no kit lane, so nothing is ever minted for it.
- The research project's name is matched case-sensitively, at the history door and in the sweep.
- A journal replay of the history store (a rebuild) re-applies spooled lines without the drain's observation, so a replayed
  `SessionStart` line of a research body can re-enter as an epoch candidate. It carries no text: the walk's slug key and the
  registry key still keep its transcript out. A later history change can ask `researchSkipOf` there too.
- Two comments still describe the earlier role set (`publicTextClasses.ts`, `artifacts/policy.ts`); neither is a reader.
- Accepted (fix round 2, F1): a key written all in lower case in a host passes the mask. The real key shapes are upper case,
  and the parser's own lower-case spelling of a host is no key the masker knows.

## What PR 3 to PR 6 inherit

- **The `egress-refused` count and throttle** are not built here: W2's relay and W2r's ask door share them, and whichever
  lands first builds them (§14).
- **The fleet-name reader** (`FleetNames`, PR 3) feeds `fleetNameHits` and the question's fleet-name check. It, and the
  readers of the console's names and the operator's blocklist, pass `'unmeasured'` for a read that failed, never `[]`: the
  deciders refuse on it (fix round 1, C1), and an empty list means nothing to refuse.
- **The start-context check (PR 5, the review's C2, ruled to PR 5 under call 3286):** `start-context` must not read an absent
  context attachment type as held (today an empty list is read as a measurement), and must read the SessionStart
  `hook_success` rows' `stdout`, which carries the printed context and which `transcript.jq` and `sandboxCheck.ts` do not read
  yet; `session-hook-start-loads.test.ts` pins today's answer and changes with it.
- **`roleOf`'s reader** over the research lane's row (PR 5) sets `researchBody`; until then the fact is false everywhere.
- **The instruction check:** `researchRecordVerdict` takes `instructs` as an argument; PR 5, its first caller, wires the
  pattern list that is on `main` then, and says so if none is. Its contract (fix round 2): every text, a value and an unfound
  source's host included, arrives as written, with its `-`, `.`, `_` and `+` intact, and the checker folds those four to a
  space itself; the record code folds nothing for it.
- **Each refusal word joins Table 11.6 and `shared/refusal.ts` with the route that answers it:** `fetch-refused` in PR 4;
  `record-malformed`, `record-unmeasured`, `not-your-question`, `question-closed` and `fetch-budget` in PR 5; `research-budget`, `research-busy`
  and `research-unknown` in PR 3 or 6.
- **The rig scenarios** for the research lane's later rows (the ask, the fetcher, the record) can start from the three here;
  a change to the `researcher` row reds `researcher-surface.test.ts` until their planted row follows it.
