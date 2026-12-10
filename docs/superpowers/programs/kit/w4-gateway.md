# Kit wave 13: the credential gateway, PR A (the server side)

**Task note** · 2026-12-02 · Run 4639 · Plan: `docs/superpowers/plans/2026-12-02-kit-w4-gateway.md` (Tasks 1 to 7) ·
Spec: `docs/superpowers/specs/2026-11-27-kit-design.md` (W4, §5)

## In short

The server now has a credential gateway: two box-token doors, `POST /api/gateway/tools` and `POST /api/gateway/call`, that a
launch's MCP gateway will call with its launch credential beside the box token. One L1 verdict checks the service and the
tool, the launch's attribution, the credential against the digest ccd recorded, the kit, a hand launch's writes, the lane and
a budget. A live pass answers through the Linear proxy's own in-process entry, which still owns the key, the buckets, the
policy point and the journal. A Shadow lanes row, **Kit gateway**, seeded Shadow by migration 152, keeps it recording only:
every call verdict goes into an in-memory record of 200, which the Kit page shows as one line.

Nothing on the fleet box changes in this PR. ccd does not mint a credential yet and no `ccrc-mcp` exists, so no session
reaches these doors: that is PR B (Tasks 8 to 12), a later run after #3980 lands.

## 1. What was built

| Task | What | Where |
|---|---|---|
| 1 | The gateway's vocabulary: one service (`linear` → package `ccrc-linear`), its thirteen tools derived from one verb record held equal to the proxy's verbs, the launch record's grammar, the credential header, eleven refusal words | `shared/gateway.ts`, `shared/refusal.ts` |
| 2 | The verdict, the tools verdict, the budget (60 a minute per launch, 600 per service, kept only on a pass) | `server/src/kit/gatewayVerdict.ts`, `gatewayBudget.ts` |
| 3 | The Linear proxy's in-process entry, `linearProxyAnswer`; the routes call it after attribution | `server/src/linear/proxyRoutes.ts`, `server/src/refuse.ts` (`AnswerSink`) |
| 4 | The two fresh reads: the launch record and the pin, measured at every call, the id checked before any path is built | `server/src/kit/gatewayReads.ts` |
| 5 | The two doors, the record ring, the composition in `server.ts` (the Linear proxy's deps built once and shared) | `server/src/kit/gatewayRoutes.ts`, `server/src/server.ts` |
| 6 | The Shadow lanes row (migration 152), `KitStoreAnswer.gateway` on `GET /api/kit`, the Kit page line | `shared/lane-arm.ts`, `server/src/coord/schema.ts`, `shared/kit.ts`, `server/src/kit/routes.ts`, `pwa/src/kit/` |
| 7 | The gate's EXEMPT rows and counts, the census as a lane source | `server/src/auth/gate.ts`, `server/test/auth-gate.test.ts`, `server/test/routeRegistrations.ts`, `server/test/box-token-census.test.ts` |

## 2. The Linear programme's three conditions (Task 3)

The proxy file is the Linear programme's. Its coordinator answered the first packet "not as sent" and consented to the
revised one. The three conditions, the first and third with tests in `server/test/linear-proxy-seam.test.ts`, the second held
by the type check:

- **A route's twenty-second budget still starts before its attribution.** The route takes the moment first and hands it to
  the entry. Pinned by a slow attribution that leaves no room for a second call.
- **The answer collector is typed against what it supports.** `AnswerSink` in `refuse.ts` (`code`, `header`, `send`);
  `refuseRoute` is generic over it, so every existing caller keeps its Fastify reply type. No cast. No test of its own: the
  server's `tsc` is what refuses a wider use.

The seam file's route-versus-entry cases compare the entry with its own route, which is now the entry plus one copy step, so
they hold that the copy loses nothing; what pins the routes' behaviour from before the move is the unchanged
`linear-proxy-routes`, `-auth` and `-deadline` suites, which pass.
- **Hand-launch writes are refused before any Linear call** (`hand-write-refused`, 403). The journal and the policy point are
  unchanged: an id spelling is not launch attribution. The entry refuses a write with no uuid before any bucket, journal row
  or call; the gateway's verdict refuses it before its budget, so it never reaches the entry.

**Known limit, owned by the Linear programme:** a hand launch (`ccrc run`) may only read Linear through the gateway. Hand
writes wait for a later change of the Linear programme's, which would decide how a hand launch is attributed in the journal
and at the policy point. This is not a follow-up of the Kit programme.

## 3. Departures from the plan

Each row carries the number that groups it, defined in the plan's "Deviations found".

| D | Plan said | Built | Why |
|---|---|---|---|
| D-9239 | `index.ts` builds the budget state and the ring | Built inside `registerGatewayRoutes`, one per server | No L5 edit for state only the two doors use; `server.ts` hands the ring's view to the kit routes. |
| D-9239 | `opts(route)` helper with the token check inside | Each registration passes its own `checkMailToken` verdict, as the proxy's do | The census reads a lane by the check inside its registration. |
| D-9239 | — | The same outer limiter as the proxy (1200 a minute) on both doors, and the body errors in ccrc's refusal words | A token holder's flood is not counted by the gateway's budget, which charges only a pass. |
| D-9239 | — | The other-lanes census gains one door class, `linear-entry`, for the call door; the tools door is `stays-open` | The call door is not a Table 1 lane of its own: a live pass reaches `linearProxyAnswer` with the caller's id, whose one `refuseOtherLane` refuses the Overlord's session a write. `gateway-routes.test.ts` pins it end to end. |
| D-9240 | Review Focus 4 and Task 5 Step 1: a link that is down answers `launch-credential-unmeasured` | A fleet launch answers its attribution's `registry-unmeasurable`; a hand launch `launch-credential-unmeasured` | Attribution is checked before the credential. Both cases are tested, and neither calls Linear. |
| D-9240 | The verdict order: a refusal above the lane step is shadowed | A fleet launch's attribution refusal is refused in both lanes, never shadowed | Identity is the box-token lanes' check, not the gateway's to shadow (`gateway-verdict.test.ts`, `gateway-routes.test.ts`). |
| D-9241 | The gateway passes its request's start to the entry | It does not; the entry's budget starts at the entry | The gateway's clock is the server's wall clock, not the proxy's. The token check, body parse and fresh reads come before; the proxy's own budget is unchanged for its routes. |
| D-9241 | The live checkpoint is met by a Linear journal row for the hand read | Met by the Kit page's gateway line showing that read passed | A read writes no journal row (the Linear programme's point); reworded in the plan. |
| D-9242 | — | The tools door records nothing in the ring and takes no budget; it offers a hand launch its read tools only | It calls no service. |
| D-9242 | The shadow verdict includes the budget | Shadow returns before the budget, which it neither checks nor spends; `gateway-budget` appears only in live | Chosen over checking it in shadow: a shadow budget would refuse calls that cost nothing. The row's shadow note, the doors' header and the record row's doc say so. |
| D-9242 | A pass is recorded as the verdict reaches it | A live pass is recorded by the Linear entry's answer (`pass` only on its ok, else its refusal word or `http-<status>`, `internal` when the entry throws), and each lane is counted apart | So the Kit page line never reads an entry refusal, or a shadow would-pass, as passed. |
| D-9242 | The Live confirm's first line: "The gateway stops recording in shadow and answers sessions' Linear calls from its next call." | The card's stock first line, "Kit gateway stops recording in shadow and acts from its next event.", with the credential sentence as the row's own line | The Shadow lanes card gives a lane no first line of its own (`LANE_ARM_TEXT.confirmLines`); `shadow-lanes-section.test.tsx` holds the sheet. |

## 4. What the record holds

A row names when, the launch (fleet or hand, and its id), the service and tool (only names the gateway offers, otherwise
empty, so no caller text is kept), the lane and the outcome word. Never the credential, its digest or the input. Each lane's
outcomes are counted apart, from when the record began (its first call or first read, not the server's start); a restart
empties it. A live pass is recorded only once the Linear entry has answered, by that answer.
`gateway-routes.test.ts` scans every answer, console line, ring view and journal row for a distinctive fixture credential
across a pass, a mismatch, a missing record and a shadow call; planting the credential into one refusal detail turns it red.

## 5. For PR B

- `ccd` mints the credential at each launch and writes `$REG/<id>.launchcred` (fleet) or `$REG/kit/run/<id>.launchcred`
  (hand), the line `parseLaunchRecordLine` reads.
- `ccrc-mcp` lists through `/api/gateway/tools` and calls through `/api/gateway/call` via `ccrc-api`.
- The deny lists gain the credential directory inside the existing account-secret line.
- The built-in package `ccrc-linear@builtin` names the service in a kit.
- CLAUDE.md's box-token bullet already names the two doors (this PR, after #3980 landed), and since fix round 1
  `box-token-census.test.ts` holds it: deleting the sentence turns that suite red. PR B adds what the fleet side changes
  there, if anything.
- **Carried from review 4650 (A1):** the kit check also requires a live pin with an ok record, or a lane word, before a
  fleet launch's kit is read as naming the service; PR B's plan decides how.
- **Carried from review 4650 (m5):** `LaunchRecord.at` is parsed and never read, so a hand run's record stays valid while
  its file exists. Either ccd removes a hand run's record when the run ends, or the server ages it by its `at`; PR B's plan
  decides which, and it is a requirement of PR B.

## 6. Fix round 1 (review 4650, call 2823)

| Item | What changed | Held by |
|---|---|---|
| F1 | The box-token bullet's gateway sentence is pinned: the bullet must name each of `GATEWAY_LANES` | `box-token-census.test.ts` (measured red with the sentence deleted) |
| F2 | The `kit-gateway` row is in the Shadow lanes section test: its notes, no gate, no shadow log, and the Live confirm with the credential sentence | `shadow-lanes-section.test.tsx` (measured red with the sentence deleted); the stock first line is D-9242 |
| A2, m8 | One owner each: the kit entry list's reader `parseKitEntries` (`shared/kit.ts`), which `parseKitRoute` and the launch record reader call; the hand launch id grammar `HAND_LAUNCH_ID_RE` and the identity shape `GATEWAY_IDENTITY_RE` (`shared/gateway.ts`), imported by the verdict and the reads | `single-definition/kit-gateway.test.ts` (measured red on a planted copy of each); it also holds the gateway's identity shape equal to the Linear proxy's. The older lanes that spell the same identity shape (the proxy, its journal and policy point, continuity, linking, coord) predate this wave and are left as they are; the Linear proxy's file is unchanged |
| m1 | A live pass is recorded by the entry's answer (`gatewayAnswerOutcome`, L1) | `gateway-routes.test.ts` and `gateway-verdict.test.ts` (measured red with `pass` recorded before the entry) |
| m2 | Counts are kept per lane; the Kit page line reads the newest row's lane only | `gateway-routes.test.ts`, `kit-words.test.ts` (both measured red with the lanes merged) |
| m3 | The shadow note, the doors' header and the record's doc say the budget is checked only in live (the choice; D-9242) | words |
| m4 | "since the server started" corrected in `shared/kit.ts`, the doors' header and the Kit page's empty line | words |
| m6 | The two route test titles say what they check; the kit case now has a real no-pin step | `gateway-routes.test.ts` |
| m7 | The seam file's header says what it can and cannot pin; §2 above too | words |
| m9 | The doubled-header comment says what Node does (one joined value, refused as a mismatch), with a test | `gateway-routes.test.ts` (measured red when the joined value is split) |
| m11 | The attribution refusal that is never shadowed is in §3 | D-9240 |
