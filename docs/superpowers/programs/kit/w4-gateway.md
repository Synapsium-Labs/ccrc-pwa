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
revised one. The three conditions, each with its test in `server/test/linear-proxy-seam.test.ts`:

- **A route's twenty-second budget still starts before its attribution.** The route takes the moment first and hands it to
  the entry. Pinned by a slow attribution that leaves no room for a second call.
- **The answer collector is typed against what it supports.** `AnswerSink` in `refuse.ts` (`code`, `header`, `send`);
  `refuseRoute` is generic over it, so every existing caller keeps its Fastify reply type. No cast.
- **Hand-launch writes are refused before any Linear call** (`hand-write-refused`, 403). The journal and the policy point are
  unchanged: an id spelling is not launch attribution. The entry refuses a write with no uuid before any bucket, journal row
  or call; the gateway's verdict refuses it before its budget, so it never reaches the entry.

**Known limit, owned by the Linear programme:** a hand launch (`ccrc run`) may only read Linear through the gateway. Hand
writes wait for a later change of the Linear programme's, which would decide how a hand launch is attributed in the journal
and at the policy point. This is not a follow-up of the Kit programme.

## 3. Departures from the plan

| Plan said | Built | Why |
|---|---|---|
| `index.ts` builds the budget state and the ring | Built inside `registerGatewayRoutes`, one per server | No L5 edit for state only the two doors use; `server.ts` hands the ring's view to the kit routes. |
| Review Focus 4: a link that is down answers `launch-credential-unmeasured` | A fleet launch answers its attribution's `registry-unmeasurable`; a hand launch `launch-credential-unmeasured` | Attribution is checked before the credential. Both cases are tested, and neither calls Linear. |
| The gateway passes its request's start to the entry | It does not; the entry's budget starts at the entry | The gateway's clock is the server's wall clock, not the proxy's. The token check, body parse and fresh reads come before; the proxy's own budget is unchanged for its routes. |
| The live checkpoint is met by a Linear journal row for the hand read | Met by the Kit page's gateway line showing that read passed | A read writes no journal row (the Linear programme's point); reworded in the plan. |
| — | The tools door records nothing in the ring and takes no budget; it offers a hand launch its read tools only | It calls no service. |
| — | The same outer limiter as the proxy (1200 a minute) on both doors, and the body errors in ccrc's refusal words | A token holder's flood is not counted by the gateway's budget, which charges only a pass. |
| `opts(route)` helper with the token check inside | Each registration passes its own `checkMailToken` verdict, as the proxy's do | The census reads a lane by the check inside its registration. |
| — | The other-lanes census gains one door class, `linear-entry`, for the call door; the tools door is `stays-open` | The call door is not a Table 1 lane of its own: a live pass reaches `linearProxyAnswer` with the caller's id, whose one `refuseOtherLane` refuses the Overlord's session a write. `gateway-routes.test.ts` pins it end to end. |

## 4. What the record holds

A row names when, the launch (fleet or hand, and its id), the service and tool (only names the gateway offers, otherwise
empty, so no caller text is kept), the lane and the outcome word. Never the credential, its digest or the input.
`gateway-routes.test.ts` scans every answer, console line, ring view and journal row for a distinctive fixture credential
across a pass, a mismatch, a missing record and a shadow call; planting the credential into one refusal detail turns it red.

## 5. For PR B

- `ccd` mints the credential at each launch and writes `$REG/<id>.launchcred` (fleet) or `$REG/kit/run/<id>.launchcred`
  (hand), the line `parseLaunchRecordLine` reads.
- `ccrc-mcp` lists through `/api/gateway/tools` and calls through `/api/gateway/call` via `ccrc-api`.
- The deny lists gain the credential directory inside the existing account-secret line.
- The built-in package `ccrc-linear@builtin` names the service in a kit.
- CLAUDE.md's box-token bullet already names the two doors (this PR, after #3980 landed); PR B adds what the fleet side
  changes there, if anything.
