# Kit W4: the credential gateway and the launch credential, Linear first (implementation plan)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A session launched by ccrc (on the fleet, or by hand through `ccrc run`) uses Linear through one ccrc MCP
gateway, proving each call by its own launch credential, while the fleet box holds no Linear key.

**Architecture:** ccd mints one random launch credential per launch, gives its value to that launch alone (a 0600 file
only `ccrc-mcp` reads) and records its sha256 beside the session's pin. `ccrc-mcp`, an MCP server over stdio shipped in
the `ccrc` package, calls the server's new gateway doors through `ccrc-api` with the box token, the session's identity
and the credential. The server's gateway (context C12 Kit) checks token, attribution, credential, the pinned kit and a
per-service budget in one L1 verdict, and in live mode answers through the existing Linear proxy, the one owner of the
key; the one answer hook masks every answer. A Shadow lanes row, Shadow by default, keeps it recording only.

**Tech Stack:** TypeScript (server, shared, pwa), Fastify, `node:sqlite` (one seed row), bash (`ccd/ccd`, `ccd/ccrc-api`,
the session hook), Node `.mjs` with no dependency (`ccrc-mcp`), vitest, the launch rig (`server/test/delegation-rig`).

**Spec:** `docs/superpowers/specs/2026-11-27-kit-design.md` (§5 the gateway, §7, §8 W4, §9 anti-goals, §10 security).
Ledger: `docs/superpowers/programs/kit.md`. Wave 6's notes: `docs/superpowers/programs/kit/w3-all-lanes.md`,
`docs/superpowers/programs/kit/w3-launch-reads.md` (PR #3980: no launch credential in wave 6; `ccrc run` gets one here).

## In short

- **What a launch credential is (spec §5, R6), said plainly:** attribution and an accident guard on one Unix user. Any
  process of that user can read another's files and environment, so it is no wall against a session that goes looking.
  It makes a cross-session use impossible by accident, ties every gateway call to one launch rather than to a name any
  session can type, and is the shape the enterprise edition's per-user isolation makes a real boundary. The plan, the
  task note, the gateway's header comment and the Live confirm say this in these words.
- **Where it lives:** the value in `~/.cc-sessions/kit/cred/<launch>` (0600, directory 0700), written by ccd before the
  pane starts and read only by `ccrc-mcp` (through `ccrc-api`); its sha256 in `$REG/<id>.launchcred`, beside the pin
  `$REG/<id>.kitpin`, for a fleet session, and in `$REG/kit/run/hand-<12 hex>.launchcred` for a hand run. ccd is the one
  writer of both. The server never stores the value or the digest: it re-measures the digest file at each call (K13's
  shape, "ccd writes, the server re-measures"), so a relaunch's new file stops the old credential at once.
- **No new ccd verb, no new write verb.** The mint is a step of the existing spawn compose and of `ccd kit-run`; the
  purge is `_reg_purge`'s and `kit-run`'s sweep. The server learns the digest through the agent's existing measured
  file read, which the registry reader already uses for the pin.
- **Two PRs** (open choice 7): PR A is the server side and can be built now; PR B is the fleet box side and is built
  after #3980 lands, because it edits ccd's kit arm, the session hook and `ccd/ccrc`, which #3980 holds.

## Open choices (the coordinator's yes is asked for each; the recommendation is marked)

| # | Choice | Options | Recommended, and why |
|---|---|---|---|
| 1 | How the server learns the credential | (a) ccd writes its sha256 beside the pin; the server re-reads that file at each call through FleetIO's measured read. (b) ccd posts it to a server route that stores it in `coord.db`. | **(a).** One writer (ccd), no migration, no spawn that waits on the server (K13: a swap or rescue never waits), no window where an old credential still passes. Cost: one agent file read per gateway call. |
| 2 | Where the value lives | (a) a 0600 file read only by `ccrc-mcp` through `ccrc-api`. (b) an environment variable of the Claude Code process. | **(a).** An environment variable reaches every Bash tool call, where `printenv <NAME>` (open by ruling) would print it into the transcript. The file sits under `~/.cc-sessions/kit/cred/`, which the deny file and the hook refuse to read (Task 9). |
| 3 | Which launches get one | (a) every launch that composes a kit live, and every `ccrc run`. (b) every ccd spawn. | **(a).** Only those launches carry `ccrc-mcp` (it rides the `ccrc` package), so a credential anywhere else is a file nothing reads. Shadow launches stay byte-equal to `main`. |
| 4 | How a kit "names the service" | (a) a built-in service package per gateway service (`ccrc-linear`, version `builtin`), which a role or project layer names like any package and which rides the pin; ccd passes no bytes for it. (b) the `ccrc` package names every service, so every kit reaches Linear. (c) a `services` column on the layers. | **(a).** Layers only add (K2) and the pin already carries the entries, so the kit check reads the pin and nothing new. (b) makes the check vacuous; (c) is a second list beside `packages` and a migration. |
| 5 | How the gateway calls the Linear proxy | (a) an exported in-process entry of the proxy, `linearProxyAnswer`, which runs every check after attribution (validator, routing, buckets, policy point, journal) for a caller the gateway already attributed; the thirteen routes call the same entry. (b) `app.inject` into the proxy routes, with no edit to the proxy. | **(a).** A hand run has no registry row, so the proxy's own attribution would refuse it, and (b) is a loopback HTTP call that re-runs the token check and the outer limiter for a caller already checked. (a) edits `server/src/linear/proxyRoutes.ts` by peer packet to the Linear programme, characterization tests first. |
| 6 | The shadow record | (a) an in-memory ring of the last 200 verdicts (launch, service, tool, word, time; never an argument) with counts, answered on `GET /api/kit` as `gateway` and drawn as one Kit page line. (b) a `coord.db` table. | **(a).** A verdict is a measurement, not a fact a restart must keep; the Linear journal already records every live call durably. A restart empties the ring, and the Kit page says so. |
| 7 | One PR or two | (a) two: PR A server (Tasks 1 to 7), PR B fleet box (Tasks 8 to 12), each its own run. (b) one PR after #3980. | **(a).** PR A touches none of #3980's files except `CLAUDE.md` (its census sentence, by packet or after #3980 lands) and can be reviewed alone, since every gateway call refuses `launch-credential-absent` until PR B's ccd writes a record. PR B is ccd, the hook, `ccrc-api` and the rig. The split runs at the record grammar, which PR A parses and PR B writes, held equal by a parity test in PR B. |
| 8 | The budget's figures | per launch and per service, per minute | **60 calls a minute per launch, 600 per service.** A protection of the server and of later passthrough services that have no rate service of their own; the Linear proxy's own buckets still apply behind it. |
| 9 | "Signed in on N of M homes" (spec §5's fallback) | this wave; wave 14 | **Wave 14.** The line is for a service without an adapter; Linear never had a per-home sign-in (its key was always the server's), so the line first has something to count when wave 14's OAuth services arrive. |

## Global Constraints

- R7: no home is written, by any path, test or fixture, and nothing launches a live session. Every switch added lands Shadow.
- Nothing about the credential (value or digest) is printed, logged, committed, mailed, snapshotted, or put in a fixture
  that looks real. Tests use fixture HOMEs and fixture values made in the test.
- Every ccd change is a step of an existing verb or read-only; a new write verb is a stop and a mail to the coordinator.
- A `coord.db` migration number is asked of the coordinator before it is written (main ends at 151; positional).
- `shared/api.ts` is at its code-line cap: a change there adds no code line (Task 9 adds one string inside an existing
  line); anything more is mailed first.
- Each refusal has its own word; an unmeasured read never passes and never reads as "no".
- Decide in L1, act in L4; the gateway holds no second Linear client and no copy of the key.
- Spec §9's anti-goals are the review's checklist: no credential on the fleet box, in a home, a prompt or a transcript;
  a session cannot widen its kit or read a stored credential; the exec surface stays closed.
- Every test runs through `ccrc test --`. The shellcheck ratchet is never run locally.
- Nothing private in this public repository.

## Review Focus

1. **A relaunch while a call is in flight:** the swap writes a new record between the gateway's credential read and the
   proxy call. Expected: the call that passed its check completes; the next call with the old credential refuses
   `launch-credential-mismatch`. Test in Task 5.
2. **Two launches of the same session id racing a record write** (a supervisor restart during a swap). Expected: the
   record is replaced whole (temp file and `mv`), never torn; a torn line reads `launch-credential-unmeasured`, never a
   pass. Tests in Tasks 4 and 8.
3. **A Linear answer carrying secret-shaped text** (an issue body with a pasted key). Expected: the gateway's answer is
   masked by the one answer hook, byte for byte as the masker masks any write's answer. Test in Task 5.
4. **The fleet box unreachable** (the agent link down). Expected: the credential and pin reads answer unmeasured and the
   gateway refuses `launch-credential-unmeasured`; it never passes on a cached digest. Test in Task 5.
5. **A hand launch (`ccrc run`) asking for a Linear write** (create, update, comment, link). Expected: `hand-write-refused`
   before any budget, bucket, journal row or call to Linear; a hand read still works once its credential is verified.
   Tests in Tasks 2, 3 and 5. Hand writes are a known limit of this wave, owned by the Linear programme.
6. **A session's Bash reading or printing the credential** (`cat`, `head`, `cp` of `~/.cc-sessions/kit/cred/*`, or
   `ccrc-api gateway call` typed by hand). Expected: refused by the hook for a top-level session, a coordinator, a child
   and each one's subagent, and by the deny file's Read rule. Tests in Tasks 9 and 11. These are fleet sessions: a hand
   run (`ccrc run`) is the person's own session: the session hook runs there but finds no fleet session and refuses
   nothing, and no account deny file is passed, in this wave as before, so its value is guarded by its file mode alone, a
   known limit (review 4677 F3, 4683 B4).

---

## PR A: the server's gateway (this run, 4639)

### Task 1: The gateway's vocabulary (L0)

**Files:**
- Create: `shared/gateway.ts`
- Modify: `shared/refusal.ts` (a `KIT_GATEWAY_REFUSALS` block beside `KIT_DOOR_REFUSALS`)
- Test: `server/test/gateway-vocab.test.ts`

**Interfaces:**
- Produces: `GATEWAY_SERVICES: Readonly<Record<GatewayService, { package: string }>>` with `linear: { package: 'ccrc-linear' }`;
  `type GatewayService = 'linear'`; `GATEWAY_TOOLS: readonly GatewayTool[]`, where
  `GatewayTool = { service: GatewayService; name: string; verb: LinearVerb; write: boolean; inputSchema: object }`, one per
  `LinearVerb` (thirteen, named `linear_<verb>`), derived from the verb list so a verb with no tool fails to compile;
  `LAUNCH_CREDENTIAL_HEADER = 'x-ccrc-launch-credential'`; `LaunchRecord = { v: 1; digest: string; at: number; entries: readonly KitEntry[] | null }`
  and `parseLaunchRecordLine(line: string): LaunchRecord | null` (grammar `v=1 digest=<64 hex> at=<epoch>[ entries=<the pin's entries grammar>]`,
  whole line, `entries` only on a hand record); `GatewayWord`, the union of the refusal words below.
- Refusal words, each its status, declared once: `unknown-service` 404, `unknown-tool` 404, `launch-credential-missing` 401,
  `launch-credential-absent` 403, `launch-credential-mismatch` 403, `launch-credential-unmeasured` 503,
  `kit-lacks-service` 403, `kit-unmeasured` 503, `hand-write-refused` 403, `gateway-budget` 429, `gateway-shadow` 409.

- [ ] **Step 1:** Write the failing test: every `LinearVerb` has exactly one tool; `parseLaunchRecordLine` accepts a fleet
  line and a hand line and refuses a short digest, an uppercase digest, a trailing field, a missing `at`, a second
  `digest=` and an empty line; every word above is in `ROUTE_REFUSALS` with its status.
- [ ] **Step 2:** Run `ccrc test -- ./node_modules/.bin/vitest run test/gateway-vocab.test.ts` (in `server/`); expect FAIL (module missing).
- [ ] **Step 3:** Implement `shared/gateway.ts` (no import beyond `shared/` types; L0 imports nothing from `node:`) and the refusal block.
- [ ] **Step 4:** Run it; expect PASS. Run `single-definition` and the rings guard.
- [ ] **Step 5:** Commit.

### Task 2: The verdict and the budget (L1)

**Files:**
- Create: `server/src/kit/gatewayVerdict.ts`, `server/src/kit/gatewayBudget.ts`
- Test: `server/test/gateway-verdict.test.ts`, `server/test/gateway-budget.test.ts`

**Interfaces:**
- Consumes: Task 1's types; `KitPin` (`shared/kit.ts`); `AttributionRead` (`coord/openRun.ts`).
- Produces:
  - `type Measured<T> = { kind: 'read'; value: T } | { kind: 'absent' } | { kind: 'unmeasured'; detail: string }`
  - `interface GatewayFacts { service: string; tool: string; launch: { kind: 'fleet'; id: string; attribution: AttributionRead } | { kind: 'hand'; id: string }; presented: string | null; record: Measured<LaunchRecord>; pin: Measured<KitPin> | null /* null for a hand launch: its entries ride its record */; lane: 'live' | 'shadow'; budget: BudgetVerdict }`
  - `gatewayVerdict(f: GatewayFacts, digestOf: (s: string) => string, same: (a: string, b: string) => boolean): { kind: 'pass'; tool: GatewayTool } | { kind: 'shadow'; would: 'pass' | GatewayWord } | { kind: 'refused'; word: GatewayWord | string; retryAfterS?: number }`
  - `gatewayBudgetTake(state: BudgetState, key: { launch: string; service: GatewayService }, now: number): { verdict: BudgetVerdict; next: BudgetState }`
    (pure token buckets, 60 per launch and 600 per service a minute, open choice 8; `BudgetVerdict = { ok: true } | { ok: false; retryAfterS: number }`)

The order, each refusal answering at once: service, tool; attribution (a fleet launch's word is the attribution's own);
`presented` null → `launch-credential-missing`; record absent → `launch-credential-absent`, unmeasured →
`launch-credential-unmeasured`; `same(digestOf(presented), record.digest)` false → `launch-credential-mismatch`; the kit
(fleet: pin absent or entries without the service's package → `kit-lacks-service`, pin unreadable, malformed or unmeasured
→ `kit-unmeasured`; hand: the record's `entries`, null → `kit-lacks-service`); a hand launch asking a write tool →
`hand-write-refused` (the Linear programme's ruling, Task 3); then the lane: `shadow` answers
`{ kind: 'shadow', would: 'pass' }`, and a refusal above in shadow answers `{ kind: 'shadow', would: <word> }`; last, live
only, the budget → `gateway-budget` with its wait. The digest and comparison are injected (`node:crypto` stays in L3/L4,
`timingSafeEqual` over equal-length buffers).

- [ ] **Step 1:** Write the failing tests: one case per word above, each with every earlier check passing; shadow
  answering the would-be word for each refusal and `would: 'pass'` for a clean call; a budget case that refuses the 61st
  call of one launch in a minute and the 601st of the service across ten launches, each with a `retryAfterS` ≥ 1; a
  digest differing in one hex character refuses; an unmeasured record never passes in either lane.
- [ ] **Step 2:** Run both files; expect FAIL.
- [ ] **Step 3:** Implement both, pure (no `fs`, no fastify, no clock read).
- [ ] **Step 4:** Run; expect PASS. Delete the mismatch check in a scratch copy through `mutation-run.py` and see the test go red.
- [ ] **Step 5:** Commit.

### Task 3: The Linear proxy's in-process entry (packet to the Linear programme first)

**Files:**
- Modify: `server/src/linear/proxyRoutes.ts`
- Test: `server/test/linear-proxy-seam.test.ts`; the existing `linear-proxy-*.test.ts` stay unchanged and green

**Interfaces:**
- Produces: `linearProxyAnswer(deps: LinearProxyDeps, ask: { verb: LinearVerb; who: { id: string; uuid: string | null }; params: Record<string, string>; query: Record<string, unknown>; body: unknown; startedAt?: number }): Promise<{ status: number; payload: unknown; headers: Record<string, string> }>`,
  which runs every step of the handler after attribution (validator with `linear-egress`, routing, `plan-owned`, the
  buckets keyed by `who.id`, the key read per call, resolve, policy point, journal, shaping, outcome). The thirteen routes
  keep their `onRequest` token check, identity shape and attribution, then call this entry and send its answer.
  `AnswerSink` (`server/src/refuse.ts`): the three reply methods an answer is written through (`code`, `header`, `send`),
  which `refuseRoute` (generic over it) and `refuseOtherLane` accept, so the entry's collector is typed against what it
  supports and never cast to a full reply.
- **The Linear programme's three conditions** (its coordinator's answer to the first packet, 2026-12-02):
  - a route's twenty-second budget still starts before its attribution: the route passes that moment as `startedAt`,
    pinned by a slow-attribution case;
  - the collector is an `AnswerSink`, not a cast;
  - **hand-launch writes are refused before any Linear call** (`hand-write-refused`, 403). The journal and the policy point
    are unchanged, because an id spelling is not launch attribution. The gateway's verdict refuses them (Task 2), and the
    entry refuses any write whose `who.uuid` is null, before any bucket, journal row or call.
- The packet's census-test change: block 5 of `overlord-other-lanes-census` reads attribution then `linearProxyAnswer(` in
  the route, and the other-lane check once before the validator in the entry.

- [ ] **Step 1:** Claim the file, `server/src/refuse.ts` and the census test; send the Linear programme's coordinator one
  revised packet against a named base; edit only after its yes.
- [ ] **Step 2:** Characterization first: run the existing proxy suites on this branch, green, before any edit.
- [ ] **Step 3:** Write the failing seam test: a call through `linearProxyAnswer` with a mock fetch and a fixture slot
  returns the same status, JSON and headers the route returns for the same ask; a fleet write journals its attributed
  pair; a hand read (`hand-0123456789ab`, uuid null) reaches the mock fetch only through the gateway's verified launch;
  each of the four write verbs with a null uuid answers `hand-write-refused` and the mock fetch is never called; a slow
  attribution still counts against the route's budget; the key never appears in the answer, the journal or a log line.
- [ ] **Step 4:** Move the handler body into the entry, the route reply adapter built from the answer. One commit that
  moves code and changes no test; the existing suites stay green unchanged.
- [ ] **Step 5:** Run the seam test and every `linear-proxy-*` suite; expect PASS. Commit.

### Task 4: The gateway's reads (L3)

**Files:**
- Create: `server/src/kit/gatewayReads.ts`
- Test: `server/test/gateway-reads.test.ts`

**Interfaces:**
- Consumes: `FleetIO.readFileMeasured`, `kitPinOf` (`registry.ts`), Task 1's parser.
- Produces: `readLaunchRecord(io: Pick<FleetIO, 'readFileMeasured'>, reg: string, launch: { kind: 'fleet' | 'hand'; id: string }): Promise<Measured<LaunchRecord>>`
  (fleet: `$REG/<id>.launchcred`; hand: `$REG/kit/run/<id>.launchcred`, the id matched against `^hand-[0-9a-f]{12}$` before
  any path is built), and `readPinFresh(io, reg, id): Promise<Measured<KitPin>>` through `kitPinOf`. ENOENT is `absent`,
  every other failure and a line that does not parse are `unmeasured` with their own detail; no read is cached.

- [ ] **Step 1:** Failing tests: absent, unreadable (EACCES), torn line, a valid fleet line, a valid hand line, a hand id
  with a `/` or `..` refused before any read, and the same for the pin.
- [ ] **Step 2:** Run; FAIL. **Step 3:** Implement. **Step 4:** Run; PASS. **Step 5:** Commit.

### Task 5: The gateway doors (L4) and their composition

**Files:**
- Create: `server/src/kit/gatewayRoutes.ts`
- Modify: `server/src/server.ts` (registration), `server/src/index.ts` (the budget state and the shadow ring, built once)
- Test: `server/test/gateway-routes.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 4; `checkMailToken` (`coord/token.ts`); `attributionVerdict` (`coord/attribution.ts`); the lane
  row read the Shadow lanes card uses; `linearProxyAnswer`.
- Produces: `POST /api/gateway/tools` (body `{ byId, byUuid? }`, answers `{ tools: GatewayTool[] }` for the services the
  launch's kit names, through the same verdict with `tool: '*'` skipping only the tool step) and `POST /api/gateway/call`
  (body `{ byId, byUuid?, service, tool, input }`; headers `x-ccrc-mail-token` and `x-ccrc-launch-credential`). Each
  `onRequest` checks the box token first and refuses anything but `ok` with `unauthenticated`, before the body is read.
  A pass in live calls `linearProxyAnswer` and answers its status and payload; shadow answers `gateway-shadow` with
  `would`. Both are POSTs, so the one answer hook masks every answer. `registerGatewayRoutes(app, deps: GatewayDeps)`;
  `GatewayShadowRing` with `record(v)` and `view(): { counts: Record<string, number>; last: GatewayRecordRow[]; since: number }`.
- The credential header is never logged, echoed in a refusal detail or journalled; a refusal detail never quotes it.

- [ ] **Step 1:** Failing route tests over `buildServer` with a fixture FleetIO: each refusal word end to end with its
  status; a live pass reaching the mock Linear fetch for a fleet launch and a hand launch; Review Focus 1 (the record
  replaced between two calls: the second call refuses `launch-credential-mismatch`); Review Focus 3 (a mock issue body
  holding a fixture secret the masker knows comes back masked); Review Focus 4 (the fixture FleetIO failing every read:
  `launch-credential-unmeasured`, no Linear call); shadow never calls the mock fetch; a tokenless call reads no body.
- [ ] **Step 2:** Run; FAIL. **Step 3:** Implement and compose. **Step 4:** Run; PASS. **Step 5:** Commit.

### Task 6: The Shadow lanes row and the Kit page's record line

**Files:**
- Modify: `shared/lane-arm.ts` (`KIT_GATEWAY_LANE = 'kit-gateway'`, its words, its Live confirm), `server/src/coord/schema.ts`
  (one migration seeding `('kit-gateway', 'shadow', 0)`, its number asked of the coordinator first), `shared/kit.ts`
  (`KitStoreAnswer.gateway`), `server/src/kit/routes.ts` (`GET /api/kit` carries the ring's view), the pwa Kit page and its words
- Test: `server/test/coord-db.test.ts` and its count neighbours, `server/test/kit-routes.test.ts`, the pwa shadow-lanes and Kit page suites

**Interfaces:**
- The row's Live confirm, exact copy: "The gateway stops recording in shadow and answers sessions' Linear calls from its next
  call." / "Its shadow record is the Kit page's gateway line; read it first if you have not." / "A launch credential is
  attribution and an accident guard on one Unix user, not a wall: a process of that user can read another's files." /
  "Shadow sets it back at any time."
- The Kit page line: "Gateway (shadow|live): N calls since <time>, M would pass; last refusals: <word> ×n" and, when the ring is
  empty, "Gateway: no call since the server started".

- [ ] **Step 1:** Mail the coordinator for the migration number; write nothing until the answer.
- [ ] **Step 2:** Failing tests: the row seeded `shadow`; the confirm's four lines; `GET /api/kit` carries `gateway`; the page
  draws both line forms. **Step 3:** Run; FAIL. **Step 4:** Implement. **Step 5:** Run; PASS; the browser check of the
  Kit page and the Shadow lanes card in both themes. **Step 6:** Commit.

### Task 7: The census, the gate and the rules

**Files:**
- Modify: `server/src/auth/gate.ts` (two EXEMPT rows, each with its reason: box token first, never a cookie),
  `server/test/box-token-census.test.ts` (`GATEWAY_DOORS`, the file read as a lane source of its own, both directions),
  `CLAUDE.md` (the box-token bullet's sentence for the two doors), the rings data for the new files (C12, rings by imports)
- Test: `box-token-census`, the gate's table test, `rings`, `ccd-contexts`, `single-definition`, `growth-check`, `deviation-refs`

- [ ] **Step 1:** `CLAUDE.md` is held by #3980: build this after it lands, or send its holder a packet. **Step 2:** Add the
  rows; run every guard; each new census row goes red when its door or its sentence is removed (measured). **Step 3:**
  Write the task note `docs/superpowers/programs/kit/w4-gateway.md`. **Step 4:** Commit; merge probe; push once; draft PR.

## PR B: the fleet box (a later run, after #3980 lands)

**PR B's decisions (run 4658; the coordinator's yes in mail of 2026-12-02).** The carried items from PR A's reviews are decided
here; the task note `docs/superpowers/programs/kit/w4-gateway-pr-b.md` holds the evidence.
- **m5 (review 4650): ccd ends a hand run's credential when the run ends.** `ccd kit-run` runs the launcher as a child, not by
  `exec`, and an exit trap removes the value and the record; the person's terminal behaves as before (the launcher keeps the
  foreground process group and the terminal as its input, SIGTERM and SIGHUP are forwarded, a Ctrl-C reaches it through the
  terminal, the exit status is the launcher's). A killed `kit-run` leaves the pair until `kit-run`'s 8-day sweep takes it. The
  server does not age a record by its `at`. D-9251.
- **A1 (review 4650): the gateway reads a fleet pin as naming a service only when the pin is `live` and its record is `ok` or a
  bare lane word**; anything else is `kit-lacks-service`. ccd's half: a shadow, kit-less or refused launch writes no credential.
- **Task 9 gets a second string in `shared/api.ts`**: the digest record's write rule beside the pin's. D-9252.
- **Task 10's service entry** is an ordinary entry `ccrc-linear=builtin` with `builtin: false` (the flag stays `ccrc`'s alone, so
  the kit digest is the same on every reader). D-9253.

### Task 8: ccd mints the credential at each launch

**Files:**
- Modify: `ccd/ccd` (the live arm's compose, `kit-run`, `_reg_purge`, `kit-run`'s sweep)
- Test: `server/test/ccd-launch-credential.test.ts`, `server/test/launch-record-parity.test.ts`

Each live kit spawn, before the pane: 32 bytes from `/dev/urandom`, base64url, written to `~/.cc-sessions/kit/cred/<id>`
(directory 0700, file 0600, temp file and `mv`), then `$REG/<id>.launchcred` the same way; `kit-run` does the same for its
`hand-<12 hex>` with the hand record's `entries=`. A failed write refuses the live launch with a new launch word
`launch-credential-unwritten` (it joins `KIT_LAUNCH_WORDS` and `KIT_RECORD_WORDS`, held equal by the existing parity
test). `_reg_purge` removes both files with the row. Every swap, resume, rescue and supervisor restart passes through the
same spawn, so each gets a fresh value.

- [ ] Steps: failing tests in fixture HOMEs (a first launch writes both files with their modes; a relaunch replaces both
  and the old digest is gone; a write failure refuses with the word; the purge removes both; a hand run writes its pair;
  no file is written under any home, hashed before and after); the parity test holds ccd's line to
  `parseLaunchRecordLine`; implement; the growth guard measured, with a waiver under a number issued to this wave if over the limit; commit.

### Task 9: Nobody but `ccrc-mcp` reads the value

**Files:**
- Modify: `shared/api.ts` (`'~/.cc-sessions/kit/cred/**'` added inside the existing `ACCOUNT_SECRET_PATHS` line: no new
  code line), `ccd/install-session-hooks.sh` (its copy), `ccd/session-hook.sh` (the account arm's read rows),
  `server/test/fixtures/account-deny/must-allow.json`
- Test: `session-hook-account-deny.test.ts` and every `session-hook*` suite; `account-deny.test.ts`

- [ ] Steps: failing rows for `cat`, `head`, `cp`, `base64`, `xxd` and a Read of a credential file, for a top-level session,
  a coordinator, a child and each one's subagent (Review Focus 5); open rows that still list the directory's other files;
  the hook and deny rule designed by an Opus subagent; implement; each row red with its rule removed; commit.

### Task 10: The service package rides the kit

**Files:**
- Modify: `server/src/kit/decideKit.ts` (`layerRefusalOf` and `decideKit` accept a `GATEWAY_SERVICES` package as a
  built-in entry, version `builtin`), `ccd/ccd` (the composer passes no `--plugin-dir` for a built-in service entry and
  never reads it as `package-absent`), the pwa layer picker (offers the service packages, labelled "gateway service")
- Test: `kit-decide.test.ts`, `ccd-kit-roles.test.ts`, the pwa picker suite

- [ ] Steps: failing tests (a role layer naming `ccrc-linear` mints a kit whose entries carry it; the live compose with it
  has no extra flag; the Overlord accepts it, since it carries no hook); implement; commit.

### Task 11: `ccrc-mcp` and the client's gateway rows

**Files:**
- Create: `ccd/kit/ccrc-mcp.mjs` (MCP over stdio: `initialize`, `tools/list`, `tools/call`; no dependency)
- Modify: `ccd/lib/kit-ccrc.json` and `_inst_kit_ccrc` (`ccd/ccrc`: the package gains `bin/ccrc-mcp.mjs` and `.mcp.json`
  naming the server `ccrc`), `ccd/ccrc-api` (`gateway tools` and `gateway call`, reading the value file for this launch
  and sending it as the header; the closed table), `ccd/session-hook.sh` (the `gateway` rows refused on a session's Bash,
  an accident guard as the quiz rows are)
- Test: `server/test/ccrc-mcp.test.ts` (a real `ccrc-mcp` process ↔ the real `ccrc-api` ↔ a loopback server with a mock
  Linear fetch), `ccrc-api-closed.test.ts`, the hook suites

`ccrc-mcp` learns its launch from `ccrc-api whoami` on the fleet, or `CCRC_LAUNCH_ID` that `kit-run` sets for a hand run,
holds no service credential and no box token, and maps an MCP refusal to a tool error carrying the refusal word only.

- [ ] Steps: failing tests (tools listed only for the kit's services; a call returns the mock issue; every refusal word
  surfaces as the tool error's text; no credential in stdout, stderr or the MCP frames); implement; commit.

### Task 12: The measurement that meets the checkpoint

**Files:**
- Create: the rig scenario `kit-w4-gateway-linear` under `server/test/delegation-rig/` and its test
- Modify: the task note

In the rig (mock API, fixture home, private tmux): a kit launch with `ccrc-linear` in its layer lists `ccrc`'s Linear
tools; the scripted model calls `linear_issue`; the tool result is the loopback server's mock issue; the fixture fleet tree
(every fixture HOME, the registry, the transcripts and the rig's logs) holds no byte of the fixture Linear key, scanned
after the run; a second launch of the same id makes the first credential refuse. If the mock API cannot script a tool
call, Task 11's process test is the measurement and the rig gap is reported as a stop.

**What the operator does to arm it** (one item, raised by the coordinator when PR B lands): add `ccrc-linear` to the
plain role layer in the Kit place; set the Shadow lanes row "Kit gateway" to Live; run `ccrc run` in a project and ask
Claude to read one Linear issue. The checkpoint reads met when the Kit page's gateway line shows that call passed for the
hand launch's id (a read writes no Linear journal row: the journal records writes only, and a hand launch may only read),
and Claude's answer carries the issue, while the fleet box holds no `~/.ccrc/linear/` and no Linear key file. Before that,
the fixture evidence (Tasks 3 and 5): a hand read reaches the proxy's entry only after its credential and kit checks pass,
and a hand write never reaches it.

## Not in this wave

OAuth passthrough (Figma, Atlassian) and the "signed in on N of M homes" line (wave 14); the credential for mail, claims
and approvals (later).

## Deviations found

The programme coordinator issued D-9239 to D-9242 to this wave (run 4639, fix round 1 of review 4650). Each groups the
departures that share a cause; the task note `docs/superpowers/programs/kit/w4-gateway.md` §3 lists them row by row.

- **D-9239** (kit-w4-door-shape): the doors are built the way the census and the Linear proxy's doors are, not as the plan
  drew them. The budget state and the record live inside `registerGatewayRoutes`, one per server, not in `index.ts`; each
  registration passes its own `checkMailToken` verdict to `onRequest` (no `opts(route)` helper), so the census reads each as a
  box-token lane; both doors carry the proxy's outer limiter (1200 a minute) and answer Fastify's body errors in ccrc's
  refusal words; and the other-lanes census gains the `linear-entry` door class for the call door, whose live pass reaches
  `linearProxyAnswer`'s one `refuseOtherLane`, while the tools door is `stays-open`.
- **D-9240** (kit-w4-attribution-first): a fleet launch's attribution is the box-token lanes' check, read before the
  credential and never shadowed. So Review Focus 4 and Task 5 Step 1 answer differently from what they say: with the fleet
  box unreadable, a fleet launch answers the attribution's `registry-unmeasurable` (a hand launch, which has no attribution,
  still answers `launch-credential-unmeasured`), and an attribution refusal is refused in both lanes, where the plan's verdict
  order says refusals above the lane step are shadowed. Both fail shut and call no service.
- **D-9241** (kit-w4-proxy-owns-its-clock): the gateway does not hand the entry its request's start, so the entry's
  twenty-second budget starts at the entry (the proxy's own routes are unchanged), and the live checkpoint is met by the Kit
  page's gateway line showing the hand read passed, not by a journal row, because a Linear read writes none.
- **D-9242** (kit-w4-record-before-live): what the operator reads before going Live differs from the plan's words. The tools
  door records nothing and spends no budget, and offers a hand launch its read tools only; shadow records the word live would
  reach before its budget, which shadow neither checks nor spends, so `gateway-budget` appears only in live; a live pass is
  recorded by the Linear entry's answer (`pass` only on its ok, else its word) and each lane is counted apart; and the Live
  confirm's first line is the card's stock one ("Kit gateway stops recording in shadow and acts from its next event."),
  because the Shadow lanes card gives a lane no first line of its own, with the credential sentence as the row's own line.

The programme coordinator issued D-9250 to D-9253 to PR B (run 4658). The task note
`docs/superpowers/programs/kit/w4-gateway-pr-b.md` §3 lists them row by row.

- **D-9250** (kit-w4-cred-mint-shape): the mint departs from Task 8's words in three ways. `launch-credential-unwritten` joins
  `KIT_LANE_WORDS` as well as `KIT_LAUNCH_WORDS` and ccd's `KIT_RECORD_WORDS`, so a first launch that records it is tried again
  at the next spawn instead of being pinned for good (a write that failed is a fact of the box at that moment, not of the pin). At
  a first launch the credential is minted after the compose passes and before the pin is written, and a pin that cannot be
  written takes the fresh pair back. A live pin's later spawn removes the last launch's pair before any check, so a relaunch
  refused for any reason leaves no credential standing.
- **D-9251** (kit-w4-hand-run-child): `ccd kit-run` no longer `exec`s the launcher (Task 8 and wave 6's note: it did). It runs it
  as a child so the credential ends with the run (review 4650 m5, decided above): the child is started in the background of a
  shell with no job control, so it stays in the terminal's foreground process group, with the terminal as its input and SIGINT
  and SIGQUIT restored, because bash runs a trap only after a foreground child ends and SIGTERM and SIGHUP must be forwarded while
  it runs. Its 8-day sweep also takes hand records and values a killed run left.
- **D-9252** (kit-w4-deny-widening): Task 9 named one string in `shared/api.ts`; PR B adds two, each inside an existing line: the
  value directory in `ACCOUNT_SECRET_PATHS` and the digest record `~/.cc-sessions/*.launchcred` in `ACCOUNT_WRITE_DIRS` (the
  coordinator's yes: a session could otherwise overwrite a peer's record). The hook also refuses reads that reach the value without
  naming it (a recursive `grep` or `rg` of the registry or its `kit` directory, the Grep tool on either, a glob that can match
  `kit/cred`), so one existing open row in `session-hook-account-deny.test.ts` moved from the `kit` directory to `kit/ccrc`.
- **D-9253** (kit-w4-fleet-shape): Tasks 10 to 12 as built. The service entry is `{name: 'ccrc-linear', version: 'builtin',
  builtin: false}`, and ccd holds its own list of service entries (`KIT_SERVICE_ENTRIES`, held equal to `GATEWAY_SERVICES` by
  `kit-pin-compose-parity.test.ts`), because ccd cannot import the TypeScript table. `ccrc-mcp` does not ask `ccrc-api whoami`
  for its launch: the client resolves it itself (`CCRC_LAUNCH_ID`, else the pane) and reads the value, so `ccrc-mcp` never
  touches it. The rig measures Claude Code's leg (the package's `.mcp.json` loaded, a tool listed and called) with a stub client;
  the server's leg (credential, kit, refusal words, no value in any frame) is measured by `ccrc-mcp.test.ts` against a real
  loopback server. The scan for the Linear key is that test's too (fix round 1, review 4677 F2): after a fleet call and a
  hand call that reached the Linear stand-in with the fixture key, no regular file present in the fixture HOME (which
  holds the registry, the credentials, records and pins and the client's logs) outside the server's slot store
  (`~/.ccrc/linear/`), no MCP frame and no stderr of the tool server holds the whole key as text, and planted copies are
  found (fix round 2, review 4683 A5, A6: a truncated, base64 or hex copy, a file behind a link and the client's temp
  file outside the HOME are not scanned). No Claude Code transcript is
  scanned: none exists in that test, and the rig's run, which has one, holds no Linear key anywhere (its client is a stub).
