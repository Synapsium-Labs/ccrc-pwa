import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AuthVerdict } from '../../../shared/api.js';
import { AuthSecretUnusable, readAuthSecret, type AuthSecret } from './secret.js';
import { SESSION_COOKIE, expireCookie, parseCookies } from './cookie.js';
import type { SessionStore } from './sessions.js';

/**
 * THE GATE. One `onRequest` hook stands in front of all 409 routes, the static
 * wildcard, the SPA fallback and all three websocket upgrades.
 *
 * ONE HOOK, NOT A PER-ROUTE CHECK, and that is the whole design: a route added
 * next month is gated because it exists, not because someone remembered. The
 * complement of that is the {@link EXEMPT} table below — the only way past the
 * gate is to be NAMED in it, with a reason, in a file whose test asserts the set
 * in both directions.
 *
 * IT FAILS SHUT. Every ambiguous state denies: no cookie, an unparseable cookie,
 * a session past its TTL, a session stamped with a superseded generation, an
 * ABSENT passphrase file, a present-but-unreadable one, and — the belt-and-braces
 * case — a caller that armed the flag without measuring the secret at all. The
 * one paid lesson this inverts is `server/src/coord/token.ts`'s D-39: there,
 * `'unconfigured'` was folded into `'ok'`, so a box that had never been given a
 * token answered the same as a box whose token matched, and `/api/mail` ran
 * unauthenticated for every caller. THE SAME MISTAKE, INVERTED, IS THE TRAP HERE:
 * `'unconfigured'` must never mean "let them in". It is spelled as its own arm of
 * {@link authVerdict}'s switch, denying, with this comment beside it.
 *
 * THE VERDICT IS PURE; THE HOOK IS NOT. {@link authVerdict} reads three values it
 * is handed — the flag, an already-MEASURED secret state, and an in-memory
 * session store — plus three fields off the request, and touches no disk, no
 * clock and no `reply`. {@link measureSecret} (the disk) and {@link installGate}
 * (the clock, the `reply`, the socket) are the L4 half. That split is what lets
 * the decision be exercised against a plain object in `auth-gate.test.ts` without
 * a server, and it is why `now` is a parameter here and `Date.now()` appears
 * exactly once, in the hook.
 */

/**
 * EXEMPT — the routes the gate lets through, each with the reason it is here.
 *
 * KEYED BY METHOD **AND** PATH, which is not decoration — though the example
 * that used to justify it has since moved, and saying so is the honest version.
 * `/api/runs` was the illustration: a box-token machine lane as a POST, gated as
 * a GET. D-149 made the GET exempt-but-authenticated too, so today BOTH methods
 * of both multi-method paths on this surface (`/api/runs`, `/api/mail`) are in
 * the table. The mechanism is unchanged and still load-bearing, but its argument
 * is now forward-looking rather than illustrated by a live pair:
 *
 * AN EXEMPTION IS A DECISION ABOUT A (METHOD, PATH) PAIR, AND ONLY THAT PAIR.
 * Under a path-only table, `DELETE /api/runs` registered next month would be
 * exempt for free — inheriting a hole nobody decided about, from an entry
 * written for a read. Each of the two `/api/runs` entries carries its own,
 * DIFFERENT reason precisely because they are two different decisions that
 * happen to agree today. `HEAD` is normalised to `GET` by {@link exemptKey} —
 * HEAD is GET without a body, and Fastify auto-exposes one per GET route.
 *
 * THE PATH IS THE MATCHED ROUTE, NEVER THE RAW URL (`exemptKey` takes
 * `request.routeOptions.url`, which Fastify fills in with the pattern the router
 * chose — `/api/mail/:id`, not `/api/mail/7?x=1`). A raw-url comparison would be
 * two defects at once: every param route would fall out of the table and start
 * 401ing the fleet's own machine lanes, and — the direction that matters — a
 * crafted url that differs from a table entry only in a query string, a trailing
 * slash or a percent-escape would be judged against a string the router never
 * used to pick the handler. Set membership on the ROUTER's own answer cannot
 * disagree with the handler that is about to run.
 *
 * THE NINE REASONS, and there are only nine:
 *
 *  1. `/health` — the liveness probe. `deploy/deploy.sh`'s final gate reads the
 *     shipped sha out of it to decide whether a deploy succeeded, from a shell
 *     with no browser and no session; a gated `/health` makes every deploy fail
 *     the moment the operator arms the flag. It publishes an `ok` and a build
 *     stamp and nothing about the fleet.
 *
 *  2. The one hundred and twenty-eight box-token machine lanes (the coordination routes, the Linear proxy's routes, #1444, the credential
 *     gateway's doors (Kit W4), and the programme
 *     ledgers' coordinator lanes, the coordinator call record's one, the remaining-work door's one, the flow outcome door's one, the request doors', the plan verbs', the linking standard's read, suggestion, confirm and one attached-issues capture, the hook's start report and its
 *     loads report, the door process's act-key claim, the hook's reports, the card door, the note door's lanes, the timer doors, the probe door's lanes, the replay quiz's record
 *     door, its unattended confirmation, the timer's tick report and the coordinator's Live on its baseline, the Overlord's inbox doors,
 *     its history door, its cursor read of the sequence, its board, its reader doors, its name pool doors and its research ask door, the act read, the programme lifecycle's end proposal and its reads, the
 *     section comments' coordinator doors, and the test box's frames read) plus
 *     `/api/notify`, `/api/pools/epoch`
 *     and `/api/updates/intent/:nodeId` — the fleet host's ingress. These callers
 *     are `curl` inside a Claude Code session, ccd's `notify.sh`, `ccd-pool-sync.timer`
 *     (account-pool-membership wave 1, T7, D-3084), from update-management W4,
 *     `ccd-update-sync.timer`, the operator's own shell on the fleet box (`ccrc quiz-record`, through `ccrc-api`), and `ccd-quiz-weekly.timer`;
 *     none of them has a cookie jar and never will. All one hundred and thirty-one CHECK the box token (`checkMailToken`), and the mail pair
 *     records every refusal — but "checks" is not "requires", and the difference is
 *     worth stating rather than rounding off, in BOTH directions rather than only
 *     one (D-1242: this paragraph used to say it in one, and was wrong in kind
 *     as well as in number). Most of the coordination lanes refuse every
 *     verdict but `'ok'`. The exempt-but-authenticated GETs
 *     (`GET /api/runs`, `/api/runs/:id/items`, `/api/runs/:id/signals`, `/api/feed`,
 *     `/api/lifecycle`, `/api/peers`, `/api/claims`, `/api/asks`, `/api/pools/epoch`,
 *     `/api/updates/intent/:nodeId`, `/api/landing`) do NOT: they take a live session cookie OR the token
 *     (D-149), which is why the coordinator can read its own wave ledger
 *     cookieless from the fleet host — and, for the newest members, why
 *     `ccd-pool-sync.timer` can pull the account-pool projection cookieless too, and
 *     why a fleet node's timer will pull its own update projection the same way.
 *     `/api/notify` is now a plain box-token lane like the rest. It used to pass
 *     `'legacy'` (no token presented) and `'unconfigured'` (this box was never
 *     given one) THROUGH, by the operator's rollout ruling, and this exemption
 *     was said to inherit that tolerance's lifetime. The box-token lifecycle
 *     removed both arms (spec 4.3): the server mints its own token at boot, and
 *     the route refuses every verdict but `'ok'`. A boot whose mint failed still
 *     leaves a box "never given one": it is unconfigured until the driver's retry
 *     mints, and the route refuses that state too. No exempt route in this
 *     reason can be reached by a caller with no credential at all. The entry
 *     stays because its caller still has no cookie; session-gating it was never
 *     the fix.
 *
 *     ORDER-PINNED PARAGRAPH. `box-token-census.test.ts` reads the number words
 *     above IN SEQUENCE — the box-token lane count first, the total second — so
 *     rewriting this the other way round is a true sentence and a red suite until
 *     that expectation moves in the same change (D-1233). Any OTHER number here
 *     is read as a claim about this surface too, so spell an unrelated one as a
 *     word the scan does not read.
 *
 *  3. `POST /api/auth/login` and `GET /api/auth/status` — the door, and the sign
 *     on it. A gate that gated its own login route would be a box nobody can
 *     enter; and the login screen has to know, BEFORE anyone types, whether the
 *     gate is even armed, whether a passkey exists to offer, and whether the
 *     rate-limit window is closed. `status` answers a MINIMIZED body to an
 *     unauthenticated caller (`ANON_VISIBLE`, `server.ts`) — the leak is
 *     enumerated in one place so a field added later cannot widen it silently.
 *     `POST /api/auth/logout` is deliberately NOT here: logging out is something
 *     only a logged-in caller can do.
 *
 *  4. `GET /*` — the static/SPA shell. The login screen has to be able to LOAD;
 *     the client bundle is public and the API is not. `@fastify/static` registers
 *     exactly one wildcard route for the whole of `dist-pwa/`, and every url that
 *     matches no other route lands on it — including the SPA fallback that
 *     `setNotFoundHandler` turns back into `index.html`. It can serve nothing but
 *     files under that directory (the `send` library refuses traversal), i.e.
 *     nothing but the bundle a browser downloads before it has logged in anyway.
 *
 *  5. `POST /api/auth/passkey/assert/start` and `…/assert/finish` — the passkey
 *     door. Identical in kind to reason 3: these two routes ARE how a passkey
 *     logs in, so gating them makes every enrolled key unusable. Their
 *     credential test is their OWN (`webauthn.ts`: origin, rpIdHash, a
 *     single-use challenge, a monotonic signature counter and an ECDSA
 *     signature over `authData ‖ sha256(clientDataJSON)`), which is a stronger
 *     check than the session gate could make — the gate has no session to look
 *     at yet, which is the point. They spend a SEPARATE, looser rate-limit
 *     budget (`PASSKEY_MAX_FAILURES`), and `assert/start` publishes the
 *     credential ids without which no browser can run the ceremony at all.
 *     The REGISTER pair is deliberately NOT here — see below.
 *
 *  6. The EXEMPT-BUT-AUTHENTICATED reads, introduced by `GET /api/runs`
 *     (D-149) in the whole-branch review rather than by any task review. It is
 *     reason 3's shape — a route that authenticates for ITSELF because the gate
 *     cannot make the right decision for it — arrived at from the opposite
 *     direction: not "the gate would lock everyone out", but "the gate reads the
 *     wrong credential for one of two callers".
 *
 *     THE LESSON, WHICH IS BIGGER THAN THE ROUTE. This table's entry for
 *     `POST /api/runs` used to end "GET /api/runs is the PWA read and is NOT
 *     here", and that sentence was FALSE one corpus over:
 *     `ccd/coordinator-skill/references/wave-lifecycle.md` makes the GET part of
 *     the pinned protocol, performed cookieless from the fleet host. The sweep
 *     in `auth-gate.test.ts` validated this table against the server's own route
 *     table in both directions and against every `checkMailToken` call site —
 *     and NEVER against consumers outside `server/`. The skills and `ccd/ccrc`
 *     read this HTTP surface too, and a route's "who calls this" is not a fact
 *     the server package can see about itself.
 *
 *     The handler requires a live session OR a valid box token, so the
 *     confidentiality the method-keyed table bought is unchanged.
 *
 *  7. `POST /api/token/claim` — a door that authenticates by a single-use code it
 *     issued itself (box-token lifecycle, spec 4.6). The fleet box's
 *     `ccrc token sync` trades a code the server sent it over the agent link for
 *     the next box-token value; it has no cookie jar, and it must not present the
 *     box token either, because the value being replaced may be the leaked one.
 *     The credential is the code: 32 random bytes, only their sha256 held, in
 *     memory, single use, a short TTL, bound to the measured fleet node id, the
 *     live-code compare running before any budget (`token/door.ts`). Being exempt
 *     it also skips the origin check, which is right for a machine caller.
 *
 *  8. `GET` and `POST /api/reader-lab/probe/:nonce/:name` — the reader lab's probe
 *     (the reader lab design, section 4). Its callers are sandboxed frames the lab
 *     page builds, whose requests carry no session cookie BY DESIGN: whether one
 *     ever does is the thing measured, so a gated probe would count nothing. It is
 *     not a door into anything. Every request that reaches its handler gets the
 *     same `204`, with no body and the same headers, whatever the nonce, the run or
 *     the name. No answer to a request that reaches no probe handler depends on
 *     whether a run exists. Fastify answers a malformed percent-escape 400 before
 *     any hook, on every box and by every method, and an over-long name 414 before
 *     any hook on a POST (and on a GET where no catch-all route matches). Anything
 *     else that reaches no probe handler (a HEAD, a path of another shape) gets a
 *     404 from the server's not-found handler where the built bundle's catch-all
 *     matches it (a GET or a HEAD on a box serving the PWA, `GET /*` being exempt).
 *     Where no catch-all matches (an API-only box, and a POST on any box), every
 *     `onRequest` hook still runs for it: it gets a 404 on a dark box and this
 *     gate's `no-session` refusal on an armed one for a caller with no session. A
 *     WebSocket upgrade that passes this gate is completed and closed, so none of
 *     it tells a run from none. The handler reads no body (Fastify
 *     buffers one up to a 1 KiB limit, and a refused one still answers `204`), sets
 *     no cookie and no CORS header, and changes nothing but the counters of a lab
 *     run that someone opened (a signed-in session on an armed box; anyone who
 *     reaches the port on a dark one, the owner then being the no-session owner; the
 *     open, read and close routes are NOT here), named by a nonce the server minted
 *     from sixteen random bytes, for at most the life `readerLab/runs.ts` derives
 *     from the lab's own caps; with no run open it counts nothing. It is a permanent
 *     surface on every box, inert until a session opens a run. Its POST, being
 *     exempt, skips the origin check, on purpose: its callers send origin `null`,
 *     and `needsOriginCheck`'s note below says why that costs nothing. A GET never
 *     takes one, and every WebSocket upgrade, this route's included, is
 *     origin-checked. Its counter
 *     (`readerLab/routes.ts#installReaderLabCounter`) is an `onRequest` hook added
 *     just before this file's: it counts and never answers, so a probe this gate
 *     refuses (a frame's WebSocket upgrade, origin `null`) is still counted, and the
 *     decision, with its journal line, stays here.
 *
 *  9. `POST /api/review/open` and `GET /review` — draft review by capability:
 *     the token in the body is the credential, and the read door reads no
 *     session. `GET /review` is the one fixed page that posts it, on a tap; it
 *     holds no snapshot and reads no session. `GET /review.html` and
 *     `GET /review/` are not exempt (X3 R2).
 *
 * NOT EXEMPT, and worth saying out loud because their absence is a decision:
 *  - `POST /api/token/rotate` — the console's "Rotate now". Session-only, like
 *    every update write (decision 15's reasoning): a holder of the box token must
 *    not be able to drive a rotation, and the operator is the one with a session.
 *  - `POST /api/auth/logout` — see 3 above.
 *  - `POST /api/auth/passkey/register/start` and `…/register/finish` — ENROLLING
 *    A KEY REQUIRES ALREADY BEING IN. This is the single most load-bearing
 *    exemption decision in Task 8, and it is the one that makes
 *    `attestation: 'none'` safe: an ungated enrol route would let anyone on the
 *    tailnet register their own authenticator and then log in with it forever,
 *    which is not a weakness in the crypto but a door beside it. Behind the
 *    gate, the only caller who can enrol is one who has already proven the
 *    passphrase — so a forged registration is an operator enrolling a key they
 *    control, i.e. exactly what enrolling a key is. (`webauthn.ts`'s module
 *    docstring states the same argument from the crypto side.)
 *  - `POST /api/coord/pause`, `POST /api/runs/:id/abandon`,
 *    `POST /api/claims/:id/break` and `POST /api/runs/:id/reclaim` — the FOUR
 *    routes `coord/routes.ts` leaves off the
 *    BOX-TOKEN gate on purpose (D-282 (was D-B4-9): the coordinator holds that token, and a
 *    pause it can lift is not a pause; build 9 D12 applies the same argument to
 *    the claim-break door, the third instance — the sessions that hold claims
 *    hold that token too; program-leverage wave 5 applies it to the fourth,
 *    where the locked-out party is a whole program whose coordinator is dead
 *    and whose copy of that token died on the box with it). That argument is
 *    about the box token specifically and does not transfer: they are the
 *    OPERATOR's doors, the operator is the one holding a session, and a
 *    session cookie is precisely the credential the coordinator does not
 *    have. Gating them here strengthens D-282 rather than reversing it.
 *
 *    The fourth door is where that last sentence has to be READ rather than
 *    assumed, because unlike the other three it takes a body: `claimedBy`,
 *    the session the run is handed to. The gate is what stops an anonymous
 *    caller naming one on an armed box. What stops a WRONG one is not a
 *    credential at all — it is the route's own re-measurement of the claimant
 *    it would displace, which refuses while that session is alive and refuses
 *    again when the registry cannot be measured.
 */
export const EXEMPT: ReadonlyMap<string, string> = new Map([
  ['GET /health',
    'the liveness probe deploy.sh reads the shipped sha from — no browser, no session, and a ' +
    'gated one fails every deploy the moment the flag is armed'],

  ['POST /api/notify',
    'ccd notify.sh on the fleet host — box-token gated like the mail ingress, every verdict but `ok` ' +
    'refused (the rollout tolerance for an absent or unconfigured token is gone); it has no cookie jar'],
  ['POST /api/mail',
    'the mail ingress — box-token gated and every refusal recorded (coord/routes.ts check 1)'],
  ['POST /api/mail/:id/ack',
    'a worker acking its own delivery — box-token gated, same check as the ingress'],
  ['GET /api/mail',
    "a session's own outstanding mail — box-token gated (requireMailToken)"],
  ['GET /api/mail/:id',
    'the envelope body channel the nudge points a worker at — box-token gated; mail from the Overlord\'s role only to its recipient\'s attributed pair or a signed-in console (request ids B)'],
  ['GET /api/mail/inbox',
    'a session reading its own mail before it acks it: box-token gated and attribution-checked'],
  ['POST /api/runs',
    'the coordinator opens a run — box-token gated'],
  ['GET /api/runs',
    'EXEMPT-BUT-AUTHENTICATED (D-149), the `GET /api/auth/status` pattern: this route has TWO ' +
    'callers, and the second one has no cookie jar. The coordinator skill reads it COOKIELESS from ' +
    'the fleet host — `wave-lifecycle.md:34` makes "ask GET /api/runs and read the run row\'s own ' +
    'wave" the standing re-orientation after every compaction, and :95/:386 make it the documented ' +
    '`unknown-run` recovery — so a gated one wedges the coordinator out of its own run at exactly ' +
    'the two moments it cannot diagnose itself. The handler requires a live session OR a valid box ' +
    'token (coord/routes.ts), so nothing is published to the tailnet that was published before'],
  ['GET /api/feed',
    'EXEMPT-BUT-AUTHENTICATED (D-2507), the same dual-credential arrangement as `GET /api/runs`: ' +
    '`ccrc-api feed list` is a cookieless fleet-host caller and the PWA reads with a session. The ' +
    'handler requires one of those credentials before revealing even `501 not-configured`, so this ' +
    'entry restores the machine read without making the durable feed anonymous'],
  ['GET /api/pools/epoch',
    'EXEMPT-BUT-AUTHENTICATED (D-3084, account-pool-membership wave 1 task 7), ' +
    'the same dual-credential arrangement as `GET /api/feed`: `ccd-pool-sync.timer` reads it cookieless from the fleet host ' +
    'every minute, and the PWA reads the same document with a session for the `epoch N / observed ' +
    "M` chip. The handler requires one of those credentials before revealing even `501 " +
    'not-configured`, so this entry restores the machine pull without making the account-pool ' +
    'projection anonymous'],
  ['GET /api/updates/intent/:nodeId',
    'EXEMPT-BUT-AUTHENTICATED (update-management W2, design 2026-09-20 §9/§12), the same ' +
    'dual-credential arrangement as `GET /api/pools/epoch`: from update-management W4 a fleet node\'s ' +
    '`ccd-update-sync.timer` pulls its own update projection cookieless every minute, and the PWA ' +
    'reads the same document with a session. The handler requires one of those credentials before ' +
    'revealing even `501 not-configured` or whether the node exists, so this entry makes the machine ' +
    'pull possible without making the projection anonymous. It is the ONLY update route here: every ' +
    'update WRITE takes a session and never the box token (decision 15), so none of them is exempt'],
  ['GET /api/runs/:id/items',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern), the same shape as `GET /api/runs` above and for " +
    'the same caller: the coordinator reads its own wave ledger COOKIELESS from the fleet host. ' +
    'It has to — settling the ledger (`POST` on this same path) keys on item IDS, and this route ' +
    'is the only thing that publishes them; `GET /api/runs` carries the tally and no ids. Gated, ' +
    'a coordinator can declare a ledger it can never settle, which is exactly the state one live ' +
    'programme reached. The handler requires a live session OR a valid box token ' +
    '(coord/routes.ts), so nothing is published to the tailnet that was not before'],
  ['GET /api/runs/:id',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, D-6799), the same shape as `GET /api/runs` and " +
    'its siblings below and for the same callers: the PWA reads a run and what its sessions have ' +
    'spent with a session, the coordinator skill reads the same cookieless from the fleet host. ' +
    'The handler requires a live session OR a valid box token (coord/routes.ts), so nothing is ' +
    'published to the tailnet that was not before, and nothing here is written - the route only ' +
    'measures'],
  ['GET /api/runs/:id/record',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, D-8071), the same shape as `GET /api/runs/:id` above and for the same " +
    'callers: the PWA reads a run\'s lasting record with a session, the coordinator skill reads the same cookieless from ' +
    'the fleet host. The handler requires a live session OR a valid box token (coord/routes.ts), so nothing is published to ' +
    'the tailnet that was not before, and nothing here is written - the route only reads stored rows'],
  ['GET /api/runs/:id/signals',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, routing slice 0 Task 5), the same shape as " +
    '`GET /api/runs` above and for the same caller: the coordinator skill reads a run\'s ' +
    'speed/quality signals (wall time, holds, swaps, refused wave-dones) COOKIELESS from the ' +
    'fleet host, the same way it reads the run row itself. The handler requires a live session ' +
    'OR a valid box token (coord/routes.ts), so nothing is published to the tailnet that was ' +
    'not before, and nothing here is written — the route is READ-ONLY over rows other routes ' +
    'already produce'],
  ['GET /api/lifecycle',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, ruled for this route by build 9 D16), the same " +
    'shape as `GET /api/runs` directly above and for a sharper reason: a WORKER asks this route ' +
    'what happened to its own workspace, cookieless, from the fleet host — and the workspace it ' +
    'is asking about may already be gone, since `_reg_purge` deletes every per-session registry ' +
    'field on ws-rm/ws-reap/ws-gc/forget. Gated, the one surface that outlives a destruction is ' +
    'unreachable from the box that performed it. The handler requires a live session OR a valid ' +
    'box token (coord/routes.ts), so nothing is published to the tailnet that was not before'],
  ['GET /api/peers',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, ruled by build 9 D9): a fleet-host session asks " +
    '"who else is on my project" cookieless — same-project discovery is the feature, and the ' +
    'fleet host has no cookie jar — while the PWA asks with a cookie. The handler requires a ' +
    'live session OR a valid box token (coord/routes.ts), so nothing is published to the ' +
    'tailnet that was not before'],
  ['GET /api/claims',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern): the coordinator asks it cookieless before " +
    "splitting work (clause 10), and the PWA's HotFilesStrip reads it with a cookie. The " +
    'handler requires a live session OR a valid box token (coord/routes.ts)'],
  ['GET /api/asks',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, Task 11 — the ask pre-emption lane's READ side): " +
    "a fleet PARENT reads its own children's open asks cookieless, to see whether two are asking " +
    "contradictory things before either grace window lapses; the PWA reads the same record with a " +
    'cookie for the operator\'s chip (Task 19). Unlike the other four, a bare box token is NOT ' +
    'enough here on its own: that token is one shared secret, identical for every session on the ' +
    "box, so the handler additionally requires a box-token caller to ATTRIBUTE itself as the " +
    "parent it names (`?fromUuid=` against `?parent=`, the same registry check `POST /api/claims` " +
    "and both ask-mutation routes already run) — a cookie caller (the operator) reads across " +
    'parents with no such check. THIS IS FRESHNESS, NOT FORGERY-PROOFNESS (the same honesty ' +
    "`requireAttribution`'s own docstring states, coord/routes.ts:573-579): every session on the " +
    "box can read every `.uuid` file, so it closes an ACCIDENTAL cross-parent read, not a " +
    'deliberate one — and on a DARK box (`CCRC_AUTH` off) this check does not run at all, exactly ' +
    'like its four siblings. The handler requires a live session OR a valid box token ' +
    '(coord/routes.ts)'],
  ['POST /api/runs/:id/dispatch',
    'the coordinator dispatches a wave — box-token gated'],
  ['POST /api/runs/:id/close',
    'the coordinator closes a wave — box-token gated'],
  ['POST /api/runs/:id/advance',
    'the coordinator advances a run — box-token gated'],
  ['POST /api/runs/:id/items',
    'the coordinator settles the wave ledger — box-token gated'],
  ['POST /api/runs/:id/route',
    'the coordinator escalates or demotes a run session by the routing ladders — box-token gated ' +
    '(routing spec 2026-09-14 §5.3, slice 5, Task 2)'],
  ['POST /api/runs/:id/review-rounds',
    'the coordinator extends a work run\'s reached review-round cap by three rounds, with a reason — box-token gated, ' +
    'attribution checked against the registry, ownership decided from the run\'s claimant (D-8125)'],
  ['POST /api/claims',
    'a session claims the paths it is about to edit — box-token gated, attribution checked ' +
    'against the registry exactly as the mail ingress checks its sender'],
  ['POST /api/claims/:id/release',
    'the claimant releases on the final merge — box-token gated, same attribution as the claim; ' +
    'the ownership check is the route\'s own, against the live claim table'],
  ['POST /api/ledger/deviations',
    'the coordinator allocates a D-number block at run-open — box-token gated; a session that ' +
    'cannot reach the allocator must not invent a number, so the allocator must be reachable ' +
    'from the fleet host (build 9 D13, the bb47c9e failure)'],
  ['GET /api/ledger',
    "the allocation record and a project's floor, read cookieless from the fleet host — " +
    'box-token gated (requireMailToken), the GET /api/mail convention: no attribution to check'],
  ['GET /api/landing',
    'EXEMPT-BUT-AUTHENTICATED (landing order wave 5j-a, D-9048), the same dual-credential arrangement as `GET /api/feed`: ' +
    "a project's landing line (its entries, its flags and the decider's order) is read COOKIELESS from the fleet host by " +
    '`ccrc-api landing show` before the coordinator enqueues, and the console reads it with a session. The handler ' +
    'requires one of those credentials before revealing even `501 not-configured`, so this entry gives the console its ' +
    'read without making the line anonymous; there is no attribution to check'],
  ['POST /api/landing/entries',
    'a session records a landing entry it is about to enqueue (landing order wave 5f) — box-token gated (the mandatory ' +
    'requireMailToken, no cookie fallback), attribution checked against the registry as the claim lanes check it; the ' +
    'caller is a fleet-host session through `ccrc-api` with no cookie jar, the argument `POST /api/claims` makes for ' +
    'itself. The attributed id is the setter on the record: attribution, not coordinator authorisation'],
  ['POST /api/landing/order',
    "a session sets a landing entry's afterIds and fixesMain (landing order wave 5f) — box-token gated (the mandatory " +
    'requireMailToken, no cookie fallback), attribution checked against the registry; the same cookieless caller as the ' +
    'entries door. The attributed id is the setter, and an order by someone other than the current run\'s claimant is ' +
    'recorded as a feed notice: attribution, not coordinator authorisation'],
  ['POST /api/coordinators/:session/intent',
    'a session declares, or withdraws, that it is about to delegate (delegation broker wave 3, Task 15) — ' +
    'box-token gated, attribution checked against the registry exactly as the claim lanes check it, plus its ' +
    "own `byId === :session` check: a session declares its own intent and no other session's. The caller is a " +
    'fleet-host session through `ccrc-api` and has no cookie jar, so the route is dead the moment the flag arms ' +
    'unless exempted, the argument `POST /api/claims` makes for itself. It is identity, not a restriction, and it ' +
    "is not a release valve: it writes one row's declaration into the delegation checkpoint and nothing else"],
  ['POST /api/leases/:lease/retain',
    "a lease's parent, or that parent's coordinator, keeps a delegated worktree another 7 days (delegation broker wave 5 " +
    'PR8) — box-token gated (the mandatory requireMailToken, no cookie fallback), attribution checked against the registry ' +
    'exactly as the claim lanes check it. The caller is a fleet-host session through `ccrc-api` and has no cookie jar, so ' +
    'the route is dead the moment the flag arms unless exempted, the argument the intent route makes for itself. It is not ' +
    "a release valve. The operator's two lease doors (the keep and the resolve) are NOT exempt: they are the PWA's"],
  // The approvals lane (coordinator-first routing spec 2026-10-17 §6.3, plan Task 16, D-5298). Every caller is a
  // fleet-host process through `ccrc-api` with no cookie jar — a child's PermissionRequest hook (request, ruling, key)
  // or its claimant (rule, release, show) — so each route is dead the moment the flag arms unless exempted, the
  // argument `POST /api/claims` makes for itself. Each is box-token gated (`requireMailToken`), and every one a
  // session acts through checks attribution against the registry; none is a release valve.
  ['POST /api/approvals',
    "a dispatched child's permission hook asks for a ruling — box-token gated, the child attributed by its own " +
    '`.uuid` (`sessionUuid`), and refused before anything is minted unless every gate of spec §6.3 server step 1 holds'],
  ['GET /api/approvals/:id/ruling',
    "the child's hook polls for the signed ruling — box-token gated; the hook's per-request nonce is the " +
    'capability, and another nonce reads as no row'],
  ['GET /api/approvals/key',
    "the server's public signing key, which the fleet box's install spine pins once — box-token gated, " +
    'and only the public half: the private key never leaves the server box'],
  ['GET /api/approvals/:id',
    "the claimant reads one row it holds, redacted — box-token gated, attributed by `?fromId=`/`?fromUuid=`, " +
    'and refused for a row held for anyone else'],
  // The question door family's claimant pair (W3 Q3f, D-7030; OA-C7 (a)). Each kept the posture of the old doors it
  // replaced, which shared its core and were retired in K5 Q3l (D-7324): its caller is a fleet-host session through `ccrc-api` with no cookie jar, so
  // the route is dead the moment the flag arms unless exempted. The family's third door, the operator's
  // `POST /api/questions/:id/answer`, is DELIBERATELY NOT here: it is a cookie-bearing PWA write, session-gated and
  // origin-checked, and consults no box token.
  ['POST /api/questions/:id/rule',
    "a child's claimant rules on its question, an ask or a permission prompt (the core of `/api/asks/:id/answer` and " +
    '`/api/approvals/:id/rule`) — box-token gated, attribution checked against the registry, and only the claimant the ' +
    "row was held for (`ask.parentId === fromId`, 403 for anyone else); an ask's digit is pressed after the CAS, an " +
    "approval's guard runs again before signing"],
  ['POST /api/questions/:id/release',
    "a child's claimant hands its question over to the operator (the core of `/api/asks/:id/release` and " +
    '`/api/approvals/:id/release`) — box-token gated, the same attribution and the same held-for check as the rule ' +
    'door directly above'],

  // The programme ledgers' coordinator routes (plan PL3; `coord/ledgersRoutes.ts`). Every caller is a coordinator
  // session through `ccrc-api`, with no cookie jar, so each route is dead the moment the flag arms unless exempted, the
  // argument `POST /api/claims` makes for itself. Each authenticates in its handler by box token and attribution, both
  // checked before anything is read or written, and then by ownership: the caller must be the claimant of an open run of
  // the programme the route names, or of the item's own programme (403 `not-your-programme`). They are NOT the
  // dual-credential reads of D-149 listed above: a live session cookie alone is refused 401, so
  // their reasons do not carry that class's marker word, which `auth-gate.test.ts` derives its dual-credential sweep from. None is a
  // release valve.
  ['POST /api/programmes/:slug/items',
    'box-token machine lane, box token and attribution checked. A coordinator raises an item on the Waiting-on-you list for ' +
    'its own programme (`requireMailToken`, `requireAttribution`, then `claimsProgramme`)'],
  ['GET /api/programmes/:slug/items',
    'box-token machine lane, box token and attribution checked. A coordinator reads its own programme\'s items, waiting and ' +
    'recently cleared, cookieless from the fleet host (`requireMailToken`, `requireAttribution`, then `claimsProgramme`)'],
  ['POST /api/coord/programmes/:slug/calls',
    'box-token machine lane, box token and attribution checked (D-8126). A coordinator records a call it took in the operator\'s ' +
    'name, routine, big or block, on its own programme (`requireMailToken`, `requireAttribution`, then `claimsProgramme` ownership); ' +
    'a worker, or another programme\'s coordinator, is refused 403 and nothing is written'],
  ['POST /api/coord/programmes/:slug/remaining',
    'box-token machine lane, box token and attribution checked (Overlord W2 remaining work A). A coordinator states the waves ' +
    'left of its own programme as a range with a reason, and what it waits on as edges (`requireMailToken`, `requireAttribution`, ' +
    'then `claimsProgramme` ownership); a worker, or another programme\'s coordinator, is refused 403 and nothing is written'],
  ['POST /api/requests/:id/ack',
    'box-token machine lane, box token and attribution checked (Overlord W2 coordinator doors). The owning coordinator reads a ' +
    'relayed request back in its own words: an accept records it as acknowledged, and a counter moves it to counter, or to ' +
    'needs-you on the owner\'s second (`requireMailToken`, `requireAttribution`, then `claimsProgramme` ownership of the ' +
    'request\'s programme); an unknown, unowned or foreign request is refused 403 `request-not-yours` and nothing is written'],
  ['POST /api/requests/:id/decline',
    'box-token machine lane, box token and attribution checked (Overlord W2 coordinator doors). The owning coordinator declines a ' +
    'relayed request, with a reason (`requireMailToken`, `requireAttribution`, then `claimsProgramme` ownership of the request\'s ' +
    'programme); an unknown, unowned or foreign request is refused 403 `request-not-yours` and nothing is written'],
  ['POST /api/requests/:id/blocked',
    'box-token machine lane, box token and attribution checked (Overlord W2 coordinator doors). The owning coordinator records that ' +
    'a relayed request is blocked on a dependency (`requireMailToken`, `requireAttribution`, then `claimsProgramme` ownership of ' +
    'the request\'s programme); an unknown, unowned or foreign request is refused 403 `request-not-yours` and nothing is written'],
  ['POST /api/requests/:id/failed',
    'box-token machine lane, box token and attribution checked (Overlord W2 coordinator doors). The owning coordinator records that ' +
    'a relayed request failed, with a reason (`requireMailToken`, `requireAttribution`, then `claimsProgramme` ownership of the ' +
    'request\'s programme); an unknown, unowned or foreign request is refused 403 `request-not-yours` and nothing is written'],
  ['GET /api/programmes/:slug/doc-comments',
    'box-token machine lane, box token and attribution checked (comments on a document section, spec 2026-11-30 §7, SC3). The ' +
    'programme\'s coordinator lists its open comments, ids, documents, pins, lines, states and times with no words and no label ' +
    '(the box token, attribution, then `claimsProgramme`); a slug the caller does not lead is refused 404 `comment-not-yours`'],
  ['POST /api/doc-comments/:id/read',
    'box-token machine lane, box token and attribution checked (spec 2026-11-30 §7, SC3). The programme\'s coordinator reads one ' +
    'comment in its fenced envelope and Read is stamped once (the box token, attribution, then `claimsProgramme` on the comment\'s ' +
    'programme); a missing comment, another programme\'s, or one of a programme the caller no longer leads is refused 404 ' +
    '`comment-not-yours` and nothing is stamped'],
  ['POST /api/doc-comments/:id/answer',
    'box-token machine lane, box token and attribution checked (spec 2026-11-30 §7, SC3). The programme\'s coordinator stores one ' +
    'answer (the box token, attribution, then `claimsProgramme` on the comment\'s programme); the same answer replays, another is ' +
    'refused 409 `already-answered`, and a comment not the caller\'s is refused 404 `comment-not-yours` with nothing written'],
  ['POST /api/coord/programmes/:slug/flow-outcome',
    'box-token machine lane, box token and attribution checked (Flows wave 3b). A coordinator reports the outcome of an ' +
    'instruction or skill block, or an attested gate with its evidence (wave 4a), of its own programme\'s pinned flow, ' +
    'recorded in shadow with where the flow would go next ' +
    '(`requireMailToken`, `requireAttribution`, then `claimsProgramme` ownership); a worker, or another programme\'s ' +
    'coordinator, is refused 403 and nothing is written'],
  ['POST /api/items/:id/confirm',
    'box-token machine lane, box token and attribution checked. The coordinator closes an item the operator ticked, after ' +
    're-measuring it; the item must belong to a programme the caller claims'],
  ['POST /api/items/:id/return',
    'box-token machine lane, box token and attribution checked. The coordinator sends a ticked item back open with a note; ' +
    'the item must belong to a programme the caller claims'],
  ['POST /api/items/:id/withdraw',
    'box-token machine lane, box token and attribution checked. The coordinator withdraws an item it raised; the item must ' +
    'belong to a programme the caller claims'],
  ['POST /api/items/:id/blocking',
    'box-token machine lane, box token and attribution checked. The coordinator marks an item blocking, or lowers it; the item ' +
    'must belong to a programme the caller claims'],
  ['POST /api/runs/:id/end-request',
    'box-token machine lane, box token and attribution checked. A session asks the operator to end a run it cannot close: the ' +
    "run's coordinator, its worker or the worker of a review run of it (403 `not-yours` for anyone else, by the attributed " +
    'claimant and never by project). It only asks; the act is the operator\'s and no session can reach it'],
  ['GET /api/programmes/:slug/goals',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, D-8126), the same shape as `GET /api/runs` and for the same reason: the PWA's " +
    'console reads a programme\'s goals with a session, and a coordinator reads the pin, its definition of done and the open ' +
    'items COOKIELESS from the fleet host through `ccrc-api goals show`. The route\'s own `onRequest` (coord/ledgersRoutes.ts) ' +
    'requires a live session OR a valid box token before anything is read, so nothing is published to the tailnet that was not ' +
    'before; it carries no ownership check, and an item it lists is cut to id, kind, title and neededBy'],
  ['GET /api/acts',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, Overlord W2 act reads A), the goals read's shape: the PWA's console reads a " +
    "programme's acts with a session, and a coordinator checks a claimed act by its five fields COOKIELESS from the fleet host " +
    "through `ccrc-api acts list`. The route's own check (coord/overlordActRoutes.ts) requires a live session OR a valid box " +
    'token before anything is read, and the credential chooses the arm; it carries no ownership check, and the five fields carry no words'],
  ['GET /api/programmes/:slug/plan',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, D-8181), the goals read's shape: the PWA's console reads a programme's plan with a " +
    'session, and a coordinator reads it COOKIELESS from the fleet host through `ccrc-api plan show`. The route\'s own `onRequest` ' +
    '(coord/planRoutes.ts) requires a live session OR a valid box token before anything is read; nothing is written'],
  ['POST /api/programmes/:slug/plan',
    'box-token machine lane, box token and attribution checked. The programme\'s coordinator declares or revises its plan (`plan put`); ' +
    'a new slug takes its home project, and the write runs under the coordination mutex'],
  ['POST /api/programmes/:slug/plan/met',
    'box-token machine lane, box token and attribution checked. The coordinator marks a checkpoint met with its evidence (`plan met`)'],
  ['POST /api/programmes/:slug/plan/tickets',
    'box-token machine lane, box token and attribution checked. The coordinator adds a ticket to an epic (`plan ticket-add`); a worker ' +
    'may file a follow-up into its own run\'s epic only'],
  ['POST /api/programmes/:slug/plan/tickets/move',
    'box-token machine lane, box token and attribution checked. The coordinator moves or drops an open ticket (`plan ticket-move`)'],
  ['POST /api/programmes/:slug/plan/epics/drop',
    'box-token machine lane, box token and attribution checked. The coordinator drops an epic with a reason (`plan epic-drop`)'],
  ['POST /api/programmes/:slug/plan/phases/refs',
    'box-token machine lane, box token and attribution checked. The coordinator adds or removes one reference of a phase, or ' +
    'carries a ticket to a later phase (`plan phase-ref`, programme work map WM0)'],
  ['POST /api/programmes/:slug/plan/tickets/done',
    'box-token machine lane, box token and attribution checked. The coordinator records a ticket finished another way, with ' +
    'a run or a landed pull request as its evidence (`plan ticket-done`, programme work map WM1)'],
  ['POST /api/programmes/:slug/plan/close',
    'box-token machine lane, box token and attribution checked. The coordinator proposes the programme\'s end, done or abandoned with a ' +
    'reason and its evidence (`plan close`), once no run of the programme is open; the operator or the Overlord confirms it (programme lifecycle W2)'],
  ['POST /api/programmes/:slug/end-proposal',
    'box-token machine lane, box token and attribution checked (programme lifecycle W2, D-8987). The programme\'s bound coordinator ' +
    'proposes its end with evidence against the definition of done (`requireMailToken`, `requireAttribution`, then `claimsProgramme`, the ' +
    'binding); it raises one Waiting-on-you item and ends nothing: the confirm is the operator\'s, behind a step-up'],
  ['GET /api/programmes/:slug/history',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, programme lifecycle W2), the goals read's shape: the PWA's console reads a programme's " +
    'story with a session, and a coordinator reads it COOKIELESS from the fleet host. The route\'s own `onRequest` ' +
    '(coord/ledgersRoutes.ts) requires a live session OR a valid box token before anything is read; the token arm is then ' +
    'attributed (`byId`/`byUuid`) and reads only the programme its caller coordinates (spec §14); nothing is written'],
  ['GET /api/sessions/:id/programme',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern, programme lifecycle W2), the goals read's shape: a coordinator reads its own one " +
    'programme COOKIELESS from the fleet host at its start, and the console with a session. The route\'s own `onRequest` ' +
    '(coord/ledgersRoutes.ts) requires a live session OR a valid box token before anything is read; the token arm is then ' +
    'attributed (`byId`/`byUuid`) and reads only its caller\'s own programme (spec §14); nothing is written'],
  ['POST /api/programmes/:slug/plan/take',
    'box-token machine lane, box token and attribution checked. The programme\'s coordinator takes an inbound issue handed to it, or an ' +
    'Upkeep ticket, into an epic of its plan, closes it with a reason, or returns it to the team\'s Linear owner (`plan take`); the ' +
    'write runs under the coordination mutex and calls no Linear (D-8183)'],
  ['POST /api/teams/:team/plan/triage',
    'box-token machine lane, box token and attribution checked. The team\'s Linear owner decides an issue filed in Linear outside ' +
    'ccrc: hand it to a programme, place it in the team\'s Upkeep epic, close it with a reason, or raise it to the operator ' +
    '(`plan triage`); the write runs under the coordination mutex and calls no Linear (D-8183)'],
  ['POST /api/teams/:team/plan/map',
    'box-token machine lane, box token and attribution checked. The team\'s Linear owner sends its migration map (`plan map-propose`); ' +
    'only that owner causes the read of the team\'s open issues, made before the coordination mutex, and the map is checked and ' +
    'stored inside it, where the owner is judged again (D-8186)'],
  ['POST /api/programmes/:slug/spec',
    'box-token machine lane, box token and attribution checked. The coordinator pins the operator-approved spec and the copy of ' +
    'its In short to its own programme (`isSpecPath` bounds the path)'],
  ['POST /api/programmes/:slug/modifications',
    'box-token machine lane, box token and attribution checked. The coordinator records a change since approval on its own ' +
    'programme; a linked item must belong to the same programme'],
  ['POST /api/programmes/:slug/modifications/merged',
    'box-token machine lane, box token and attribution checked. The coordinator marks its programme\'s modifications of one PR ' +
    'merged, once that PR reads MERGED'],

  // The Linear proxy (#1444, spec §6.2; `link` since D-8141): thirteen box-token lanes, one per `ccrc-api linear` verb. Each caller is a
  // fleet-host session through `ccrc-api` with no cookie jar, so each route is dead the moment the flag arms unless
  // exempted, the argument `POST /api/claims` makes for itself. Each route's own `onRequest` refuses every token verdict
  // but `ok`, whatever `CCRC_AUTH` says, and takes no session cookie in its place (R2); attribution is checked against
  // the registry before anything else runs (`linear/proxyRoutes.ts`).
  ['GET /api/linear/proxy/workspaces',
    'a session lists the Linear workspaces ccrc holds a key for — box-token gated in its own onRequest whatever the flag, ' +
    'no cookie accepted, attribution checked against the registry; read from the slot records, no Linear call'],
  ['GET /api/linear/proxy/teams',
    "a session lists a workspace's teams — box-token gated in its own onRequest whatever the flag, no cookie accepted, " +
    'attribution checked against the registry; read from the slot record, no Linear call'],
  ['GET /api/linear/proxy/issues/:id',
    'a session reads one Linear issue through the key ccrc holds — box-token gated in its own onRequest whatever the flag, ' +
    'no cookie accepted, attribution checked against the registry, one fixed document from the operation table'],
  ['POST /api/linear/proxy/search',
    'a session searches Linear issues (a POST only so free text rides the body, a read by its row) — box-token gated in ' +
    'its own onRequest whatever the flag, no cookie accepted, attribution checked against the registry'],
  ['GET /api/linear/proxy/issues/:id/comments',
    "a session reads an issue's comments — box-token gated in its own onRequest whatever the flag, no cookie accepted, " +
    'attribution checked against the registry, one fixed document from the operation table'],
  ['GET /api/linear/proxy/statuses',
    "a session lists a workspace's workflow states — box-token gated in its own onRequest whatever the flag, no cookie " +
    'accepted, attribution checked against the registry, one fixed document from the operation table'],
  ['GET /api/linear/proxy/projects',
    "a session lists a workspace's projects — box-token gated in its own onRequest whatever the flag, no cookie accepted, " +
    'attribution checked against the registry, one fixed document from the operation table'],
  ['GET /api/linear/proxy/labels',
    "a session lists a workspace's labels — box-token gated in its own onRequest whatever the flag, no cookie accepted, " +
    'attribution checked against the registry, one fixed document from the operation table'],
  ['GET /api/linear/proxy/users',
    "a session lists a workspace's users, never their email addresses — box-token gated in its own onRequest whatever " +
    'the flag, no cookie accepted, attribution checked against the registry, one fixed document from the operation table'],
  ['POST /api/linear/proxy/issues',
    'a session files a Linear issue — box-token gated in its own onRequest whatever the flag, no cookie accepted, ' +
    'attribution checked against the registry, asked of the policy point and journaled before the one mutation is sent'],
  ['POST /api/linear/proxy/issues/:id',
    'a session updates a Linear issue — box-token gated in its own onRequest whatever the flag, no cookie accepted, ' +
    "attribution checked against the registry, resolved to the issue's current team, asked of the policy point and " +
    'journaled before the one mutation is sent'],
  ['POST /api/linear/proxy/issues/:id/comments',
    'a session comments on a Linear issue — box-token gated in its own onRequest whatever the flag, no cookie accepted, ' +
    "attribution checked against the registry, resolved to the issue's current team, asked of the policy point and " +
    'journaled before the one mutation is sent'],
  ['POST /api/linear/proxy/issues/:id/links',
    'a session attaches a GitHub pull-request or issue URL to a Linear issue — box-token gated in its own onRequest whatever ' +
    'the flag, no cookie accepted, attribution checked against the registry, the URL held to github.com, resolved to the ' +
    "issue's current team, asked of the policy point and journaled before the one mutation is sent"],

  // The credential gateway (Kit W4, spec 2026-11-27 §5): two box-token lanes, the MCP gateway's `ccrc-mcp` calling through
  // `ccrc-api` on the fleet box with no cookie jar, the argument the Linear proxy makes above. Each route's own `onRequest`
  // refuses every token verdict but `ok` before its body is read, whatever `CCRC_AUTH` says, and takes no session cookie in
  // its place; then the launch credential, the pinned kit and the Shadow lanes row decide (`kit/gatewayRoutes.ts`).
  ['POST /api/gateway/tools',
    "a launch lists the gateway's tools its kit names — box-token gated in its own onRequest whatever the flag, no cookie " +
    "accepted, attribution and the launch credential checked against what ccd recorded for that launch; no service call"],
  ['POST /api/gateway/call',
    'a launch calls one gateway tool — box-token gated in its own onRequest whatever the flag, no cookie accepted, ' +
    'attribution, the launch credential, the pinned kit and the budget checked; in live it answers through the Linear ' +
    "proxy's own entry, so that proxy's policy point and journal still apply; a hand launch may only read"],

  // The linking standard (D-8147): a session reads its own project's Linear team key, visibility override and measured
  // visibility, and so which linking rule applies to its pull requests.
  ['GET /api/linking',
    'a session reads its own project\'s linking row (Linear team key, override, measured repository visibility and the ' +
    'mode they give) — box-token gated in its own onRequest whatever the flag, no cookie accepted, attribution checked ' +
    "against the registry, the project the caller's own registry record names and never one the caller chooses"],
  // D-8808: a session suggests a Linear team for a project that has no key (a candidate shown in the console; never a link).
  ['POST /api/linking/suggest',
    'a session suggests a Linear team, with a reason, for a project with no key — box-token gated in its own onRequest whatever ' +
    'the flag, no cookie accepted, attribution checked against the registry, then the caller\'s standing as a coordinator (a ' +
    'session that claims an open run; any other is refused not-a-coordinator, and runs that cannot be read refuse, never pass), ' +
    'the reason held to the public-text rules before it is stored; it records a candidate only and never links'],
  // D-8809: the Overlord confirms one team candidate for a project with no key, as a call made in the operator's name.
  ['POST /api/linking/confirm',
    'the Overlord confirms one current team candidate for a project with no key — box-token gated in its own onRequest whatever ' +
    'the flag, no cookie accepted, then the Overlord gate (the designated session alone, its act key and generation, at the full ' +
    'rung); the link is recorded as a big call in the operator\'s name, which the operator sees and overturns in the console'],
  // Linear-hierarchy wave 8 (#3123): a coordinator takes the one live capture of the attached-issues read the operator allowed.
  ['POST /api/linking/attached-capture',
    'a coordinator takes the one capture of which Linear issues are attached to a project\'s recent merged pull requests — ' +
    'box-token gated in its own onRequest whatever the flag, no cookie accepted, attribution checked against the registry, then ' +
    'ownership (the coordinator bound to the named programme, homed in the named project; any other is refused ' +
    'not-your-programme); the URLs are the server\'s own, the answer is scrubbed before it is stored or answered, and a second ' +
    'call is refused capture-taken; it reads Linear only and changes no team link'],
  // The Overlord's inbox doors (Overlord W1, inbox piece), from `coord/overlordInboxRoutes.ts`: box-token machine lanes behind the gate.
  ['GET /api/overlord/inbox',
    "the Overlord's work, in its order, ids and server words only: the box token and attribution, then the gate order with the fence"],
  ['GET /api/overlord/messages/:id',
    'one of the operator\'s messages, served only to the designated session that holds the live key: the box token and attribution, ' +
    'then the gate order with the fence, then one read-ledger line'],
  ['POST /api/overlord/messages/:id/acknowledge',
    'the Overlord settles an operator message: the box token and attribution, then the gate order with the fence and the witness'],
  // The Overlord's history door (Overlord W1, PR B1), from `coord/overlordHistoryRoutes.ts`: a box-token machine lane behind the gate.
  ['POST /api/overlord/history',
    "the Overlord's read of every project's history, a POST only so free text rides the body, a read by its row: the box token and " +
    'attribution, then the gate order with no fence (its row is not a write since board B2, slug history-and-board-reads-attributed-not-proven: a read is attributed, not ' +
    'proven), then the read ceiling and one read-ledger line'],
  // The Overlord's cursor read of the sequence (Overlord W1, sequence C), from `coord/overlordSequenceRoutes.ts`: a box-token machine
  // lane behind the gate, not fenced by its row (`write: false`), so the read ceiling counts every attributed served line.
  ['GET /api/overlord/sequence',
    "the Overlord's cursor read of the sequence, server words and ids only: the box token and attribution, then the gate order " +
    'with no fence (its row is not a write), then the cursor, the read ceiling and one read-ledger line'],
  // The Overlord's board (Overlord W1, PR B2), from `coord/overlordBoardRoutes.ts`: a box-token machine lane behind the gate, not
  // fenced by its row (slug history-and-board-reads-attributed-not-proven), so the read ceiling counts every attributed served line.
  ['GET /api/overlord/board',
    "the Overlord's one composed read of the fleet, ids, counts and marked one-liners: the box token and attribution, then the gate " +
    'order with no fence (its row is not a write, slug history-and-board-reads-attributed-not-proven), then the read ceiling and one read-ledger line'],
  // The Overlord's five reader doors (W2r PR 1, C94), from `coord/overlordReaderRoutes.ts`: box-token machine lanes behind the gate,
  // each a view over a reader the console already reads, not fenced by its row, so each read ceiling counts every attributed served line.
  ['POST /api/overlord/docs',
    "the Overlord's documents read, the Docs reader's index, a tree or one committed file: the box token and attribution, then the " +
    'gate order with no fence (its row is not a write), then the read ceiling and one read-ledger line'],
  ['GET /api/overlord/items/:id',
    "the Overlord's read of one item, whatever its state: the box token and attribution, then the gate order with no fence (its " +
    'row is not a write), then the read ceiling and one read-ledger line'],
  ['GET /api/overlord/programmes/:slug/story',
    "the Overlord's read of a programme's story: the box token and attribution, then the gate order with no fence (its row is not " +
    'a write), then the read ceiling and one read-ledger line'],
  ['GET /api/overlord/landing',
    "the Overlord's read of a project's landing line: the box token and attribution, then the gate order with no fence (its row " +
    'is not a write), then the read ceiling and one read-ledger line'],
  ['GET /api/overlord/feed',
    "the Overlord's read of the feed of run events: the box token and attribution, then the gate order with no fence (its row is " +
    'not a write), then the read ceiling and one read-ledger line'],
  // The name pool's two doors (delegated rulings PR 13), from `coord/overlordNamePoolRoutes.ts`: box-token machine lanes behind the
  // gate, both fenced by their rows, so a forger of the attribution reads no word, stores no name and spends no ceiling.
  ['GET /api/overlord/name-pool/:askId',
    "the Overlord's read of one open name pool ask, its character, theme line and every name the pool has held: the box token and " +
    'attribution, then the gate order with the fence, then the read ceiling and one read-ledger line'],
  ['POST /api/overlord/name-pool',
    'the batch of names that answers one open ask, answered with counts only: the box token and attribution, then the gate order ' +
    'with the fence and the witness, then the checks on arrival and the hourly ceiling of the character'],
  // The research ask door (Overlord W2r PR 3, C93, C95), from `coord/overlordResearchRoutes.ts`: a box-token machine lane behind
  // the gate, fenced by its row, so a forger of the attribution records no question and counts no refusal; in shadow, nothing leaves.
  ['POST /api/overlord/research',
    "the Overlord's research question, recorded in shadow and answered research-shadow with its id: the box token and " +
    'attribution, then the gate order with the fence and the witness, then the checks, the egress throttle and one read-ledger line'],

  // The continuity routes (Overlord §3.3.11, W1a): the hook reports every SessionStart of a session that is not a child.
  ['POST /api/sessions/:id/start',
    "the hook's report: box token and attribution — a session's hook reports its own SessionStart (source, " +
    "conversation uuid, model, the row's incarnation), box-token gated in its own onRequest whatever the flag, no cookie " +
    "accepted, the path's session the sender, attribution checked against the registry, recorded once per report id"],
  // The loads report (Overlord §3.6 H4, W1 sandbox): the hook reports what a surfaced session's start loaded.
  ['POST /api/sessions/:id/start/loads',
    "the hook's loads report: box token and attribution — a session's hook reports what its own startup or resume start " +
    "loaded (names, types and digests, never contents), box-token gated in its own onRequest whatever the flag, no cookie " +
    "accepted, the path's session the sender, attribution checked against the registry, joined to that session's own start"],
  // The act-key claim (Overlord §3.3.11 H12, W1 door process A1): the door process presents its launch nonce once.
  ['POST /api/sessions/:id/act-key',
    "the door process's one claim: box token, attribution and a launch nonce bound to the start the generations lane minted " +
    "from; it issues the act key once — box-token gated in its own onRequest whatever the flag, no cookie accepted, the path's session the " +
    'sender, attribution checked against the registry, the key stored only as its sha256'],
  // The report door (Overlord §3.6 H1, W1 door process B1): the session hook's reports, one kind a body.
  ['POST /api/sessions/:id/report',
    "the hook's reports: box token and attribution — it records what the session did and moves an operator message to picked up; " +
    "box-token gated in its own onRequest whatever the flag, no cookie accepted, the path's session the sender, attribution " +
    'checked against the registry, a message moved only when it is that session\'s own'],
  // The hand run's kit read (Kit W3 PR B; the coordinator's ruling on Kit W3's open choice 9): `ccrc run`'s one read.
  ['GET /api/kit/route',
    "the hand run's kit: box token — its one caller is `ccrc run`, the operator's own shell on the fleet box through " +
    'ccrc-api, which holds the token and no cookie; box-token gated in its own onRequest whatever the flag, no cookie ' +
    "accepted; it writes nothing and answers the plain role's composed route value, names and versions only"],
  // The card door (Overlord §3.3.3, W1a): a session reads its own card, page by page.
  ['GET /api/sessions/:id/card',
    "a session reads its own card: box token and attribution — box-token gated in its own onRequest whatever the flag, no " +
    "cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the registry, the card " +
    'rendered from the rows for that session only'],
  // The note door (Overlord §3.3.2 C37, W1a, the notes piece): a session writes and reads its own notes and handover note.
  ['POST /api/sessions/:id/notes',
    "a session appends its own note: box token and attribution — box-token gated in its own onRequest whatever the flag, " +
    "no cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the registry, the " +
    "note keyed to a live row of that session's"],
  ['GET /api/sessions/:id/notes',
    "a session reads its own live notes: box token and attribution — box-token gated in its own onRequest whatever the " +
    "flag, no cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the registry"],
  // The work state's doors (collaboration section 3): a session keeps its own typed work state.
  ['POST /api/sessions/:id/work-state',
    "a session appends to its own work state: box token and attribution — box-token gated in its own onRequest whatever the " +
    "flag, no cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the registry, the " +
    "entry keyed to the session, its registry incarnation and its run"],
  ['GET /api/sessions/:id/work-state',
    "EXEMPT-BUT-AUTHENTICATED (the goals read's pattern): the console reads any session's work state with a signed-in " +
    "session, and the session hook reads its own with the box token (form=hook) — the route's own onRequest requires a live " +
    "session OR the box token before anything is read (while sign-in is dark, a request naming byId needs the token and a " +
    "request naming none is the console's, open as every console read is); the token arm reads the path's session only " +
    "(byId, then attribution of byUuid), and the answer is masked by the one answer hook"],
  ['POST /api/sessions/:id/handover',
    "a session writes its own handover note: box token and attribution — box-token gated in its own onRequest whatever " +
    "the flag, no cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the " +
    'registry, accepted only while its generation is checkpointed'],
  // The timer doors (Overlord §3.3.12, W1a): a session's own timers only; the operator's two are session-gated, not here.
  ['POST /api/timers',
    'a session sets a timer for itself: box token and attribution, the caller\'s own identity — box-token gated in its own ' +
    'onRequest whatever the flag, no cookie accepted, attribution of fromUuid checked against the registry, no target taken'],
  ['GET /api/timers',
    'a session reads its own pending timers: box token and attribution of byUuid against the registry, gated in its own ' +
    'onRequest whatever the flag, no cookie accepted'],
  ['POST /api/timers/:id/cancel',
    'a session cancels one of its own timers: box token and attribution of fromUuid against the registry, gated in its own ' +
    'onRequest whatever the flag, no cookie accepted, another identity\'s timer refused'],
  // The probe door (Overlord §3.3.5 C41, W1a, the probes piece): a session reads and answers its own probe round.
  ['GET /api/sessions/:id/probe',
    "a session reads its own open probe round: box token and attribution — box-token gated in its own onRequest whatever " +
    "the flag, no cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the " +
    'registry, the questions masked and never what they expect'],
  ['POST /api/sessions/:id/probe',
    "a session answers its own probe round: box token and attribution — box-token gated in its own onRequest whatever the " +
    "flag, no cookie accepted, the path's session the caller (byId), attribution of byUuid checked against the registry, " +
    'a round of another session\'s invisible'],
  // The replay quiz's record door (Overlord W1a, plan `2026-11-17-overlord-quiz-record.md` §5): the operator records a run.
  ['POST /api/continuity/quiz-runs',
    "the operator's quiz record from the box: box-token gated, refused inside a session and a pane at the client and by the " +
    'session hook\'s quiz arm; a run it records is pending, and counts once the operator confirms it on the card or, for a run ' +
    'recorded unattended, once the confirm door below matches the single-use key this door answered and the sha'],
  // Run 3212 (the operator's ruling of 2026-11-22: the weekly replay quiz runs, records and confirms itself).
  ['POST /api/continuity/quiz-runs/:id/confirm',
    "the weekly timer's confirmation from the box: box-token gated, refused inside a session and a pane at the client and by " +
    'the session hook\'s quiz arm; the server applies the operator\'s matching rule (confirm when the record\'s single-use key ' +
    'and the sha match, refuse and leave the run pending otherwise), so only the caller that recorded the run can confirm it; a ' +
    'session that runs that flow itself outside a pane still could: an accident guard, the record door\'s residual'],
  ['POST /api/continuity/quiz-baseline/live',
    "the overlord programme's coordinator takes a W1a lane live once the quiz's baseline is confirmed: box-token gated, no " +
    'cookie jar, attribution of fromUuid checked against the registry, then ownership (an open run of the programme), then ' +
    'the baseline; W1a rows only, Live only'],
  ['POST /api/continuity/quiz-status',
    "the weekly timer's report of each tick from the box: box-token gated, no cookie jar, its trace required, refused by the " +
    'session hook\'s quiz arm; it stores one row the Shadow lanes card shows and mails the coordinator once per week and stop ' +
    'word, and makes no run count'],

  ['POST /api/token/claim',
    'a door that authenticates by a single-use code it issued itself: the fleet box trades a code ' +
    'sent over the agent link for the next box-token value, with no cookie jar and deliberately ' +
    'without the box token (token/door.ts: sha256 only, single use, TTL, node-bound, compare before budget)'],

  ['GET /api/testbox',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern; test box plan TB9, D-7554): the PWA's Test box card reads the " +
    'block with a session, and `ccrc-api testbox status` reads the same block COOKIELESS from the fleet host. The ' +
    'handler requires a live session OR a valid box token (coord/routes.ts) before it answers anything, and nothing ' +
    "here is written. The switch route beside it is NOT exempt: arming remote runs is the operator's act alone"],
  ['GET /api/testbox/frames',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern; Desktop polish wave 187, the box frames plan's section 5.4): the box frames " +
    "recipe's one read. `ccrc-api testbox frames` reads a build's reduced frames COOKIELESS from the fleet host, and a " +
    'session reads them too. The handler (testboxFramesRoutes.ts) requires a live session OR a valid box token before it ' +
    "reads anything, as the status read does, and its query is closed. It writes nothing, and every text it serves was " +
    "reduced on the test box and is checked again before it leaves (the reducer's own check and the live masker)"],
  ['POST /api/testbox/tools-sync',
    "EXEMPT-BUT-AUTHENTICATED (D-149's pattern; test box plan TB9, D-7554): the card's Bring tools up to date with a " +
    'session, and the update lane on the fleet host COOKIELESS through `ccrc-api testbox tools-sync` once a roll ' +
    'ends (spec §2.10). It takes no body and sends the box only the fleet host\'s own release and measured versions, ' +
    'so the box token buys nothing a session could not; the handler requires one of the two before it acts. On a box ' +
    'whose last sync died for want of a HOME it first runs the fixed admin act `tools-home` (one runtime drop-in, no ' +
    'caller input; box-token-runs-fixed-repair, the coordinator\'s ruling on review 3223 F2), so a box-token caller can ' +
    'cause that one repair, and its ledger row names the caller'],

  ['POST /api/auth/login',
    'the door — a gate that gated its own login route would be a box nobody can enter'],
  ['POST /api/auth/passkey/assert/start',
    'the passkey door: this route IS how you log in, so gating it would make every enrolled key ' +
    'unusable — the same argument as POST /api/auth/login, and it publishes only the credential ids ' +
    'the ceremony cannot run without. On its own looser rate-limit budget (PASSKEY_MAX_FAILURES)'],
  ['POST /api/auth/passkey/assert/finish',
    'the passkey door, second half — it verifies a signature and mints the session, exactly as the ' +
    'login route verifies a passphrase and mints one. Its OWN checks (origin, rpIdHash, challenge, ' +
    'signCount, signature) are the credential test; the session gate has nothing to check yet'],
  ['GET /api/auth/status',
    'the sign on the door: the login screen must know, before anyone types, whether the gate is armed, ' +
    'whether a passkey exists to offer, and whether the rate-limit window is closed. An unauthenticated ' +
    'caller gets a MINIMIZED body (ANON_VISIBLE, server.ts) — the leak is enumerated, not incidental'],

  ['GET /api/reader-lab/probe/:nonce/:name',
    "the reader lab's probe, reason 8: a sandboxed frame's request carries no cookie by design, and counting what it " +
    'carries is the point. Every request that reaches its handler gets the same 204 with no body, which never reads a ' +
    'body and sets nothing; it only counts, in memory, for a run someone opened, whose nonce the request names ' +
    '(readerLab/routes.ts)'],
  ['POST /api/reader-lab/probe/:nonce/:name',
    "the reader lab's probe, reason 8, its POST half: the beacon, XHR and fetch POST channels a frame sends. The same " +
    '204 and the same count; the handler never reads the body, and a body Fastify refuses still answers 204'],

  ['POST /api/review/open',
    'draft review by capability, reason 9: the token in the body is the credential; the door reads no session'],
  ['GET /review',
    'draft review by capability, reason 9: the one fixed review page, which holds no snapshot, reads no session and ' +
    'posts the token only on a tap'],

  ['GET /*',
    'the static/SPA shell: the login screen must be able to load. @fastify/static serves only ' +
    'dist-pwa/, i.e. the public client bundle; the API behind it is not exempt',
  ],
]);

/**
 * The exempt-table key for one request, or `null` when the router matched no
 * route at all.
 *
 * `routePath` is `request.routeOptions.url` — `undefined` exactly when
 * `request.is404` is true, which on a box with no `dist-pwa/` (API-only mode, no
 * static plugin, no `/*` route) is every unmatched url. `null` is NOT a key, so
 * such a request is gated: a 401 rather than a 404 tells an unauthenticated
 * caller less, not more.
 */
export function exemptKey(method: string, routePath: string | undefined): string | null {
  if (routePath === undefined) return null;
  return `${method === 'HEAD' ? 'GET' : method} ${routePath}`;
}

/** Exactly what the decision reads off a request — a structural subset of
 *  `FastifyRequest`, so `authVerdict` can be exercised against a plain object and
 *  so nothing about `reply`, the socket or the body is in reach of it. */
export interface GateRequest {
  method: string;
  routeOptions: { url: string | undefined };
  headers: { cookie?: string | undefined };
}

/**
 * The MEASURED state of `cfg.authSecretPath`, as of one request — the disk read
 * already done, so {@link authVerdict} can stay pure.
 *
 * FOUR STATES, NOT A NULLABLE SECRET (`CLAUDE.md`'s "no overloaded null at a
 * seam"). `'absent'` and `'unusable'` deny identically TODAY, but they are
 * different facts about the box — one is "no passphrase was ever set", the other
 * is "there is a passphrase here and this process cannot read it" — and
 * `secret.ts` went to some length to keep them apart; collapsing them at this
 * seam would throw that away in the one file that most needs it. `'unread'` is
 * the state a caller is in before anything was measured, and it exists so that
 * "nobody looked" can DENY rather than borrow the meaning of some other value.
 */
export type SecretState =
  | { kind: 'unread' }
  | { kind: 'absent' }
  | { kind: 'unusable'; detail: string }
  | { kind: 'ok'; secret: AuthSecret };

/** The `'unread'` singleton — the value the hook passes when the flag is OFF and
 *  no disk was touched. Named so a reader can see at the call site that nothing
 *  was measured, rather than inferring it from an empty object. */
export const SECRET_UNREAD: SecretState = { kind: 'unread' };

/**
 * Read `path` and say what is there. THE L3 HALF — the one function in this file
 * that touches a disk, split out so {@link authVerdict} does not.
 *
 * NEVER THROWS, where `readAuthSecret` does: at BOOT a garbled secret must kill
 * the process (`secret.ts`'s stated contract, and `buildServer` calls
 * `readAuthSecret` directly for exactly that), but at REQUEST time — the file was
 * chmod'ed or truncated while the server ran — an uncaught throw inside the
 * `onRequest` hook is a 500, and a 500 is not a refusal: it is an error page on a
 * path that must answer 401. So the throw becomes `'unusable'`, which denies.
 *
 * ONE READ PER GATED REQUEST, and that is deliberate rather than unnoticed. The
 * generation this returns is what makes `ccrc passwd` invalidate every live
 * session "at once, with no restart and no file rewrite" (`sessions.ts`) — cache
 * it at boot and a rotated passphrase leaves every stolen cookie working until
 * someone restarts the service. The file is ~150 bytes and warm in the page
 * cache; the routes behind this gate already do far more I/O than one `readFileSync`.
 */
export function measureSecret(path: string): SecretState {
  try {
    const secret = readAuthSecret(path);
    return secret === null ? { kind: 'absent' } : { kind: 'ok', secret };
  } catch (err) {
    if (err instanceof AuthSecretUnusable) return { kind: 'unusable', detail: err.message };
    // Not ours: `readAuthSecret` throws exactly one type. Anything else is a
    // programming error and must not be swallowed into a verdict.
    throw err;
  }
}

/**
 * WHY the gate allowed a request. Three genuinely different facts, and a caller
 * that treats them as one is the "no overloaded null at a seam" rule
 * (`CLAUDE.md`) broken in the file that can least afford it:
 *
 *  - `'flag-off'` — the gate is dark. NOTHING was checked: no secret was read,
 *    no cookie was parsed. Everyone is through, which is the pre-slice
 *    behaviour and the shipped default.
 *  - `'exempt'`   — this route is named in {@link EXEMPT}. Also nothing was
 *    checked, and for the same reason it must not be mistaken for the next one:
 *    on an exempt route the caller is ANONYMOUS unless something else proves
 *    otherwise, INCLUDING on a box whose secret is `'absent'`.
 *  - `'session'`  — and only this one — means a credential was presented and
 *    verified.
 *
 * `GET /api/auth/status` is why this is load-bearing rather than tidy: it is an
 * exempt route that publishes `authed`, and reading that field off `allow` would
 * tell every anonymous browser it was signed in. `server.ts` computes it from
 * `reason === 'session'`, and `auth-routes.test.ts` reds if that ever regresses.
 */
export type GateAllowReason = 'flag-off' | 'exempt' | 'session';

/**
 * What the gate decided, and why — a discriminated union, so `allow: true`
 * cannot be read without also being handed the reason it is true.
 *
 * `verdict` rides onto the 401 body so the PWA can pick a sentence — "you were
 * signed out" (`'expired'`) reads differently from a cold login screen
 * (`'no-session'`) and from "run `ccrc passwd`" (`'unconfigured'`); that
 * distinction is the entire reason `AuthVerdict` is a union and not a boolean
 * (`shared/api.ts`).
 *
 * `device` is ATTRIBUTION, never authentication and never an input to `allow`.
 * It is the matched session row's own label — the browser that logged in — and
 * it is `null` on every arm that did not verify a credential, including the two
 * allows that are true for reasons other than a session. NON-OPTIONAL on both
 * arms deliberately: `device?` would let a construction site forget the field,
 * and a reader cannot tell a forgotten field from a measured absence. Its one
 * consumer is `ccdargv.ts`'s `deviceActor`, which turns it into the `--actor` a
 * workspace verb records — which is exactly why it must never widen into a
 * decision: an attacker-controlled user-agent that could change what a route
 * ALLOWS would be a hole, while one that changes what a route RECORDS is the
 * feature (spec D2: `dec` is self-asserted, and `corroboration()` is what
 * catches a lie).
 */
export type GateDecision =
  | { allow: true; verdict: 'ok'; reason: GateAllowReason; device: string | null }
  | { allow: false; verdict: AuthVerdict; reason: 'refused'; device: string | null };

/**
 * THE DENYING DECISION, named — the `SECRET_UNREAD` idiom for the other axis.
 *
 * It exists for one caller: `registerCoordRoutes`' `sessionAuth` parameter
 * defaults to `() => NO_SESSION`, so a composition root that forgets to wire the
 * session layer falls back on the box token rather than on nothing (D-149).
 * Naming it keeps the literal `'no-session'` out of `server/src/coord/`, where
 * `mail-routes.test.ts` scans every quoted kebab token and requires it to be a
 * declared reject code — a guard worth not weakening with an exception.
 */
export const NO_SESSION: GateDecision = { allow: false, verdict: 'no-session', reason: 'refused', device: null };

/** Everything {@link authVerdict} is allowed to consult. All three are VALUES,
 *  already measured by the caller — there is no port here to reach through. */
export interface GateDeps {
  /** `cfg.authEnabled`. False ⇒ the gate is a passthrough (the shipped default). */
  enabled: boolean;
  /** The measured secret ({@link measureSecret}), or {@link SECRET_UNREAD}. */
  secret: SecretState;
  /** The session store. `verifyMeasured` — the method this file actually calls —
   *  is SYNCHRONOUS and does no I/O (`sessions.ts`), which is what lets the
   *  hottest path in the server stay pure. */
  store: SessionStore;
}

/**
 * THE DECISION. Pure: no `fs`, no `reply`, no clock (`now` is a parameter), no
 * timers.
 *
 * The order of the arms IS the design, and each one is a deny except the two that
 * are not:
 *
 *  1. flag off  → ALLOW. The shipped default and the pre-slice behaviour, decided
 *     before anything else is read so a box with the gate dark pays nothing and
 *     behaves exactly as it did.
 *  2. exempt    → ALLOW, by NAME, from {@link EXEMPT} — see that table's reasons.
 *  3. no usable secret (`'unread'`/`'absent'`/`'unusable'`) → DENY
 *     `'unconfigured'`. **THE D-39 INVERSION.** An absent passphrase file with
 *     the flag armed is a MISCONFIGURED box, not an open one; folding it into
 *     `'ok'` is precisely the defect that ran `/api/mail` unauthenticated, and it
 *     is spelled here as its own denying arm so that deleting it is a visible
 *     act. `'unread'` denies for the belt-and-braces version of the same rule: a
 *     caller that armed the flag and measured nothing gets refused, never admitted.
 *  4. no cookie → DENY `'no-session'`. The ordinary first visit.
 *  5. otherwise the store's own verdict, and ONLY `'ok'` allows — written as a
 *     positive test rather than as `!== 'no-session'` or a truthiness check, so a
 *     seventh `AuthVerdict` added tomorrow denies by default instead of falling
 *     through into the open branch.
 */
export function authVerdict(req: GateRequest, deps: GateDeps, now: number): GateDecision {
  if (!deps.enabled) return { allow: true, verdict: 'ok', reason: 'flag-off', device: null };

  const key = exemptKey(req.method, req.routeOptions.url);
  // `reason: 'exempt'`, NEVER `'session'`: this arm returns before the secret or
  // the cookie has been read, so it says nothing at all about who is calling —
  // and `device: null` for the same reason.
  if (key !== null && EXEMPT.has(key)) return { allow: true, verdict: 'ok', reason: 'exempt', device: null };

  return sessionVerdict(req, deps, now);
}

/**
 * THE CREDENTIAL QUESTION, on its own: does this request carry a live session?
 *
 * Arms 3–5 of {@link authVerdict}, split out because ONE caller needs to ask it
 * without the two shortcuts above — `GET /api/auth/status`, which is EXEMPT and
 * still has to report `authed` honestly. Calling `authVerdict` there would get
 * `allow: true, reason: 'exempt'` for an anonymous browser and, if that were
 * read as authentication, would tell it that it was signed in — most loudly on a
 * box whose secret is `'absent'`, the exact state the D-39 arm exists to refuse.
 *
 * Never returns `reason: 'exempt'` or `'flag-off'`: those are not answers to
 * this question, which is why they live one level up.
 */
export function sessionVerdict(req: GateRequest, deps: GateDeps, now: number): GateDecision {
  if (deps.secret.kind !== 'ok') {
    // D-39, inverted. Do not turn this into an allow. See the module docstring.
    return { allow: false, verdict: 'unconfigured', reason: 'refused', device: null };
  }

  const token = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
  // THE NO-COOKIE ARM. Everything below it knows a cookie WAS presented, and
  // that difference is the whole of D-127 — see the note on the return.
  if (token === undefined || token === '') return { allow: false, verdict: 'no-session', reason: 'refused', device: null };

  const measured = deps.store.verifyMeasured(token, deps.secret.secret.generation, now);
  const verdict = measured.verdict;
  if (verdict === 'ok') return { allow: true, verdict, reason: 'session', device: measured.label };
  /**
   * D-127. A cookie was PRESENTED and matched nothing, so this is `'expired'` —
   * NOT the `'no-session'` the store answered.
   *
   * `SessionStore.verify` returns `'no-session'` for an unmatched hash and it is
   * right to: it only ever sees a presented token, so it cannot know whether the
   * caller had a cookie at all. THIS function knows — it read the header six
   * lines up — and collapsing its two facts into the store's one is the
   * "no overloaded null at a seam" rule (`CLAUDE.md`) broken in the file that can
   * least afford it. The two conditions a caller handles differently: no cookie
   * means the operator never had a session ("Sign in to reach this box"); a
   * cookie that matches nothing means the row lapsed and the five-minute sweep
   * reclaimed it ("You were signed out"). `pwa/src/components/LoginScreen.tsx`
   * renders a different sentence for each, and a test there pins that they
   * differ — under the conflation the server simply never sent the second one.
   *
   * NOT COSMETIC: THE CONFLATION MADE THE EXPIRE-COOKIE GUARD INERT in the case
   * it was written for. `installGate` sheds a dead cookie only on `'expired'`,
   * because a browser holding one has no other way to drop it (logout is gated,
   * the cookie is HttpOnly). A row past its idle TTL answers `'expired'` only in
   * the window between lapsing and the sweep DELETING it — and the browser is
   * idle by definition in that window, so in practice it returns after the sweep,
   * hit this arm, and kept presenting a dead cookie for the rest of its 30-day
   * `Max-Age`. Only the `ccrc passwd` generation bump fired the guard reliably
   * (`sweep()` ignores generation, so those rows survive to be matched).
   *
   * THIS REVEALS NOTHING AND REMOVES AN ORACLE. The answer is now a pure function
   * of the caller's own request — did you send a cookie or not — and says nothing
   * about the box or about whether that token was ever real. Before, an attacker
   * could tell "this token never existed" (`'no-session'`) from "this token
   * existed and is dead" (`'expired'`); uniform `'expired'` deletes that
   * distinguisher. A malformed cookie lands here too and is called "signed out",
   * which is mildly imprecise and far cheaper than the alternative.
   *
   * The ternary, not a bare `'expired'`: `'expired'` from the store (a stale
   * generation, or a TTL lapse caught before the sweep) is already the right
   * answer and is passed through unchanged, and any FUTURE verdict `verify`
   * learns to return must not be overwritten by this one.
   */
  return {
    allow: false,
    verdict: verdict === 'no-session' ? 'expired' : verdict,
    reason: 'refused',
    // A cookie that matched nothing measured no row, so there is no device —
    // and saying so is not the same as saying `''`.
    device: null,
  };
}

/**
 * WHAT THE `Origin` HEADER SAYS. Three states, never a boolean — the two "allow"
 * arms mean genuinely different things and a caller that collapsed them would be
 * unable to log the interesting one.
 *
 * ── THE ATTACK THIS CLOSES (deferred to Task 8 by the Task 5 review) ──
 *
 * CROSS-SITE WEBSOCKET HIJACKING. A page the operator visits can open
 * `new WebSocket('wss://<this-box>.<tailnet>.ts.net/ws/fleet')`, and the browser
 * attaches the session cookie to the handshake. There is no preflight on a
 * WebSocket upgrade and no same-origin policy on the socket that results, so a
 * successful hijack streams the whole fleet — every session, every statusline,
 * every transcript frame — to a page the operator did not write.
 *
 * …AND ITS TWIN, CROSS-SITE REQUEST FORGERY (D-128). The socket was only half
 * the surface, and the half that was left open was the WRITE half. The same
 * same-site page can auto-submit
 * `<form method=POST action="https://<this-box>…/api/fleet/reboot">`, and the
 * cookie rides that too. Three measured facts make it work, none of them
 * obvious:
 *
 *   1. `POST /api/fleet/reboot` (`server.ts`) reads NO body and NO params — it
 *      gates on `fleetMode === 'remote'` plus Hetzner credentials, which is the
 *      live box's standing config. The attacker cannot read the response and
 *      does not need to: the fleet host reboots. The same shape reaches
 *      `/interrupt`, `/ensure`, `/stop`, `/archive`, `/restore`, `/forget` and
 *      `/projects/:project/workspaces`.
 *   2. **THE 415 ESCAPE DOES NOT EXIST.** The comfortable answer — "a form can
 *      only send `application/x-www-form-urlencoded`, `multipart/form-data` or
 *      `text/plain`, and Fastify 415s all three" — is FALSE, measured on this
 *      build: Fastify seeds its content-type parsers with `application/json`
 *      **and `text/plain`**, so `enctype="text/plain"` (CORS-safelisted, no
 *      preflight) parses instead of 415ing. The two others do 415. Routes that
 *      read a body were therefore safe only INCIDENTALLY — a defence nobody
 *      chose and nothing tested.
 *   3. There is no CSRF plugin and no other `preHandler` anywhere in the tree.
 *
 * WHY `SameSite=Lax` STOPS NEITHER, and it is one fact with two consequences.
 * Lax withholds a cookie on CROSS-SITE requests, and "site" means registrable
 * domain. **`ts.net` is on the Public Suffix List**, so the registrable domain
 * of every node on one tailnet is `<tailnet>.ts.net` — which makes
 * `<other-box>.<tailnet>.ts.net` and `<this-box>.<tailnet>.ts.net` SAME-SITE.
 * Lax sends the cookie between them happily. Any page served by any other node
 * on the tailnet — a colleague's dev server, a container someone ran, a
 * compromised device — reaches this box with the operator's credential
 * attached. (`tailscale serve` gives every node an https origin, and the fleet
 * host runs ~11 sessions with their dev servers.) The same public suffix that
 * makes `rpId` dangerous to derive makes `SameSite` insufficient to rely on.
 *
 * An earlier version of this file drew the line at the socket and justified it
 * with "ordinary requests are guarded by `SameSite=Lax` plus every write being a
 * POST" — a sentence contradicted by the paragraph above it, in the same file.
 * That was D-128.
 *
 * ── THE POLICY, AND WHY `'absent'` ALLOWS ──
 *
 * A BROWSER ALWAYS SENDS `Origin` — required of it on a WebSocket handshake
 * (RFC 6455 §4.1) and sent by every current browser on every POST regardless of
 * content type — and it is one of the few headers a page cannot forge. So a
 * MISMATCH is positive evidence of a browser on the wrong page, and it is
 * refused. A sandboxed frame sends the literal string `"null"`, which is a
 * mismatch, not an absence.
 *
 * ABSENCE MEANS NO BROWSER, and refusing it would buy nothing while breaking
 * real callers. A non-browser client (`curl`, a monitoring script, `injectWS` in
 * this repo's own suite) sends no `Origin` and can set any value it likes if
 * required to — so a presence requirement stops nobody who is not already
 * stopped. More to the point, such a client has NO AMBIENT COOKIE JAR: it can
 * only present a session token someone gave it, and a caller who already holds
 * the cookie does not need a cross-site page to use it. The forgery shape needs
 * a browser; the check is aimed at browsers.
 *
 * This is the one place in this file where an ambiguous input does not deny, so
 * it is spelled as its own named state with this paragraph attached, rather than
 * disappearing into an `!== expected` that happens to be true for `undefined`.
 */
export type OriginVerdict = 'ok' | 'absent' | 'mismatch';

/**
 * Compare a request's `Origin` against the box's configured one (`cfg.origin`) —
 * pure, no request object, no clock.
 *
 * WHOLE-STRING EQUALITY: scheme, host AND port. Not `endsWith`, not a hostname
 * comparison, not a prefix — `https://box.example` and
 * `https://box.example.evil.test` share a prefix, and `https://box:8443` and
 * `http://box:8443` differ only in the part that carries the transport
 * guarantee. `cfg.origin` is validated at boot to be a bare serialized origin
 * (`webauthn.ts`'s `originProblem`), which is what makes equality the right
 * comparison rather than a fragile one.
 *
 * DUPLICATE `Origin` HEADERS COMMA-JOIN; THEY DO NOT ARRIVE AS AN ARRAY. An
 * earlier version of this docstring claimed node delivered them as an array and
 * leaned on a `typeof` guard to refuse them — measured on node 24.14.1, both
 * through `app.inject` and through a raw socket, two `Origin:` lines arrive as
 * the single string `"https://a.example, https://b.example"`. That is not equal
 * to any configured origin, so it is refused by the ordinary comparison and the
 * `typeof` guard was dead code testing an input that cannot be constructed. The
 * guard is KEPT — `headers.origin` is typed `string | undefined` but this
 * function takes `unknown`, and a caller handing it something else must not fall
 * through into `===` against a non-string — but it is no longer claimed to be
 * the thing that stops duplicates.
 */
export function originVerdict(origin: unknown, expected: string): OriginVerdict {
  if (origin === undefined || origin === '') return 'absent';
  if (typeof origin !== 'string') return 'mismatch';
  return origin === expected ? 'ok' : 'mismatch';
}

/**
 * Does this request need an origin check? True for every WebSocket upgrade and
 * every STATE-CHANGING request that is not exempt.
 *
 * THE METHOD TEST IS AN ALLOW-LIST OF SAFE VERBS, not a deny-list of unsafe
 * ones: `GET`/`HEAD`/`OPTIONS` are the methods a browser will issue
 * cross-origin without a preflight AND which this server treats as read-only, so
 * they are named and everything else — `POST` today, a `DELETE` or a `PATCH`
 * added next month — is checked by default. Written the other way round, a new
 * verb would ship unguarded.
 *
 * READS ARE NOT CHECKED, and that is deliberate rather than an oversight. A
 * cross-site `GET` cannot be READ by the attacking page (no CORS headers are
 * sent, so the response is opaque), and the socket — which is how the fleet's
 * live state actually leaves this box — is checked unconditionally by the first
 * clause. Checking reads would additionally refuse `<img>`/`<link>` style
 * same-site loads of the SPA shell for no gain.
 *
 * EXEMPT ROUTES ARE SKIPPED, and it costs nothing: the one hundred and twenty-eight box-token machine
 * lanes plus `/api/notify`, `/api/pools/epoch` and `/api/updates/intent/:nodeId` — one hundred and thirty-one in all — are `curl` inside a Claude Code session (no `Origin`
 * at all, hence `'absent'`, hence permitted even if they were checked), and
 * their real guard is a header a cross-site page cannot add without triggering a
 * preflight it will fail. (ORDER-PINNED, like reason 2 above and for the same
 * scanner — D-1233: lanes first, total second. The marker sits AFTER the
 * sentence it annotates; its first placement was spliced into the middle of one,
 * and nothing caught it because the scanner reads numerals.)
 *
 * The reader lab's probe (reason 8 above) is the one exempt write a browser calls
 * cross-origin: its sandboxed frames send `Origin: null`. It skips this check on
 * purpose, because it changes only a nonce-named counter, and counting what such a
 * request carries is its whole point.
 *
 * `POST /api/auth/login` and the two passkey assert routes are the doors: a forged login is not a state change an attacker
 * benefits from, and the assert pair verifies an origin of its own, from inside
 * `clientDataJSON`, against the value RECORDED ON THE CREDENTIAL — a stronger
 * check than this one.
 */
export function needsOriginCheck(method: string, routePath: string | undefined, isWs: boolean): boolean {
  if (isWs) return true;
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return false;
  const key = exemptKey(method, routePath);
  return key === null || !EXEMPT.has(key);
}

/** What {@link installGate} needs from the composition root. Deliberately NOT the
 *  server's whole `Deps`: the gate reads a flag, a path and a store, and a
 *  narrower parameter is a narrower blast radius. */
export interface InstallGateDeps {
  enabled: boolean;
  secretPath: string;
  store: SessionStore;
  /** `cfg.cookieSecure` — needed only so an `'expired'` refusal can hand back a
   *  matching expiry line (see {@link installGate}). */
  cookieSecure: boolean;
  /** `cfg.origin` — the ONE origin a websocket upgrade OR a non-exempt write may
   *  come from. See {@link OriginVerdict} for the two attacks this closes and
   *  {@link needsOriginCheck} for the scope. */
  origin: string;
}

/**
 * THE ONE HOOK. Added unconditionally — the flag is checked INSIDE
 * {@link authVerdict}, not around this call — so there is exactly one place in
 * the tree where "is this request allowed" is decided, and `auth-gate.test.ts`'s
 * sweep is measuring the same hook in both flag positions.
 *
 * WHY `onRequest` AND NOT `preHandler`: `onRequest` is the first lifecycle stage
 * after routing, which is early enough that a refusal costs no body parsing, no
 * multipart consumption and no `preValidation`, and late enough that
 * `request.routeOptions.url` is already filled in with the route the router
 * chose. Both halves matter — the exempt check needs the matched route, and a
 * gate that ran after the body was read would have let an unauthenticated caller
 * push 25 MiB through `@fastify/multipart` before being told no.
 *
 * WEBSOCKETS NEED NO SPECIAL CASE, which is the happy accident this whole shape
 * rests on: `@fastify/websocket` dispatches the HTTP upgrade through normal
 * Fastify routing (its `onUpgrade` calls `fastify.routing`), so all three
 * `/ws/*` routes reach this hook as ordinary GETs with `request.ws === true`,
 * and replying 401 here short-circuits before any socket is handed to `ws`.
 * The only difference is the BODY: an upgrade's client is parsing an HTTP
 * response it expected to be `101`, so it gets a bare 401 with no JSON — the
 * status line is the whole message. `injectWS` surfaces it as
 * `Unexpected server response: 401`, which is what `auth-gate.test.ts` asserts.
 */
export function installGate(app: FastifyInstance, deps: InstallGateDeps): void {
  app.addHook('onRequest', async (req: FastifyRequest, reply: FastifyReply) => {
    /**
     * THE ORIGIN CHECK — EVERY UPGRADE AND EVERY NON-EXEMPT WRITE, BEFORE THE
     * CREDENTIAL CHECK.
     *
     * BEFORE, not after, and the order is the whole defence: a cross-site
     * request arrives WITH a perfectly valid cookie (that is what makes it an
     * attack), so a session check running first would ALLOW it and there would
     * be nothing left to refuse. The question "is this page allowed to talk to
     * us" has to be asked before "does this request carry a credential".
     *
     * SCOPE is {@link needsOriginCheck} — see it for why reads and exempt routes
     * are skipped. It was UPGRADES ONLY until D-128, on a justification
     * (`SameSite=Lax` covers the rest) that the module docstring above refutes
     * three paragraphs earlier: on a public-suffix domain every tailnet node is
     * same-site, so Lax sends the cookie to a form POST exactly as it sends it to
     * a handshake.
     *
     * ONLY WHEN THE GATE IS ARMED. With `CCRC_AUTH` off there is no credential to
     * forge with — every route and every socket is already open to anyone who
     * can reach the port, so a cross-site request obtains precisely what a
     * one-line script would. Gating it on the flag keeps the promise the whole
     * slice is built on ("arming the flag is the only thing that changes
     * behaviour").
     *
     * ── THE COST, STATED (D-129) ──
     *
     * THIS REFUSES A PWA LOADED FROM ANY HOST ALIAS THAT IS NOT `CCRC_ORIGIN`.
     * An operator who has armed the flag with `CCRC_ORIGIN=https://mybox.…`
     * and then opens `http://203.0.113.7:7788` (the box's bare address, which
     * serves the same bundle) gets a console whose reads work and whose every write and
     * every socket is refused. That is a real cost and it is the intended one —
     * the box has ONE origin and says so — but it is the shape an operator will
     * meet before they meet an attacker, so the refusal names `CCRC_ORIGIN`
     * explicitly and the journal line says which value was expected. The socket
     * check already carried this cost on a narrower surface since Task 8.
     */
    if (deps.enabled && needsOriginCheck(req.method, req.routeOptions.url, req.ws === true)) {
      const origin = originVerdict(req.headers.origin, deps.origin);
      if (origin === 'mismatch') {
        // The received origin is attacker-chosen text: bounded and quoted before
        // it reaches the journal, so it can neither flood the log nor forge a
        // line. Never logs the cookie or any part of it.
        const what = req.ws === true ? 'websocket upgrade' : `${req.method} request`;
        console.warn(`ccrc-server: refused a ${what} from a foreign origin ` +
          `${JSON.stringify(String(req.headers.origin).slice(0, 120))} — this box accepts only ` +
          `${JSON.stringify(deps.origin)} (CCRC_ORIGIN). If that is wrong, fix the config; if it ` +
          'is right, a page somewhere tried to drive this box with your session.');
        /**
         * 403, NOT 401, AND IT CARRIES NO `verdict`.
         *
         * The credential was fine — this is not "who are you", it is "you may not
         * do that from there", which is what 403 means and 401 does not. The
         * absence of a `verdict` field is the load-bearing half: `lib/api.ts`'s
         * funnel raises the login screen from a 401 body that names an
         * `AuthVerdict` (`raiseAuthLostFrom`), so answering 401-with-a-verdict
         * here would throw a full-screen login in front of an operator whose
         * session is perfectly live — and no passphrase they typed could clear
         * it, because the problem is the URL in the address bar.
         *
         * The upgrade path gets the same code with NO body, for the reason every
         * refused upgrade does: its client is parsing a response it expected to
         * be `101`, so the status line is the whole message.
         */
        if (req.ws === true) return reply.code(403).send();
        return reply.code(403).send({ ok: false, error: 'foreign-origin' });
      }
    }
    // The ternary is a COST gate, not a decision gate, and it is fail-safe by
    // construction: measuring when the flag is off would only waste a read, and
    // NOT measuring when it is on yields `'unread'`, which `authVerdict` denies.
    // Neither mistake can open the gate. (The flag is still decided in exactly
    // one place — `authVerdict`'s first line.)
    const secret = deps.enabled ? measureSecret(deps.secretPath) : SECRET_UNREAD;
    const decision = authVerdict(req, { enabled: deps.enabled, secret, store: deps.store }, Date.now());
    if (decision.allow) return;
    // A DEAD token is swept out of the jar on the way past. `'expired'` is the
    // one verdict where the browser is holding something the server has already
    // written off — a session past its TTL, or one stamped with a generation
    // `ccrc passwd` has since bumped — and it would otherwise sit there for the
    // rest of its 30-day `Max-Age` being presented on every request: `POST
    // /api/auth/logout` is gated, so there is no in-app way to shed it, and the
    // login screen cannot clear an `HttpOnly` cookie from script. Attached on
    // the socket path too: it costs one header, and a rejected upgrade is
    // exactly where a phone that has been asleep for a week finds out.
    if (decision.verdict === 'expired') {
      reply.header('set-cookie', expireCookie(SESSION_COOKIE, { secure: deps.cookieSecure }));
    }
    // A bare 401 on an upgrade; JSON on an ordinary request. The upgrade's client
    // is parsing an HTTP response it expected to be 101 — the status line is the
    // whole message, and a JSON body it will never read is noise on a socket that
    // is about to close. Never logs the cookie, the token, or any part of either
    // — the rule `server.ts:452-455` states for the box token applies with more
    // force to a bearer session.
    if (req.ws === true) return reply.code(401).send();
    return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: decision.verdict });
  });
}
