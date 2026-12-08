// THE SWEEP. One `onRequest` hook is supposed to stand in front of every route
// and every socket on this server; this file is the measurement that says so.
//
// It does NOT hold a hand-copied list of routes, and that is the whole point:
// `coord-pause-route.test.ts:152-211` and `verb-gate.test.ts` are the templates
// — read the registrations out of the SOURCE, then assert the property over
// what was read. A route added next month is covered because it exists, not
// because someone remembered to add it here; a list typed out by hand goes stale
// on the first PR and reports green for a surface it no longer describes.
//
// The scanner is therefore the single most load-bearing thing in the file, and a
// scanner that matched NOTHING would make every `it.each` below vacuously green
// — a suite that asserts a property over the empty set. `the scanner is looking
// at something` (first describe) fails first and specifically for exactly that.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyWebsocket from '@fastify/websocket';
import { buildServer, type Deps } from '../src/server.js';
import {
  EXEMPT, NO_SESSION, SECRET_UNREAD, authVerdict, exemptKey, installGate, measureSecret, sessionVerdict,
  type GateRequest,
} from '../src/auth/gate.js';
import { SESSION_COOKIE, serializeCookie } from '../src/auth/cookie.js';
import { SessionStore } from '../src/auth/sessions.js';
import { hashLine, type ScryptParams } from '../src/auth/secret.js';
import type { PtyLike } from '../src/pty.js';
import type { FleetWatcher } from '../src/watch.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { testDeps } from './helpers.js';
import { mkTmp } from './tmpHelpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(here, '..', 'src');

/**
 * scrypt at the shipped `DEFAULT_PARAMS` (N=65536) is ~100 ms of deliberate CPU
 * per verify — that cost is the actual brute-force brake and it belongs in
 * production. Here it would be ~100 ms × every login this file performs, for a
 * property that has nothing to do with the cost factor. The FORMAT is
 * self-describing (`secret.ts`), so a cheap line verifies through the identical
 * code path a real one does.
 */
const FAST_PARAMS: ScryptParams = { n: 1024, r: 8, p: 1, keylen: 32 };
const PASSPHRASE = 'correct horse battery staple';
/** The box token the fleet host presents (`x-ccrc-mail-token`). */
const BOX_TOKEN = 'box-token-for-the-gate-suite';
const tokenHeader = { 'x-ccrc-mail-token': BOX_TOKEN };

/**
 * EXEMPT FROM THE GATE, BUT AUTHENTICATED BY THE HANDLER — D-149's category,
 * declared here rather than derived, exactly as `FLAG_AWARE` is and for the same
 * reason: membership is the only way out of the strongest assertions in this
 * file, so it has to be a line a reviewer looks at.
 *
 * These routes are in `EXEMPT`, so the hook lets them through — and then they
 * refuse an anonymous caller themselves, with a body deliberately shaped like
 * the gate's (it carries an `AuthVerdict`, so the PWA's one login screen keeps
 * working). That shape is why `gateRefused` CANNOT tell the two apart for them,
 * and why the sweep below probes them with the box token instead: if the GATE
 * were refusing, presenting a token would change nothing.
 */
const EXEMPT_BUT_AUTHENTICATED = new Set(
  ['GET /api/feed', 'GET /api/lifecycle', 'GET /api/runs', 'GET /api/runs/:id', 'GET /api/runs/:id/items',
   'GET /api/runs/:id/record', 'GET /api/runs/:id/signals', 'GET /api/peers', 'GET /api/claims', 'GET /api/asks',
   'GET /api/pools/epoch', 'GET /api/updates/intent/:nodeId',
   // D-7554: the test box's read and its tools sync, `ccrc-api testbox status|tools-sync` cookieless, the PWA with a session.
   'GET /api/testbox', 'POST /api/testbox/tools-sync',
   // Desktop polish wave 187: the box frames read, `ccrc-api testbox frames` cookieless, a session too.
   'GET /api/testbox/frames',
   // D-8126: the goals read, `ccrc-api goals show` cookieless from the fleet host, the console with a session.
   'GET /api/programmes/:slug/goals',
   // D-8181: the plan read, `ccrc-api plan show` cookieless from the fleet host, the console with a session.
   'GET /api/programmes/:slug/plan',
   // Programme limits (spec 2026-12-07): the limits read, `ccrc-api limits show` cookieless, the console with a session.
   'GET /api/programmes/:slug/limits',
   // D-9048 (landing order wave 5j-a): the landing line's read, `ccrc-api landing show` cookieless, the console with a session.
   'GET /api/landing',
   // Programme lifecycle W2: a programme's history and a session's one programme, cookieless from the fleet host or with a session.
   'GET /api/programmes/:slug/history', 'GET /api/sessions/:id/programme',
   // Overlord W2 act reads A: the act read, `ccrc-api acts list` cookieless from the fleet host, the console with a session.
   'GET /api/acts',
   // Collaboration section 3: a session's work state, the console with a session, the hook's `form=hook` read with the box token.
   'GET /api/sessions/:id/work-state']);

/** DERIVED from `EXEMPT`'s own reason strings, and asserted equal to the
 *  hand-written set above (review round 1, I3+I4): a NINTH entry — `GET
 *  /api/pools/epoch` — joined `gate.ts`'s table without this file's own
 *  hand-kept copy being updated to match, which is exactly why the
 *  session-cookie arm of its dual credential went unmeasured by the property
 *  sweep below (it fell into the plain `EXEMPT` branch instead of the
 *  stronger `EXEMPT_BUT_AUTHENTICATED` one). Pinning the two together here
 *  means the NEXT entry cannot repeat that silently — either this set is
 *  updated in the same change, or this test reds and says so by name. */
const EXEMPT_BUT_AUTHENTICATED_DERIVED = new Set(
  [...EXEMPT.entries()]
    .filter(([, reason]) => reason.includes('EXEMPT-BUT-AUTHENTICATED'))
    .map(([k]) => k));

// ── the scanner ──────────────────────────────────────────────────────────

interface ScannedRoute { method: string; routePath: string; file: string }

/** Every `app.get('…')` / `app.post('…')` registration in one file. Matches the
 *  five HTTP verbs Fastify's shorthand exposes, not just the two in use today —
 *  a `app.delete(...)` added tomorrow must be swept, not silently skipped. */
function scanRoutes(file: string): ScannedRoute[] {
  const src = readFileSync(path.join(srcRoot, file), 'utf8');
  const scanned = file === 'review/routes.ts' ? src.replace(/\bscope\./g, 'app.') : src;
  return [...scanned.matchAll(/app\.(get|post|put|patch|delete)\('([^']+)'/g)]
    .map((m) => ({ method: m[1]!.toUpperCase(), routePath: m[2]!, file }));
}

/** FORTY-NINE files register routes since the programme limits' doors (`server/src/coord/programmeLimitsRoutes.ts`, programme
 *  limits Task 2: three session-gated routes NOT EXEMPT and one exempt-but-authenticated read IN EXEMPT, registered from
 *  `registerCoordRoutes`); FORTY-EIGHT since the work state's doors (`server/src/continuity/workStateRoutes.ts`, collaboration
 *  section 3: a box-token lane and an exempt-but-authenticated read, both IN EXEMPT, registered from `server.ts`); FORTY-SEVEN
 *  since the research ask door (`server/src/coord/overlordResearchRoutes.ts`, Overlord W2r PR 3:
 *  one box-token route IN EXEMPT, registered from `server.ts`); FORTY-SIX since page memory's doors (`server/src/coord/pageMemoryRoutes.ts`, Docs interactive pages
 *  M1.4: eight session-gated routes inside the docs plugin's scope, NOT EXEMPT, registered from `server.ts`); FORTY-FIVE since the name pool's doors (`server/src/coord/overlordNamePoolRoutes.ts`, delegated
 *  rulings PR 13: two box-token routes IN EXEMPT, registered from `server.ts`); FORTY-FOUR since the Overlord's reader doors (`server/src/coord/overlordReaderRoutes.ts`, Overlord W2r
 *  PR 1, C94: five box-token routes IN EXEMPT, registered from `server.ts`); FORTY-THREE since the console sign-in doors (`server/src/kit/oauthRoutes.ts`, Kit W5: six session-gated
 *  routes behind the account gate, NOT EXEMPT, registered from `server.ts`); FORTY-TWO since the credential gateway (`server/src/kit/gatewayRoutes.ts`, Kit W4: two box-token
 *  routes IN EXEMPT, registered from `server.ts`); FORTY-ONE since the Flows outcome door (`server/src/flows/outcomeRoute.ts`: one box-token lane);
 *  FORTY since SC1's document-section comments read (`server/src/coord/docCommentsRoutes.ts`); THIRTY-NINE since the
 *  Flows operator doors (`server/src/flows/routes.ts`); THIRTY-EIGHT since Kit (`server/src/kit/routes.ts`: six session-gated
 *  routes, registered from `server.ts`);
 *  THIRTY-SEVEN since the act read and its Seen door (`server/src/coord/overlordActRoutes.ts`, Overlord W2 act reads A:
 *  one box-token route IN EXEMPT and one session-gated route, registered from `server.ts`); THIRTY-SIX since the coordinator's request doors (`server/src/coord/requestRoutes.ts`, Overlord W2 coordinator doors:
 *  its four box-token routes, registered from `registerCoordRoutes`); THIRTY-FIVE since the label card doors (`server/src/coord/labelCardRoutes.ts`, Overlord W2 label queue:
 *  its two session-gated routes, registered from `server.ts`); THIRTY-FOUR since the box frames read (`server/src/testboxFramesRoutes.ts`, Desktop polish wave 187:
 *  its one box-token route, registered from `registerCoordRoutes`); THIRTY-THREE since the Overlord's board (`server/src/coord/overlordBoardRoutes.ts`, Overlord W1 PR B2: its one
 *  box-token route); THIRTY-TWO since the Overlord's cursor read of the sequence (`server/src/coord/overlordSequenceRoutes.ts`,
 *  Overlord W1 sequence C: its one box-token route); THIRTY-ONE since the runway read (`server/src/poolRunwayRoute.ts`, Overlord W1 serviceability B: its one session-gated route);
 *  THIRTY since the Overlord's history door (`server/src/coord/overlordHistoryRoutes.ts`, Overlord W1 PR B1: its one box-token route);
 *  TWENTY-NINE since the draft review's read door (`server/src/review/routes.ts`, X3 R1: its one capability route,
 *  gate reason 9); TWENTY-EIGHT since the Overlord's inbox doors (`server/src/coord/overlordInboxRoutes.ts`, Overlord W1 inbox: its three box-token routes); TWENTY-SEVEN since the one-time pass's door (`server/src/coord/delegationBackfillRoutes.ts`, session helpers S2, D-8874: its two session-gated routes on one path); TWENTY-SIX since the approval census's read (`server/src/coord/approvalCensusRoutes.ts`, approvals PR 1, Task 1.4: its one session-gated route); TWENTY-FIVE since the replay quiz's record path (`server/src/continuity/quizRoutes.ts`, Overlord W1a quiz record); TWENTY-FOUR since the Models sheet's write door (`server/src/laneModelsRoutes.ts`, model-class-advance R4: its one session-gated route); TWENTY-THREE since the decision-model doors (`server/src/coord/decisionModelRoutes.ts`, Overlord W2 decision model B: six routes on five paths, session-gated, registered from `server.ts`); TWENTY-TWO since the Overlord's designation doors (`server/src/coord/overlordRoutes.ts`, Overlord W1 designation A: three session-gated routes; designation C adds its two Settings doors to the same file); TWENTY-ONE since the remaining-work door (`server/src/coord/programmeRemainingRoute.ts`, Overlord W2: its one
 *  box-token route, registered from `registerCoordRoutes` and written in a file of its own); THIRTEEN since the test box connect routes (`server/src/testboxAdmin.ts`, plan TC12, D-8166: its two session-only routes); TWELVE since the coordinator call record's door (`server/src/coord/coordCallsRoute.ts`, D-8126: its one box-token route, registered from
 *  `registerCoordRoutes` and written in a file of its own); ELEVEN since the review-rounds door (`server/src/coord/reviewRoundsRoute.ts`, D-8125); TEN since the reader lab's door (`server/src/readerLab/routes.ts`, the reader lab plan Task 3: its three run routes and the probe pair); NINE since the programme ledgers' PL3 (`server/src/coord/ledgersRoutes.ts`, the coordinator's nine, registered from
 *  `registerCoordRoutes` but written in a file of their own); EIGHT since the Linear proxy (`server/src/linear/proxyRoutes.ts`, #1444 plan task LK9: its
 *  thirteen box-token routes since `link`, D-8141); SEVEN since the accounts lane routes (`server/src/accounts/routes.ts`, accounts plan Task A14:
 *  Check and the kill switch); SIX since named workspaces S4 (`server/src/linear/routes.ts`, its one preview read); FIVE files registered them since the native Docs reader's W3 (design
 *  2026-10-01 §3.13): `server/src/docs/routes.ts` registers its five on the docs
 *  plugin's own instance, whose parameter is named `app` so this literal scan
 *  reads them like any other. FOUR since the box-token lifecycle (spec 4.6):
 *  `server/src/token/routes.ts` joined the three, after update-management W2
 *  (design 2026-09-20 §12, D-3179) had put `server/src/update/routes.ts` beside
 *  the first two.
 *  The COMPLETE describe below is what says so — it reds the moment a route
 *  registers from a file this list does not read. */
const ROUTES: ScannedRoute[] = [
  ...scanRoutes('server.ts'), ...scanRoutes('coord/routes.ts'), ...scanRoutes('update/routes.ts'),
  ...scanRoutes('token/routes.ts'),
  ...scanRoutes('docs/routes.ts'),
  ...scanRoutes('linear/routes.ts'),
  ...scanRoutes('coord/ledgersRoutes.ts'),
  ...scanRoutes('coord/reviewRoundsRoute.ts'),
  ...scanRoutes('coord/coordCallsRoute.ts'),
  ...scanRoutes('coord/programmeRemainingRoute.ts'),
  ...scanRoutes('flows/outcomeRoute.ts'),
  ...scanRoutes('accounts/routes.ts'),
  ...scanRoutes('linear/proxyRoutes.ts'),
  ...scanRoutes('readerLab/routes.ts'),
  ...scanRoutes('face/routes.ts'),
  ...scanRoutes('flows/routes.ts'),
  ...scanRoutes('responses/routes.ts'),
  ...scanRoutes('linking/routes.ts'),
  ...scanRoutes('testboxAdmin.ts'),
  ...scanRoutes('coord/planRoutes.ts'),
  ...scanRoutes('coord/hierarchyRoutes.ts'),
  ...scanRoutes('continuity/routes.ts'),
  ...scanRoutes('coord/overlordRoutes.ts'),
  ...scanRoutes('coord/overlordInboxRoutes.ts'),
  ...scanRoutes('coord/overlordHistoryRoutes.ts'),
  ...scanRoutes('coord/overlordSequenceRoutes.ts'),
  ...scanRoutes('coord/overlordBoardRoutes.ts'),
  ...scanRoutes('continuity/quizRoutes.ts'),
  ...scanRoutes('operatorModel/nameListRoutes.ts'),
  ...scanRoutes('coord/decisionModelRoutes.ts'),
  ...scanRoutes('laneModelsRoutes.ts'),
  ...scanRoutes('coord/delegationBackfillRoutes.ts'),
  ...scanRoutes('coord/approvalCensusRoutes.ts'),
  ...scanRoutes('review/routes.ts'),
  ...scanRoutes('poolRunwayRoute.ts'),
  ...scanRoutes('testboxFramesRoutes.ts'),
  ...scanRoutes('coord/labelCardRoutes.ts'),
  // Comments on a document section's reader doors (spec 2026-11-30, SC1): the destination read, behind the account gate.
  ...scanRoutes('coord/docCommentsRoutes.ts'),
  // Comments on a document section's coordinator doors (spec 2026-11-30, SC3): three box-token lanes IN EXEMPT.
  ...scanRoutes('coord/docCommentsCoordRoutes.ts'),
  ...scanRoutes('coord/requestRoutes.ts'),
  ...scanRoutes('coord/overlordActRoutes.ts'),
  ...scanRoutes('kit/routes.ts'),
  // The first-run read (effortless install wave 10), `GET /api/setup`: session-gated when armed, NOT EXEMPT, no box token,
  // registered from `server.ts` in local mode only.
  ...scanRoutes('setup/routes.ts'),
  // The credential gateway (Kit W4): two box-token lanes IN EXEMPT, registered from `server.ts`.
  ...scanRoutes('kit/gatewayRoutes.ts'),
  // The console sign-in doors (Kit W5): six routes behind the account gate, NOT EXEMPT, registered from `server.ts`.
  ...scanRoutes('kit/oauthRoutes.ts'),
  // The Overlord's reader doors (W2r PR 1, C94): five box-token lanes IN EXEMPT, registered from `server.ts`.
  ...scanRoutes('coord/overlordReaderRoutes.ts'),
  // The name pool's two doors (delegated rulings PR 13): box-token lanes IN EXEMPT, registered from `server.ts`.
  ...scanRoutes('coord/overlordNamePoolRoutes.ts'),
  // Page memory's eight doors (Docs interactive pages M1.4), registered inside the docs plugin's scope: session-gated and
  // NOT EXEMPT, no box token, not FLAG_AWARE: with no marker header they answer 403 `foreign-request` dark and
  // armed-with-a-session alike.
  ...scanRoutes('coord/pageMemoryRoutes.ts'),
  // The research ask door (Overlord W2r PR 3): a box-token lane IN EXEMPT, registered from `server.ts`.
  ...scanRoutes('coord/overlordResearchRoutes.ts'),
  // The work state's two doors (collaboration section 3): a box-token lane and an exempt-but-authenticated read IN EXEMPT.
  ...scanRoutes('continuity/workStateRoutes.ts'),
  // The programme limits' doors (spec 2026-12-07): the operator's two writes and the mode read, session-gated and NOT EXEMPT,
  // no box token; the limits read IN EXEMPT, session or box token. Registered from `registerCoordRoutes`.
  ...scanRoutes('coord/programmeLimitsRoutes.ts'),
];

/** The three websocket upgrades — the same registrations, told apart by their
 *  `{ websocket: true }` option. They are swept through `injectWS`, not
 *  `inject`. */
const WS_ROUTES = ['/ws/fleet', '/ws/session/:id', '/ws/pty/:id'];
const isWs = (r: ScannedRoute): boolean => WS_ROUTES.includes(r.routePath);

const key = (r: ScannedRoute): string => `${r.method} ${r.routePath}`;

/** A concrete url for a route pattern — `:id` becomes something a param route
 *  will match. The VALUE is irrelevant: every assertion here is about the gate,
 *  which runs before any handler looks at a param. */
const concrete = (routePath: string): string => routePath.replace(/:[^/]+/g, 'x');

/** Is the dist-pwa bundle present in this checkout? `server/dist-pwa/` is a
 *  BUILD ARTEFACT and gitignored, so it is there on a developer box that has run
 *  the PWA build and absent on a fresh clone. `buildServer` skips the static
 *  plugin and the SPA fallback entirely when it is missing, which means the
 *  `GET /*` exemption is dormant rather than wrong — the tests that touch it say
 *  so out loud instead of quietly passing. */
const HAS_PWA = existsSync(path.resolve(here, '..', 'dist-pwa', 'index.html'));

// ── fixtures ─────────────────────────────────────────────────────────────

/** A pty that never touches tmux. REQUIRED, not tidiness: the real `attachPty`
 *  runs `tmux attach -t =cc-<id>:` on this box, and `/ws/pty/:id` is one of the
 *  three sockets swept below. The gate refuses the upgrade before the handler
 *  runs — but the mutation runs that measure this suite DELETE the gate, and a
 *  suite whose mutant spawns tmux against the live box is not a suite anyone can
 *  run. */
const stubPty = (): PtyLike => ({
  onData: () => ({ dispose: () => {} }), write: () => {}, resize: () => {}, kill: () => {},
});

interface AppOpts {
  /** `CCRC_AUTH` — armed unless a test says otherwise. */
  enabled?: boolean;
  /** Write a passphrase file? `false` is the fail-shut "armed but unconfigured" box. */
  secret?: boolean;
  /** Raw bytes for the secret file, for the garbled/unusable cases. */
  secretText?: string;
  generation?: number;
  cookieSecure?: boolean;
  /** Give the server a coordination database (in the fixture home) — the routes that answer 501 without one then run their own gates. */
  coord?: boolean;
  /** A stand-in watcher, as `buildServer`'s third argument. */
  watcher?: unknown;
}

const openApp = async (opts: AppOpts = {}): Promise<{ app: FastifyInstance; home: string }> => {
  const home = mkTmp('ccrc-auth-gate-');
  const base = testDeps(home);
  if (opts.secretText !== undefined || opts.secret !== false) {
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const line = opts.secretText
      ?? `${await hashLine(PASSPHRASE, FAST_PARAMS, opts.generation ?? 1)}\n`;
    writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), line, { mode: 0o600 });
  }
  const deps: Deps = {
    ...base,
    cfg: {
      ...base.cfg,
      authEnabled: opts.enabled ?? true,
      cookieSecure: opts.cookieSecure ?? false,
    },
    // The box token, so the EXEMPT-BUT-AUTHENTICATED lane (D-149) can be probed
    // with its OTHER credential. Without one configured, `checkMailToken`
    // answers `'unconfigured'`, which those routes refuse — fail-shut, and not
    // the thing this file wants to measure.
    mailToken: BOX_TOKEN,
    spawnPty: stubPty,
    ...(opts.coord === true ? { coord: new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db'))) } : {}),
  };
  const app = await buildServer(deps, undefined, opts.watcher as FleetWatcher | undefined);
  await app.ready();
  return { app, home };
};

/** A live session cookie for `app`, minted through the real login route. */
const login = async (app: FastifyInstance): Promise<string> => {
  const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { passphrase: PASSPHRASE } });
  expect(res.statusCode, res.body).toBe(204);
  const set = res.headers['set-cookie'];
  const line = Array.isArray(set) ? set[0]! : String(set);
  return line.slice(0, line.indexOf(';'));
};

/**
 * Is this response THE GATE's refusal, as opposed to a route's own 401?
 *
 * The distinction is load-bearing in both directions: `/api/mail` answers its
 * OWN 401 (`checkMailToken`, no `verdict` field) for a caller with no box token,
 * and it must keep doing so — an exempt route is exempt from the SESSION gate,
 * not from its own. Matching on the `verdict` field rather than on the status
 * code is what lets the sweep tell "the gate refused this" from "the route
 * refused this for its own, unrelated reason".
 */
const gateRefused = (res: { statusCode: number; body: string }): boolean => {
  if (res.statusCode !== 401) return false;
  try { return typeof (JSON.parse(res.body) as { verdict?: unknown }).verdict === 'string'; }
  catch { return false; }
};

const verdictOf = (res: { body: string }): unknown => (JSON.parse(res.body) as { verdict?: unknown }).verdict;

// ── the meta-test: the scanner is looking at something ───────────────────

describe('the scanner is looking at something', () => {
  // A scanner that matched zero registrations would make every `it.each` in this
  // file iterate an empty array and report green — the exact failure mode that
  // makes a source-scanning suite worse than no suite. This one fails first.
  it('found all thirteen files, and EXACTLY the route count the surface has', () => {
    // EXACT, not a floor (review fold-in). A `toBeGreaterThanOrEqual` catches a
    // scanner that broke outright but not one that quietly stops matching SOME
    // registrations — a changed quote style in one file, a verb the regex does
    // not know — and a sweep that silently shrank from 52 routes to 46 is
    // precisely the state this whole file exists to make impossible. Adding a
    // route is now a deliberate act that edits these three numbers, with a
    // reviewer looking at them.
    // 52 since D-5047's `POST /api/sessions/:id/dialog/text`, the free-text row's own route beside `/dialog`.
    // 53 since D-5048's `POST /api/sessions/:id/dialog/multi`, a multiSelect question's own route beside it.
    // 54 since decision `ask-dialog-tab-route`'s `POST /api/sessions/:id/dialog/tab`, an ask's tab move beside them.
    // 56 since the daily digest's `GET /api/digest` and `POST /api/digest/correct` (D-5300, plan Task 17): session-gated
    // when armed, NOT EXEMPT, no box token.
    // 59 since step-up's three (D-5512, accounts plan Task A5): `POST /api/auth/step-up/start|finish|passphrase`,
    // session-gated when armed, NOT EXEMPT, no box token, `auth-off` dark (so in `FLAG_AWARE`).
    // 60 since named workspaces S9's `POST /api/sessions/:id/title` (the workspace rename): session-gated when armed,
    // NOT EXEMPT, no box token — a rename is as human-driven as a typed prompt.
    // 59 since W7 C7p (D-7194) retired the operator answer alias `POST /api/sessions/:id/ask`: the question family's
    // `POST /api/questions/:id/answer` answers it.
    // 58 since W7 C7p (D-7194) retired the operator answer alias `POST /api/sessions/:id/dialog/multi`: the question family's
    // `POST /api/questions/:id/answer` answers it.
    // 57 since W7 C7p (D-7194) retired the operator answer alias `POST /api/sessions/:id/dialog/text`: the question family's
    // `POST /api/questions/:id/answer` answers it.
    // 56 since W7 C7p (D-7194) retired the operator answer alias `POST /api/sessions/:id/dialog`: the question family's
    // `POST /api/questions/:id/answer` answers it.
    // 57 since the project add's `POST /api/projects` (add-project spec 2026-11-04 §4): session-gated when armed, NOT
    // EXEMPT, no box token.
    // 58 since `POST /api/sessions/:id/limit-wait` (D-8123, the operator's "Wait until reset" on a limit the watchdog found no room
    // for): session-gated like the swap route, NOT EXEMPT, no box token.
    // 59 since `GET /api/fleet/overrides` (D-8382, Overrides in force and the approvals line): session-gated, NOT EXEMPT,
    // no box token.
    // 60 since `GET /api/models/:lane` (D-8406, the session model picker's lane registry read): session-gated, NOT
    // EXEMPT, no box token.
    expect(scanRoutes('server.ts').length).toBe(60);
    // 22 since `GET /api/runs/:id/items` — the READ half of the settle route,
    // which keys on item ids that nothing else published.
    // 23 since `POST /api/runs/:id/reclaim` — the fourth ungated operator door,
    // and the first route in this file whose whole job is to rewrite `claimedBy`.
    // 25 since `GET`/`POST /api/coord/caps` — the operator dial on the two
    // coordination caps, and the first pair in this file that is neither
    // box-token gated nor one of the D-282 ungated doors (D-1240).
    // 26 since `POST /api/asks/:id/answer` (Task 9, the ask pre-emption lane) —
    // the parent presses a digit into its child's live menu, box-token gated
    // plus registry attribution, exactly the `POST /api/claims` shape.
    // 27 since `POST /api/asks/:id/release` (Task 10, the same lane's decline
    // route) — the parent declines to rule, box-token gated plus the same
    // registry attribution and `ask.parentId === fromId` ownership check.
    // 28 since `GET /api/asks` (Task 11, the lane's READ side) — a fleet
    // parent's cross-sibling read plus the PWA's chip source, EXEMPT-BUT-
    // AUTHENTICATED (D-149's pattern) rather than a plain box-token lane.
    // 29 since `GET /api/runs/:id/signals` (routing slice 0, Task 5) — the
    // run's speed/quality signals, EXEMPT-BUT-AUTHENTICATED same shape as
    // `GET /api/runs`.
    // 30 since `POST /api/runs/:id/route` (routing spec 2026-09-14 §5.3,
    // slice 5, Task 2) — the coordinator's door onto the escalation/demotion
    // ladders, box-token gated like its dispatch/close/advance/items siblings.
    // 31 since `POST /api/coord/reclaim-pause` (child-reclamation wave 4) — the
    // operator's switch on automatic child reclamation: `SESSION_ONLY` like the
    // caps dial, NOT EXEMPT, carrying no box token.
    // 33 since `GET`/`POST /api/coord/stall-watch` (stall-watch settings W1):
    // SESSION_ONLY like the caps dial, NOT EXEMPT, no box token.
    // 35 since `GET`/`POST /api/coord/collect-lane` (child-reclamation wave 10):
    // SESSION_ONLY like the caps dial, NOT EXEMPT, no box token.
    // 36 since `POST /api/coordinators/:session/intent` (delegation broker wave 3, Task 15):
    // a box-token machine lane, EXEMPT like the claim lanes, attribution checked.
    // 42 since the approvals lane's six (coordinator-first routing, plan Task 16, D-5298): box-token machine lanes,
    // EXEMPT, the request attributed by the child's own uuid and the claimant's three by theirs.
    // 43 since `POST /api/coord/review-cap` (D-6795): SESSION_ONLY like the caps dial, NOT EXEMPT, no box token.
    // 44 since `GET /api/mail/inbox` (mail inbox MI-5, D-6778): box-token gated and attribution-checked, EXEMPT.
    // 45 on the merge with `GET /api/runs/:id` (D-6799, the run plus its spend): box-token or session, EXEMPT.
    // 46 since `GET /api/coord/shadow-journal` (D-6861, the unarmed disk lanes' shadow journal): a read, session-gated,
    // NOT EXEMPT, no box token, its rows masked.
    // 47 on the merge with `GET /api/coord/review-cap/:id` (D-6910): the operator's read of the review cap's ask,
    // session-gated like the lift, NOT EXEMPT, no box token.
    // 50 since the question door family (W3 Q3f, D-7030): 47 + 3. `POST /api/questions/:id/answer`, the operator's,
    // session-gated, NOT EXEMPT, no box token; `POST /api/questions/:id/rule` and `/release`, the claimant's, box-token
    // machine lanes, EXEMPT, attribution checked.
    // 52 since `GET`/`POST /api/coord/dispatch-abandon` (D-7319, the dead-dispatch switch): session-gated, NOT EXEMPT,
    // no box token.
    // 54 since `GET`/`POST /api/coord/roll-idle` (D-7453, Settings › Automation › Roll idle sessions): the operator's,
    // session-gated, NOT EXEMPT, no box token.
    // 57 since the test box's three doors (test box plan TB9, D-7411, D-7554): `GET /api/testbox` and `POST
    // /api/testbox/tools-sync`, EXEMPT-BUT-AUTHENTICATED (a session OR the box token); `POST /api/testbox/switch`, the
    // operator's, session-gated, NOT EXEMPT, no box token.
    // 58 since landing order wave 5e's `GET /api/landing` (a box-token lane IN EXEMPT, the `GET /api/ledger` convention).
    // 57 since K5 Q3l (D-7324) retired `POST /api/asks/:id/answer` (a box-token lane IN EXEMPT).
    // 56 since K5 Q3l (D-7324) retired `POST /api/asks/:id/release` (a box-token lane IN EXEMPT).
    // 55 since K5 Q3l (D-7324) retired `POST /api/approvals/:id/rule` (a box-token lane IN EXEMPT).
    // 54 since K5 Q3l (D-7324) retired `POST /api/approvals/:id/release` (a box-token lane IN EXEMPT).
    // 56 since landing order wave 5f: `POST /api/landing/entries` and `POST /api/landing/order`, two box-token lanes IN EXEMPT.
    // 57 since `POST /api/coord/pane-scope-stop` (D-7902, Settings › Automation's pane-scope stop switch): the
    // operator's, session-gated, NOT EXEMPT, no box token.
    // 59 since `GET`/`POST /api/coord/scope-sweep` (D-7994, the sweep's busy arm switch): session-gated, NOT EXEMPT, no box token.
    // 62 since delegation wave 5 PR8's lease doors: `POST /api/leases/:lease/retain` (a box-token lane IN EXEMPT) and the
    // operator's `operator-retain` and `resolve` (session-gated, NOT EXEMPT, no box token).
    // 63 since D-8071's `GET /api/runs/find` (spec 2026-11-04 §11.4): session-gated, NOT EXEMPT, no box token.
    // 64 since D-8071's `GET /api/runs/:id/record` (spec §11.5): box-token or session, EXEMPT-BUT-AUTHENTICATED.
    // 66 since `GET`/`POST /api/coord/delegation-adopt` (D-8112, the delegation lane's adoption switch): session-gated, NOT EXEMPT,
    // no box token.
    // 67 since D-8075's `GET /api/programmes` (spec 2026-11-04 §11.6): session-gated, NOT EXEMPT, no box token.
    // 68 since D-8076's `POST /api/runs/:id/end-request`: a box-token machine lane IN EXEMPT (box token and attribution, no cookie).
    // 70 since `GET`/`POST /api/coord/run-close` (D-8077, the run-close lanes' three-state control): session-gated, NOT EXEMPT, no box token.
    // 72 since `GET`/`POST /api/coord/lane-arm` (D-8274, Settings › Automation › Shadow lanes): session-gated, NOT EXEMPT, no box token.
    // 74 since `GET /api/testbox/builds` and `POST /api/testbox/builds/capture` (D-8289, the trusted Claude Code builds): session-gated,
    // NOT EXEMPT, no box token.
    // 76 since `GET`/`POST /api/coord/plain-auto-memory` (Overlord W1a launch profiles PR B, Settings › Automation › Auto memory for
    // plain sessions): session-gated, NOT EXEMPT, no box token.
    // 78 since `GET`/`POST /api/coord/coordinator-advisor` (the coordinator advisor, D-8967): session-gated, NOT EXEMPT, no box token.
    // 80 since landing order wave 5j-b (2026-11-25, D-9049): `POST /api/landing/pause` and `POST /api/landing/withdraw`, the
    // operator's, session-gated, NOT EXEMPT, no box token.
    expect(scanRoutes('coord/routes.ts').length).toBe(80);
    // 5 in `update/routes.ts` (update-management W2, design 2026-09-20 §12):
    // `GET /api/updates`, `POST /api/updates/intent`, `POST /api/updates/refresh`
    // and `POST /api/updates/ack`, session-only and NOT EXEMPT, plus the
    // projection read `GET /api/updates/intent/:nodeId`, EXEMPT-BUT-AUTHENTICATED.
    // 7 since update-management wave 5 (design 2026-09-20 §12) registered the two
    // moves, `POST /api/updates/apply` and `POST /api/updates/rollback`, beside
    // them — session-only and NOT EXEMPT like W2's four, no box token at all.
    expect(scanRoutes('update/routes.ts').length).toBe(7);
    // 2 in `token/routes.ts` (box-token lifecycle, spec 4.6): `POST /api/token/claim`,
    // EXEMPT by reason 7 (a door that authenticates by a single-use code it issued
    // itself), and `POST /api/token/rotate`, session-only and NOT EXEMPT. Neither
    // consults the box token.
    expect(scanRoutes('token/routes.ts').length).toBe(2);
    // 4 in `docs/routes.ts` (the native Docs reader's W3, design 2026-10-01 §3.4
    // and §3.13): `GET /api/docs/projects`, `GET /api/docs/:project/tree`,
    // `GET /api/docs/:project/file` and `POST /api/docs/:project/refresh`, on the
    // docs plugin's own instance. Session-gated and NOT EXEMPT, no box token, not
    // FLAG_AWARE: with no marker header they answer 403 `foreign-request` dark and
    // armed-with-a-session alike, so the property loop below compares them as it
    // compares every other route, and the armed no-cookie sweep sees the gate's 401
    // first.
    // 5 since the history route (docs W5b-1, rich-docs spec G4): `GET /api/docs/:project/history`, the same class.
    // 6 since the range route (X2 P1.3): `GET /api/docs/:project/range`, the same class.
    // 13 since the outside-folder doors (X2 P2.3, spec 2026-11-18 §7): `GET /api/docs-folders`, `GET /api/docs-folders/paths`,
    // `POST /api/docs-folders`, `DELETE /api/docs-folders/:label` and `GET /api/docs-folders/:label/{tree,file,range}`, the
    // same class on the docs plugin's own instance, so with no marker header they answer 403 `foreign-request` too. Past the
    // marker, every read and the add refuse `auth-off` while sign-in is dark; the add takes the account gate's step-up.
    // 15 with the two settings doors (X2 P4.3): session-gated, and on the same request-marker check.
    // 20 with the artifact tier's five console doors (X5 A2.3): `GET` and `POST /api/docs/artifacts` (the list read and the mint),
    // `GET /api/docs/artifacts/scope`, `POST /api/docs/artifacts/:id/revoke` and `POST /api/docs/artifacts/revoke-all`, the same
    // class on the same request-marker check; the scope read and the mint also take the account gate.
    // 21 since the where read (W88 B4): `GET /api/docs/:project/where`, the same class as the history route.
    // 22 with the programme read (native Docs reader W96): `GET /api/docs/:project/programme`, the same class as the where read.
    expect(scanRoutes('docs/routes.ts').length, 'auth-gate: docs/routes.ts registers 22').toBe(22);
    // 1 in `linear/routes.ts` (named workspaces S4, design 2026-10-20 §4.2): `GET /api/linear/resolve`, the
    // ticket-title preview read. Session-gated and NOT EXEMPT, no box token, `Cache-Control: no-store`.
    // 5 since S4b (design §5.1): the connection's `GET`, `PUT`, `POST …/check` and `DELETE /api/linear/connection`, all
    // session-gated and NOT EXEMPT, no box token; the PUT and DELETE also take the account gate with a step-up.
    // 9 since the Settings routes for workspace keys (#1444, plan task LK11, spec §10.1): `GET /api/linear/workspaces`,
    // `POST /api/linear/workspaces`, `POST …/:id/check` and `DELETE …/:id`, all session-gated and NOT EXEMPT, no box
    // token; the three acts take the account gate with `cap: null`, the add and the remove with a step-up too.
    expect(scanRoutes('linear/routes.ts').length).toBe(9);
    // 9 in `coord/ledgersRoutes.ts` (programme ledgers PL3): the coordinator's item and goals routes, each registered from
    // `registerCoordRoutes` and each IN EXEMPT as a box-token machine lane (box token and attribution, no cookie). They add nine to the exempt-HTTP count.
    // 13 since PL4: the operator's four, `GET /api/waiting`, `GET /api/programmes/:slug/goals`, `POST /api/items/:id/tick`
    // and `POST /api/items/:id/dismiss`, registered from `server.ts` by `registerLedgerOperatorRoutes`, session-gated and NOT EXEMPT, no box token.
    // 14 since PL6: `PUT /api/items/:id/secret`, the same registration, session-gated and NOT EXEMPT, no box token; it also takes
    // the account gate with a step-up (a credential act).
    // 16 since the PL6 follow-up: `GET /api/programmes/:slug/secrets` (the stored-secrets read) and `DELETE
    // /api/programmes/:slug/secrets/:slot` (the Remove door, the account gate with a step-up), the same registration,
    // session-gated and NOT EXEMPT, no box token.
    // 18 since D-8076: `POST /api/items/:id/act` and `POST /api/items/:id/decline`, the same registration, session-gated and NOT EXEMPT,
    // no box token (the operator's Abandon run and Keep the run on an end-request item).
    // 19 since D-8194: `GET /api/items/:id`, one item by its id, the same registration, session-gated and NOT EXEMPT, no box token.
    // 20 since D-8126 (wave A3): `POST /api/calls/:id/seen`, the operator's Seen on a big call, the same registration, session-gated
    // and NOT EXEMPT, no box token.
    // 22 since the portfolio (Overlord W1): `GET /api/portfolio` and `POST /api/portfolio/rank`, the same registration,
    // session-gated and NOT EXEMPT, no box token; the rank door works dark (`flag-off`), so it is not in FLAG_AWARE.
    // 23 since the answer marks (Overlord W1): `POST /api/answer-marks`, the same registration, session-gated and NOT EXEMPT, no
    // box token; it works dark (`flag-off`) and answers a bodiless request the same dark or signed in, so it is not in FLAG_AWARE.
    // 24 since the ratify door (Overlord W1, portfolio B): `POST /api/programmes/:slug/goals/ratify`, the same registration,
    // session-gated and NOT EXEMPT, no box token; it takes the account gate (`auth-off` dark), and with no store both its dark
    // and its signed-in answers are 501, so it is not in FLAG_AWARE.
    // 30 since programme lifecycle W2: `POST /api/programmes`, `POST /api/programmes/:slug/state` and `POST
    // /api/programmes/:slug/coordinator`, session-gated and NOT EXEMPT, no box token (the start takes the account gate, the
    // state door's pause works dark, the rest take the step-up); `POST /api/programmes/:slug/end-proposal`, a box-token
    // machine lane IN EXEMPT; and `GET /api/programmes/:slug/history` and `GET /api/sessions/:id/programme`, session-or-token
    // reads IN EXEMPT.
    // 31 since programme lifecycle W3: `POST /api/programmes/decisions`, the backfill door, session-gated and NOT EXEMPT, no
    // box token; its apply takes the step-up, and it reads its body first, so a bodiless request answers the same dark or
    // signed in and it is not in FLAG_AWARE.
    // 32 since overlaps B (Overlord W2): `POST /api/programme-pairs/rule`, the operator's ruling of a goal-conflict pair,
    // the same registration, session-gated and NOT EXEMPT, no box token; like the rank door it works dark (`flag-off`) and
    // reads its body before any gate, so it is not in FLAG_AWARE.
    expect(scanRoutes('coord/ledgersRoutes.ts').length).toBe(32);
    // 1 in `coord/coordCallsRoute.ts` (D-8126, wave A3): `POST /api/coord/programmes/:slug/calls`, a box-token machine lane IN EXEMPT.
    expect(scanRoutes('coord/coordCallsRoute.ts').length).toBe(1);
    // 1 in `coord/programmeRemainingRoute.ts` (Overlord W2 remaining work A): `POST /api/coord/programmes/:slug/remaining`, a
    // box-token machine lane IN EXEMPT.
    expect(scanRoutes('coord/programmeRemainingRoute.ts').length).toBe(1);
    // 4 in `coord/requestRoutes.ts` (Overlord W2 coordinator doors): `POST /api/requests/:id/ack`, `/decline`, `/blocked` and
    // `/failed`, four box-token machine lanes IN EXEMPT.
    expect(scanRoutes('coord/requestRoutes.ts').length).toBe(4);
    // 3 in `accounts/routes.ts` (accounts plan Task A14, D-7732): `POST /api/accounts/:id/check`, `/enable` and
    // `/disable`, session-gated and NOT EXEMPT, no box token; each takes the account gate on the `account-v2` cap.
    // 8 since the write routes (accounts plan Task A17, D-7739): `POST /api/accounts`, `/:id/credential`, `/:id/set`,
    // `/:id/remove` and `/api/accounts/revoke-ack` (N6, D-7738), session-gated and NOT EXEMPT, no box token.
    // 12 since the sign-in routes (accounts plan Task A21, D-7793): `POST /api/accounts/:id/auth/start`, `GET …/auth`,
    // `POST …/auth/code` and `POST …/auth/cancel`, session-gated and NOT EXEMPT, no box token; each takes the account
    // gate on the `account-auth-v1` cap.
    expect(scanRoutes('accounts/routes.ts').length).toBe(12);
    // 12 in `linear/proxyRoutes.ts` (#1444, plan task LK9, spec §6): one per `ccrc-api linear` verb, every one a
    // box-token lane IN EXEMPT whose own `onRequest` refuses every token verdict but `ok` whatever the flag says.
    // 13 since `link` (D-8141), `POST /api/linear/proxy/issues/:id/links`.
    expect(scanRoutes('linear/proxyRoutes.ts').length).toBe(13);
    // 5 in `readerLab/routes.ts` (the reader lab plan, Task 3): `POST /api/reader-lab/runs`, `GET …/runs/:nonce` and
    // `POST …/runs/:nonce/close`, session-gated and NOT EXEMPT; `GET` and `POST /api/reader-lab/probe/:nonce/:name`, IN
    // EXEMPT under reason 8. None consults the box token.
    expect(scanRoutes('readerLab/routes.ts').length).toBe(5);
    // 2 in `face/routes.ts` (the Overlord face plan, Task 6): `GET` and `POST /api/face`, session-gated and NOT EXEMPT, no box token.
    expect(scanRoutes('face/routes.ts').length).toBe(2);
    // 5 in `responses/routes.ts` (Overlord W1 responses A and B): `POST /api/responses/receipts`, `POST /api/responses/:id/handled`,
    // `GET /api/responses` and `GET`/`POST /api/responses/retention`, session-gated and NOT EXEMPT, no box token.
    expect(scanRoutes('responses/routes.ts').length).toBe(5);
    // The `server.ts` half moved too, and NOT on that ladder: 47 since
    // `POST /api/projects/:project/pool` (account pools wave 3, task 9) — the
    // project-pool tag write, registered in `server.ts` rather than in
    // `coord/routes.ts`, and DELIBERATELY not EXEMPT — its own docstring says
    // `NOT in auth/gate.ts's EXEMPT table — session-gated when armed, open
    // dark` and `NO BOX TOKEN: this is fleet control, not a coordination
    // write` — so it raises the scanned count and the gated count and leaves
    // the exempt one alone.
    // 48 since `GET /api/sessions/:id/pane/history` (the terminal drawer's
    // scrollback) — the same shape once more: registered in `server.ts`, NOT
    // EXEMPT, and carrying no box token. It is a READ, and it is gated for
    // exactly that reason: a pane's scrollback is session CONTENT, so the one
    // thing it must not be is liftable by a caller who never signed in. Its
    // own docstring argues the absent `knownId` gate, which is a different
    // question from this one.
    // 49 since `POST /api/sessions/:id/route` (routing spec 2026-09-14 §5.3,
    // slice 4, Task 5) — the PWA pickers' write: the SAME shape a third time,
    // registered in `server.ts`, NOT EXEMPT (its own docstring says so, and
    // `sessions-route-route.test.ts` pins the absence) and carrying NO box
    // token — a picker tap is as human-driven as a typed prompt, so it is
    // session-gated like `POST /api/sessions/:id/prompt` beside it.
    //
    // THE TWO HALVES MOVED ON DIFFERENT BRANCHES, and this line is why the
    // arithmetic is spelled out rather than carried. The drawer wave took the
    // `server.ts` half 47 -> 48 and left `coord/routes.ts` where it was;
    // routing slice 0 took `coord/routes.ts` 28 -> 29 and left `server.ts`
    // where it was. Each branch read 76 and neither was wrong. Git saw the same
    // 75 -> 76 edit on both sides and auto-merged that assertion to 76 with no
    // marker on it — the one line that is false on the merged tree is the one
    // line the merge would not have shown.
    //
    // IT HAPPENED AGAIN, on the 2026-09-16 merge of `origin/main` into routing
    // slice 4, and the same way: routing slice 4 took `server.ts` 47 -> 48 with
    // `POST /api/sessions/:id/route` while main took the SAME half 47 -> 48
    // with `GET /api/sessions/:id/pane/history`. Both sides read 48 and 76, so
    // nothing conflicted and the merge carried a number neither parent's tree
    // has: the merged `server.ts` registers BOTH routes, 49. Re-derived here on
    // the merged tree, not taken from a side — 49 + 29 = 78, and routing
    // slice 5's own `POST /api/runs/:id/route` took `coord/routes.ts` 29 -> 30,
    // so the merged tree now reads 49 + 30 = 79.
    //
    // 51 since account-pool-membership wave 1 task 7 added TWO to `server.ts`:
    // `POST /api/pools/accounts/:id`, NOT EXEMPT and carrying no box token —
    // the same "fleet control, not a coordination write" stance as
    // `POST /api/projects/:project/pool` above — and `GET /api/pools/epoch`,
    // EXEMPT-BUT-AUTHENTICATED (the `GET /api/feed` shape: a session for the
    // PWA, the box token for `ccd-pool-sync.timer`). `coord/routes.ts` is
    // untouched by this task, so 49 -> 51 and 79 -> 81.
    // 86 since update-management W2 put the third file's five beside the two
    // files' 51 + 30: 81 -> 86.
    //
    // 87 since child-reclamation wave 4's `POST /api/coord/reclaim-pause`
    // (the route whose own comment sits above): registered in `coord/routes.ts`, so that half
    // moved 30 -> 31 and `server.ts` stayed at 51 — 51 + 31 + 5 = 87. Its home is
    // not taste: in `server.ts` it would sit outside the literal
    // `coord-pause-route.test.ts`'s `SESSION_ONLY` census scans.
    // 88 since update-management wave 5's two moves joined the third file:
    // 51 + 30 + 7, 86 -> 88 on main.
    //
    // 89 on the merge of that main into child-reclamation wave 4, re-derived on
    // the merged tree, not taken from a side: wave 4 took `coord/routes.ts`
    // 30 -> 31 and main took the third file 5 -> 7, so 51 + 31 + 7 = 89.
    //
    // 91 since `GET`/`POST /api/coord/stall-watch` (stall-watch settings W1):
    // SESSION_ONLY like the caps dial, NOT EXEMPT, no box token — `coord/routes.ts`
    // 31 -> 33, so 51 + 33 + 7 = 91.
    //
    // 95 since the native Docs reader's W3 put its four beside the first three files'
    // routes, re-derived on the tree that registered them: 51 + 33 + 7 + 4 = 95.
    // 93 since the box-token lifecycle registered its claim door and "Rotate now"
    // from `token/routes.ts`: 51 + 33 + 7 + 2 = 93, the HTTP half 88 -> 90.
    // 97 with both, re-derived on the merge of the two: 51 + 33 + 7 + 2 + 4 = 97.
    // The docs four are HTTP routes and none is EXEMPT, so the HTTP count moves
    // 90 -> 94, the gated count 57 -> 61, and the exempt-HTTP count stays 33.
    // 99 since `GET`/`POST /api/coord/collect-lane` (child-reclamation wave 10) put
    // two more in `coord/routes.ts`: 51 + 35 + 7 + 2 + 4 = 99. Both are HTTP routes
    // and neither is EXEMPT, so the HTTP count is now 96, the gated count 63, and
    // the exempt-HTTP count stays 33.
    // 98 since D-5047's `POST /api/sessions/:id/dialog/text` (session-gated like `/dialog`, NOT EXEMPT, no box token):
    // 52 + 33 + 7 + 2 + 4 = 98, the HTTP half 94 -> 95, the gated count 61 -> 62, the exempt-HTTP count still 33.
    // 99 since D-5048's `POST /api/sessions/:id/dialog/multi` (session-gated like `/dialog`, NOT EXEMPT, no box token):
    // 53 + 33 + 7 + 2 + 4 = 99, the HTTP half 95 -> 96, the gated count 62 -> 63, the exempt-HTTP count still 33.
    // 101 on the merge of main into child-reclamation wave 10, re-derived on the merged tree:
    // 53 + 35 + 7 + 2 + 4 = 101, the HTTP half 98, the gated count 65, the exempt-HTTP count still 33.
    // 102 since `POST /api/coordinators/:session/intent` (delegation broker wave 3, Task 15), a box-token machine lane that IS
    // in EXEMPT, re-derived on the merge of that wave with main's 101: 53 + 36 + 7 + 2 + 4 = 102, the HTTP half 98 -> 99,
    // the gated count stays 65, the exempt-HTTP count 33 -> 34.
    // 102 since decision `ask-dialog-tab-route`'s `POST /api/sessions/:id/dialog/tab` (session-gated like `/dialog`,
    // NOT EXEMPT, no box token): 54 + 35 + 7 + 2 + 4 = 102, the HTTP half 99, the gated count 66, exempt still 33.
    // 103 on the merge of that wave with main's 102, re-derived on the merged tree: 54 + 36 + 7 + 2 + 4 = 103, the HTTP half 100,
    // the gated count 66, the exempt-HTTP count 34.
    // 109 since the approvals lane's six (plan Task 16, D-5298), each a box-token machine lane IN EXEMPT:
    // 54 + 42 + 7 + 2 + 4 = 109, the HTTP half 106, the gated count stays 66, the exempt-HTTP count 34 -> 40.
    // 111 since the daily digest's two (plan Task 17, D-5300), session-gated and NOT EXEMPT:
    // 56 + 42 + 7 + 2 + 4 = 111, the HTTP half 108, the gated count 66 -> 68, the exempt-HTTP count stays 40.
    // 114 since step-up's three (D-5512, accounts plan Task A5), session-gated and NOT EXEMPT:
    // 59 + 42 + 7 + 2 + 4 = 114, the HTTP half 111, the gated count 68 -> 71, the exempt-HTTP count stays 40.
    // 115 since named workspaces S4's `GET /api/linear/resolve` (session-gated, NOT EXEMPT, no box token):
    // 59 + 42 + 7 + 2 + 4 + 1 = 115, the HTTP half 112, the gated count 71 -> 72, the exempt-HTTP count stays 40.
    // 119 since named workspaces S4b's four connection routes (session-gated, NOT EXEMPT, no box token):
    // 59 + 42 + 7 + 2 + 4 + 5 = 119, the HTTP half 116, the gated count 72 -> 76, the exempt-HTTP count stays 40.
    // 120 since named workspaces S9's `POST /api/sessions/:id/title` (session-gated, NOT EXEMPT, no box token):
    // 60 + 42 + 7 + 2 + 4 + 5 = 120, the HTTP half 117, the gated count 76 -> 77, the exempt-HTTP count stays 40.
    // 121 since `POST /api/coord/review-cap` (D-6795), session-gated, NOT EXEMPT, no box token:
    // 60 + 43 + 7 + 2 + 4 + 5 = 121, the HTTP half 118, the gated count 77 -> 78, the exempt-HTTP count stays 40.
    // 122 since `GET /api/mail/inbox` (mail inbox MI-5, D-6778): 60 + 44 + 7 + 2 + 4 + 5 = 122,
    // the HTTP half 119, the exempt-HTTP count 40 -> 41.
    // 123 since `GET /api/runs/:id` (D-6799, the run plus its spend; box-token or session, EXEMPT-BUT-AUTHENTICATED):
    // 60 + 45 + 7 + 2 + 4 + 5 = 123, the HTTP half 120, the gated count stays 78, the exempt-HTTP count 41 -> 42.
    // 124 since `GET /api/coord/shadow-journal` (D-6861), session-gated, NOT EXEMPT, no box token:
    // 60 + 46 + 7 + 2 + 4 + 5 = 124, the HTTP half 121, the gated count 78 -> 79, the exempt-HTTP count stays 42.
    // 125 on the merge with `GET /api/coord/review-cap/:id` (D-6910, session-gated, NOT EXEMPT, no box token):
    // 60 + 47 + 7 + 2 + 4 + 5 = 125, the HTTP half 122, the gated count 79 -> 80, the exempt-HTTP count stays 42.
    // 128 since the question door family (W3 Q3f, D-7030): 60 + 50 + 7 + 2 + 4 + 5 = 128, the HTTP half 122 -> 125, the
    // gated count 80 -> 81 (the operator's `/answer`), the exempt-HTTP count 42 -> 44 (the claimant's `/rule`, `/release`).
    // 130 since `GET`/`POST /api/coord/dispatch-abandon` (D-7319): 60 + 52 + 7 + 2 + 4 + 5 = 130, the HTTP half 125 -> 127,
    // the gated count 81 -> 83, the exempt-HTTP count stays 44.
    // 132 since `GET`/`POST /api/coord/roll-idle` (D-7453): 60 + 54 + 7 + 2 + 4 + 5 = 132, the HTTP half 127 -> 129, the
    // gated count 83 -> 85, the exempt-HTTP count stays 44.
    // 131 since W7 C7p (D-7194) retired `POST /api/sessions/:id/ask` (session-gated, NOT EXEMPT, no box token): 59 in `server.ts`, the HTTP
    // half 129 -> 128, the gated count 85 -> 84, the exempt-HTTP count stays 44.
    // 130 since W7 C7p (D-7194) retired `POST /api/sessions/:id/dialog/multi` (session-gated, NOT EXEMPT, no box token): 58 in `server.ts`, the HTTP
    // half 128 -> 127, the gated count 84 -> 83, the exempt-HTTP count stays 44.
    // 129 since W7 C7p (D-7194) retired `POST /api/sessions/:id/dialog/text` (session-gated, NOT EXEMPT, no box token): 57 in `server.ts`, the HTTP
    // half 127 -> 126, the gated count 83 -> 82, the exempt-HTTP count stays 44.
    // 128 since W7 C7p (D-7194) retired `POST /api/sessions/:id/dialog` (session-gated, NOT EXEMPT, no box token): 56 in `server.ts`, the HTTP
    // half 126 -> 125, the gated count 82 -> 81, the exempt-HTTP count stays 44.
    // 131 since the test box's three doors (D-7411, D-7554): 56 + 57 + 7 + 2 + 4 + 5 = 131, the HTTP half 125 -> 128, the
    // gated count 81 -> 82 (the switch), the exempt-HTTP count 44 -> 46 (the read and the sync).
    // 132 since landing order wave 5e's `GET /api/landing` (a box-token lane IN EXEMPT): 56 + 58 + 7 + 2 + 4 + 5 = 132, the HTTP half 128 -> 129, the gated count stays 82, the exempt-HTTP count 46 -> 47.
    // 131 since K5 Q3l (D-7324) retired `POST /api/asks/:id/answer` (a box-token lane IN EXEMPT): the HTTP half 129 -> 128,
    // the gated count stays 82, the exempt-HTTP count 47 -> 46.
    // 130 since K5 Q3l (D-7324) retired `POST /api/asks/:id/release` (a box-token lane IN EXEMPT): the HTTP half 128 -> 127,
    // the gated count stays 82, the exempt-HTTP count 46 -> 45.
    // 129 since K5 Q3l (D-7324) retired `POST /api/approvals/:id/rule` (a box-token lane IN EXEMPT): the HTTP half 127 -> 126,
    // the gated count stays 82, the exempt-HTTP count 45 -> 44.
    // 128 since K5 Q3l (D-7324) retired `POST /api/approvals/:id/release` (a box-token lane IN EXEMPT): the HTTP half 126 -> 125,
    // the gated count stays 82, the exempt-HTTP count 44 -> 43.
    // 131 since the accounts lane routes' three (accounts plan Task A14, D-7732), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 125 -> 128, the gated count 82 -> 85, the exempt-HTTP count stays 43.
    // 143 since the Linear proxy's twelve (#1444, plan task LK9), box-token lanes IN EXEMPT: the HTTP half 128 -> 140,
    // the gated count stays 85, the exempt-HTTP count 43 -> 55.
    // 148 since the accounts write routes' five (accounts plan Task A17, D-7739), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 140 -> 145, the gated count 85 -> 90, the exempt-HTTP count stays 55.
    // 157 since the programme ledgers' PL3 on top: nine box-token lanes in a ninth file, `coord/ledgersRoutes.ts`, each IN EXEMPT; the
    // other files' counts are unchanged, the total 148 -> 157, the HTTP half 145 -> 154, the gated count stays 90, the exempt-HTTP count 55 -> 64.
    // 161 since the Settings routes for workspace keys' four (#1444, plan task LK11), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 154 -> 158, the gated count 90 -> 94, the exempt-HTTP count stays 64.
    // 165 since PL4 on top: the operator's four routes in `coord/ledgersRoutes.ts`, session-gated and NOT EXEMPT, no box token: the
    // total 161 -> 165, the HTTP half 158 -> 162, the gated count 94 -> 98, the exempt-HTTP count stays 64.
    // 169 since the accounts sign-in routes' four (accounts plan Task A21, D-7793), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 162 -> 166, the gated count 98 -> 102, the exempt-HTTP count stays 64.
    // 170 since programme ledgers PL6's `PUT /api/items/:id/secret`, session-gated and NOT EXEMPT, no box token: the HTTP half
    // 166 -> 167, the gated count 102 -> 103, the exempt-HTTP count stays 64.
    // 172 since the PL6 follow-up's two, the stored-secrets read and the Remove door, session-gated and NOT EXEMPT, no
    // box token: the HTTP half 167 -> 169, the gated count 103 -> 105, the exempt-HTTP count stays 64.
    // 174 since landing order wave 5f on top: the two box-token landing writes, the HTTP half 169 -> 171, the gated count stays 105, the exempt-HTTP count 64 -> 66.
    // 175 since the project add's `POST /api/projects` (add-project spec 2026-11-04 §4), session-gated and NOT EXEMPT, no
    // box token: the HTTP half 171 -> 172, the gated count 105 -> 106, the exempt-HTTP count stays 66.
    // 177 since `GET`/`POST /api/coord/scope-sweep` (D-7994), session-gated and NOT EXEMPT, no box token: the HTTP half
    // 172 -> 174, the gated count 106 -> 108, the exempt-HTTP count stays 66.
    // 182 since the reader lab's door (the reader lab plan, Task 3), in a tenth file: three session-gated routes, NOT EXEMPT,
    // and the probe pair, IN EXEMPT (gate.ts reason 8), no box token: the HTTP half 174 -> 179, the gated count 108 -> 111,
    // the exempt-HTTP count 66 -> 68.
    // 183 since `POST /api/coord/pane-scope-stop` (D-7902), session-gated and NOT EXEMPT, no box token: the HTTP half
    // 179 -> 180, the gated count 111 -> 112, the exempt-HTTP count stays 68.
    // 186 since delegation wave 5 PR8's three lease doors: retain IN EXEMPT (a box-token lane), operator-retain and resolve
    // session-gated and NOT EXEMPT, no box token: the HTTP half 180 -> 183, the gated count 112 -> 114, the exempt-HTTP count 68 -> 69.
    // 187 since D-8071's `GET /api/runs/find`: session-gated, NOT EXEMPT: the HTTP half 183 -> 184.
    // 188 since D-8071's `GET /api/runs/:id/record`: box-token or session, EXEMPT-BUT-AUTHENTICATED: the HTTP half 184 -> 185, the exempt-HTTP count 69 -> 70.
    // 190 since `GET`/`POST /api/coord/delegation-adopt` (D-8112), session-gated and NOT EXEMPT, no box token: the HTTP half
    // 185 -> 187, the gated count 115 -> 117, the exempt-HTTP count stays 70.
    // 191 since D-8075's `GET /api/programmes`: session-gated, NOT EXEMPT: the HTTP half 187 -> 188.
    // 192 since `POST /api/sessions/:id/limit-wait` (D-8123), session-gated and NOT EXEMPT, no box token: the HTTP half
    // 188 -> 189, the gated count 117 -> 118, the exempt-HTTP count stays 70.
    // 193 since `POST /api/runs/:id/review-rounds` (D-8125): a box-token machine lane, EXEMPT like the claim lanes, attribution
    // checked; the HTTP half 189 -> 190, the gated count stays 118, the exempt-HTTP count 70 -> 71.
    // 194 since `POST /api/linear/proxy/issues/:id/links` (D-8141): a box-token lane IN EXEMPT; the HTTP half 190 -> 191, the gated
    // count stays 118, the exempt-HTTP count 71 -> 72.
    // 195 since D-8076's `POST /api/runs/:id/end-request`: a box-token lane IN EXEMPT: the HTTP half 191 -> 192, the exempt-HTTP count 72 -> 73.
    // 197 since D-8076's `POST /api/items/:id/act` and `/decline`: the operator's two, session-gated and NOT EXEMPT: the HTTP half 192 -> 194, the gated count 118 -> 120, the exempt count stays 73.
    // 199 since `GET`/`POST /api/coord/run-close` (D-8077), session-gated and NOT EXEMPT, no box token: the HTTP half 194 -> 196, the
    // gated count 120 -> 122, the exempt-HTTP count stays 73.
    // 200 since `POST /api/projects/:project/linking` (D-8147), in `linking/routes.ts`: session-gated, NOT EXEMPT, no box token: the
    // HTTP half 196 -> 197, the gated count 122 -> 123, the exempt-HTTP count stays 73.
    // 201 since `GET /api/linking` (D-8147): a box-token lane IN EXEMPT; the HTTP half 197 -> 198, the gated count stays 123, the
    // exempt-HTTP count 73 -> 74.
    // 202 since `POST /api/projects/:project/pr-template` (D-8147), in `linking/routes.ts`: session-gated, NOT EXEMPT, no box token: the
    // HTTP half 198 -> 199, the gated count 123 -> 124, the exempt-HTTP count stays 74.
    // D-8126's goals read (registered already) joins EXEMPT-BUT-AUTHENTICATED (a session or the box token): the route count stays 202,
    // the gated count 124 -> 123 and the exempt-HTTP count 74 -> 75.
    // 203 since `GET /api/items/:id` (D-8194), one item by its id: session-gated, NOT EXEMPT, no box token: the HTTP half 199 -> 200,
    // the gated count 123 -> 124, the exempt-HTTP count stays 75.
    // 204 since D-8126's `POST /api/coord/programmes/:slug/calls` (`coord/coordCallsRoute.ts`), a box-token machine lane IN EXEMPT: the HTTP half
    // 200 -> 201, the gated count stays 124, the exempt-HTTP count 75 -> 76.
    // 205 since D-8126's `POST /api/calls/:id/seen` (`coord/ledgersRoutes.ts`), session-gated and NOT EXEMPT, no box token: the HTTP half
    // 201 -> 202, the gated count 124 -> 125, the exempt-HTTP count stays 76.
    // 207 since `GET`/`POST /api/coord/lane-arm` (D-8274, Settings › Automation › Shadow lanes), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 202 -> 204, the gated count 125 -> 127, the exempt-HTTP count stays 76.
    // 209 since `GET /api/testbox/admin` and `POST /api/testbox/admin/:sub` (D-8166, plan TC12), in `testboxAdmin.ts`: session-only and
    // NOT EXEMPT, no box token; each takes the account gate on the `testbox-admin-v1` cap, the POST with a step-up on four subs: the HTTP
    // half 204 -> 206, the gated count 127 -> 129, the exempt-HTTP count stays 76.
    // 216 since the plan verbs' seven (D-8181), in `coord/planRoutes.ts`: `GET /api/programmes/:slug/plan` is EXEMPT-BUT-AUTHENTICATED
    // and the six POSTs are box-token machine lanes IN EXEMPT: the HTTP half 206 -> 213, the gated count stays 129, the exempt-HTTP
    // count 76 -> 83.
    // 219 since the hierarchy settings' three (D-8181), in `coord/hierarchyRoutes.ts`: `GET /api/hierarchy` and the two POSTs are
    // session-gated and NOT EXEMPT, no box token: the HTTP half 213 -> 216, the gated count 129 -> 132, the exempt-HTTP count stays 83.
    // 221 since `GET /api/testbox/builds` and `POST /api/testbox/builds/capture` (D-8289), session-gated and NOT EXEMPT, no box token:
    // the HTTP half 216 -> 218, the gated count 132 -> 134, the exempt-HTTP count stays 83.
    // 222 since `GET /api/fleet/overrides` (D-8382), session-gated and NOT EXEMPT, no box token: the HTTP half 218 -> 219, the
    // gated count 134 -> 135, the exempt-HTTP count stays 83.
    // 223 since `GET /api/models/:lane` (D-8406), session-gated and NOT EXEMPT, no box token: the HTTP half 219 -> 220, the
    // gated count 135 -> 136, the exempt-HTTP count stays 83.
    // 224 since `POST /api/sessions/:id/start` (Overlord W1a, the start report), in `continuity/routes.ts`: a box-token machine
    // lane IN EXEMPT: the HTTP half 220 -> 221, the gated count stays 136, the exempt-HTTP count 83 -> 84.
    // 226 since `GET /api/face` and `POST /api/face` (the Overlord face plan, Task 6), session-gated and NOT EXEMPT, no box token:
    // the HTTP half 221 -> 223, the gated count 136 -> 138, the exempt-HTTP count stays 84.
    // 227 since `GET /api/sessions/:id/card` (Overlord W1a, the card piece), in `continuity/routes.ts`: a box-token machine
    // lane IN EXEMPT: the HTTP half 223 -> 224, the gated count stays 138, the exempt-HTTP count 84 -> 85.
    // 229 since `GET`/`POST /api/coord/plain-auto-memory` (Overlord W1a launch profiles PR B), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 224 -> 226, the gated count 138 -> 140, the exempt-HTTP count stays 85.
    // 232 since the note door (Overlord W1a, the notes piece), in `continuity/routes.ts`: `POST` and `GET
    // /api/sessions/:id/notes` and `POST /api/sessions/:id/handover`, three box-token machine lanes IN EXEMPT: the HTTP half
    // 226 -> 229, the gated count stays 140, the exempt-HTTP count 85 -> 88.
    // 237 since the timer doors (Overlord W1a, the timers piece), in `continuity/routes.ts`: the session's three box-token
    // lanes IN EXEMPT and the operator's two, session-gated and NOT EXEMPT: the HTTP half 229 -> 234, the gated count
    // 140 -> 142, the exempt-HTTP count 88 -> 91.
    // 239 since the probe door (Overlord W1a, the probes piece), in `continuity/routes.ts`: `GET` and `POST
    // /api/sessions/:id/probe`, two box-token machine lanes IN EXEMPT: the HTTP half 234 -> 236, the gated count stays 142, the
    // exempt-HTTP count 91 -> 93.
    // 241 since the portfolio (Overlord W1, 2026-11-15), in `coord/ledgersRoutes.ts`: `GET /api/portfolio` and `POST
    // /api/portfolio/rank`, session-gated and NOT EXEMPT, no box token: the HTTP half 236 -> 238, the gated count 142 -> 144,
    // the exempt-HTTP count stays 93.
    // 242 since `GET /api/docs/:project/history` (docs W5b-1), session-gated and NOT EXEMPT, no box token: the HTTP half
    // 238 -> 239, the gated count 144 -> 145, the exempt-HTTP count stays 93.
    // 243 since the loads door (Overlord W1 sandbox), in `continuity/routes.ts`: `POST /api/sessions/:id/start/loads`, one
    // box-token machine lane IN EXEMPT: the HTTP half 239 -> 240, the gated count stays 145, the exempt-HTTP count 93 -> 94.
    // 244 since the answer marks (Overlord W1, 2026-11-16), in `coord/ledgersRoutes.ts`: `POST /api/answer-marks`, session-gated
    // and NOT EXEMPT, no box token: the HTTP half 240 -> 241, the gated count 145 -> 146, the exempt-HTTP count stays 94.
    // 245 since the receipts door (Overlord W1 responses A), in `responses/routes.ts`: `POST /api/responses/receipts`,
    // session-gated and NOT EXEMPT, no box token: the HTTP half 241 -> 242, the gated count 146 -> 147, the exempt-HTTP count
    // stays 94.
    // 246 since the ratify door (Overlord W1 portfolio B, 2026-11-16), in `coord/ledgersRoutes.ts`: `POST
    // /api/programmes/:slug/goals/ratify`, session-gated and NOT EXEMPT, no box token: the HTTP half 242 -> 243, the gated
    // count 147 -> 148, the exempt-HTTP count stays 94.
    // 250 since responses B, in `responses/routes.ts`: the handled door, the response read and the retention pair, each
    // session-gated and NOT EXEMPT, no box token (lowering retention also asks the account gate's step-up): the HTTP half
    // 243 -> 247, the gated count 148 -> 152, the exempt-HTTP count stays 94.
    // 251 since the hierarchy item route (Linear hierarchy W3 Task 3.5), in `coord/hierarchyRoutes.ts`: `POST /api/items/:id/linear`,
    // session-gated and NOT EXEMPT, no box token: the HTTP half 247 -> 248, the gated count 152 -> 153, the exempt-HTTP count stays 94.
    // 253 since private names B (Overlord W2), in `operatorModel/nameListRoutes.ts`, a routes file of its own: the list's
    // upload `PUT /api/overlord/private-names` (the account gate's step-up) and its status read `GET`, each session-gated
    // and NOT EXEMPT, no box token: the HTTP half 248 -> 250, the gated count 153 -> 155, the exempt-HTTP count stays 94.
    // 255 since the renewal backstop's doors (Overlord W1 renewal readings A), in `continuity/routes.ts`: `GET` and `POST
    // /api/continuity/renewal-backstop`, session-gated and NOT EXEMPT, no box token: the HTTP half 250 -> 252, the gated count
    // 155 -> 157, the exempt-HTTP count stays 94.
    // 256 since the remaining-work door (Overlord W2 remaining work A), in `coord/programmeRemainingRoute.ts`: `POST
    // /api/coord/programmes/:slug/remaining`, one box-token machine lane IN EXEMPT: the HTTP half 252 -> 253, the gated count
    // stays 157, the exempt-HTTP count 94 -> 95.
    // 259 since the Overlord's designation doors (Overlord W1 designation A, 2026-11-16), in `coord/overlordRoutes.ts`: `GET
    // /api/overlord/designation`, `POST` and `DELETE /api/overlord/designate`, session-gated and NOT EXEMPT, no box token: the HTTP
    // half 253 -> 256, the gated count 158 -> 161, the exempt-HTTP count stays 95. (This line said 157 -> 160 until review
    // 2429 F13: the gated count is the HTTP half less the exempt-HTTP count, 253 - 95 = 158 and 256 - 95 = 161. The lines above
    // it, back to at least the timer doors, count the gated figure one low against their own pairs the same way; they stay
    // as written history.)
    // 260 since the programme work map WM0, in `coord/planRoutes.ts`: `POST /api/programmes/:slug/plan/phases/refs`
    // (`plan phase-ref`), a box-token machine lane IN EXEMPT like its plan siblings: the HTTP half 256 -> 257, the gated
    // count stays 161, the exempt-HTTP count 95 -> 96. (These lines said 160 until WM1 measured it: the gated count is the
    // HTTP half less the exempt-HTTP count, 257 - 96 = 161, and EXEMPT's 97 entries on main were those 96 plus `GET /*`.)
    // 262 since the designation's Settings doors (Overlord W1 designation C), in the same file: `POST /api/overlord/model` and
    // `POST /api/overlord/account-set`, session-gated and NOT EXEMPT, no box token: the HTTP half 257 -> 259, the gated count
    // 161 -> 163 (257 - 96 and 259 - 96), the exempt-HTTP count stays 96. (It said 160 -> 162, on the basis the WM0 line above
    // corrects; review 2712 F9.)
    // 265 since the inbound path (Linear hierarchy W4 Task 4.3, D-8183), merged after the designation's Settings doors: `POST
    // /api/programmes/:slug/plan/take` and `POST /api/teams/:team/plan/triage` in `coord/planRoutes.ts`, two machine lanes in the
    // EXEMPT table, and `GET /api/projects/:project/upkeep` in `coord/hierarchyRoutes.ts`, session-gated and NOT EXEMPT: the HTTP
    // half 259 -> 262, the gated count 162 -> 163, the exempt-HTTP count 96 -> 98.
    // 268 since the renewal hand-offs (Overlord W1a), in `continuity/routes.ts`: `POST /api/sessions/:id/renew` and `GET`/`POST
    // /api/coord/renewal-mode`, session-gated and NOT EXEMPT, no box token: the HTTP half 262 -> 265, the gated count
    // 164 -> 167, the exempt-HTTP count stays 98.
    // 274 since the decision-model doors (Overlord W2 decision model B), in `coord/decisionModelRoutes.ts`, a routes file of its own:
    // the read `GET /api/decision-model` and the five writes (arm, off, ceiling, the key's `PUT` and `DELETE`), each session-gated and
    // NOT EXEMPT, no box token; the five writes take the account gate, so each is in `FLAG_AWARE`: the HTTP half 265 -> 271, the gated
    // count 166 -> 172, the exempt-HTTP count stays 98.
    // 278 with the ladder GET and three writes: HTTP 271 -> 275, gated 172 -> 176, exempt stays 98.
    // Lowering works dark and a clear takes step-up.
    expect(scanRoutes('coord/decisionModelRoutes.ts').length).toBe(6);
    // 279 since the Models sheet's write door (model-class-advance R4), merged after the ladder's doors, in
    // `laneModelsRoutes.ts`, a routes file of its own: `POST /api/models/:lane`, session-gated and NOT EXEMPT, no box token:
    // the HTTP half 275 -> 276, the gated count 177 -> 178 (276 less the exempt-HTTP 98), the exempt-HTTP count stays 98.
    // (The gated figures in this tally trail the derived value, the HTTP half less the exempt-HTTP count, by one since
    // D-8075's `GET /api/programmes` above; the renewal entry and this one are corrected, the others stand as the tally
    // recorded them.)
    // 281 since the replay quiz's record path (Overlord W1a quiz record), merged after the Models door, in
    // `continuity/quizRoutes.ts`, a routes file of its own: `POST /api/continuity/quiz-runs`, one box-token machine lane IN
    // EXEMPT, and `POST /api/continuity/quiz-runs/:id/rule`, session-gated (the account gate's step-up) and NOT EXEMPT: the HTTP
    // half 276 -> 278, the gated count 178 -> 179, the exempt-HTTP count 98 -> 99.
    // 282 since the act-key claim (Overlord W1 door process A1), merged after the quiz record path, in `continuity/routes.ts`:
    // `POST /api/sessions/:id/act-key`, one box-token machine lane IN EXEMPT: the HTTP half 278 -> 279, the gated count
    // stays 179, the exempt-HTTP count 99 -> 100.
    // 283 since the approval census's read (approvals PR 1, Task 1.4), merged after the act-key claim, in
    // `coord/approvalCensusRoutes.ts`, a routes file of its own: `GET /api/approvals/census`, session-gated and NOT EXEMPT, no box
    // token: the HTTP half 279 -> 280, the gated count 179 -> 180, the exempt-HTTP count stays 100.
    // 284 since the programme work map WM1, merged after the census read, in `coord/planRoutes.ts`: `POST
    // /api/programmes/:slug/plan/tickets/done` (`plan ticket-done`), a box-token machine lane IN EXEMPT like its plan siblings:
    // the HTTP half 280 -> 281, the gated count stays 180 (281 - 101), the exempt-HTTP count 100 -> 101.
    // 285 since the hook's report door (Overlord W1 door process B1), in `continuity/routes.ts`: `POST /api/sessions/:id/report`, one
    // box-token machine lane IN EXEMPT: the HTTP half 281 -> 282, the gated count stays 180, the exempt-HTTP count 101 -> 102.
    // 286 since `GET /api/docs/:project/range` (X2 P1.3, the range read in frames), merged after the report door: session-gated
    // and NOT EXEMPT, no box token: the HTTP half 282 -> 283, the gated count 180 -> 181, the exempt-HTTP count stays 102.
    // 289 since the per-team migration (Linear hierarchy wave 7, D-8186): `POST /api/teams/:team/plan/map` (`plan map-propose`) in
    // `coord/planRoutes.ts`, a box-token machine lane IN EXEMPT like its plan siblings, and `POST /api/projects/:project/hierarchy/migrate`
    // and `GET /api/migrations/:id` in `coord/hierarchyRoutes.ts`, session-gated and NOT EXEMPT, no box token: the HTTP half 283 -> 286,
    // the gated count 181 -> 183, the exempt-HTTP count 102 -> 103.
    // 290 since D-8808's `POST /api/linking/suggest` (`linking/routes.ts`), a box-token machine lane IN EXEMPT beside `GET /api/linking`: the
    // HTTP half 286 -> 287, the gated count stays 183 (287 - 104), the exempt-HTTP count 103 -> 104.
    // 291 since D-8809's `POST /api/linking/confirm` (`linking/routes.ts`), the Overlord's confirm, a box-token machine lane IN EXEMPT beside
    // the suggest door: the HTTP half 287 -> 288, the gated count stays 183 (288 - 105), the exempt-HTTP count 104 -> 105.
    // 294 since the unattended quiz (run 3212), in `continuity/quizRoutes.ts`: `POST /api/continuity/quiz-runs/:id/confirm`,
    // `POST /api/continuity/quiz-status` and `POST /api/continuity/quiz-baseline/live`, three box-token machine lanes IN EXEMPT:
    // the HTTP half 288 -> 291, the gated count stays 183 (291 - 108), the exempt-HTTP count 105 -> 108.
    // 295 since review 3232's withdraw door, `POST /api/continuity/quiz-runs/:id/withdraw`, session-gated (the account gate,
    // no step-up) and NOT EXEMPT: the HTTP half 291 -> 292, the gated count 183 -> 184, the exempt-HTTP count stays 108.
    // 297 since Confirm the restore (Overlord W1, authority journal C), in `coord/overlordRoutes.ts`: `GET /api/overlord/restore`
    // and `POST /api/overlord/restore/confirm`, each session-gated (the account gate, the door with a step-up) and NOT EXEMPT: the
    // HTTP half 292 -> 294, the gated count 184 -> 186, the exempt-HTTP count stays 108.
    // 299 since the one-time pass's door (session helpers S2, D-8874), in `coord/delegationBackfillRoutes.ts`, a routes file of its own:
    // `GET` and `POST /api/coord/delegation-backfill`, both session-gated and NOT EXEMPT, no box token: the HTTP half 294 -> 296, the
    // gated count 186 -> 188, the exempt-HTTP count stays 108.
    // 301 since `GET`/`POST /api/coord/coordinator-advisor` (the coordinator advisor, D-8967), session-gated and NOT EXEMPT, no box
    // token: the HTTP half 296 -> 298, the gated count 188 -> 190, the exempt-HTTP count stays 108.
    // 304 since the Overlord's inbox doors (Overlord W1, inbox piece), in `coord/overlordInboxRoutes.ts`, a routes file of its own:
    // `GET /api/overlord/inbox`, `GET /api/overlord/messages/:id` and `POST /api/overlord/messages/:id/acknowledge`, three box-token
    // machine lanes IN EXEMPT: the HTTP half 298 -> 301, the gated count stays 190 (301 - 111), the exempt-HTTP count 108 -> 111.
    // 305 with the draft-review read door (X3 R1), in `review/routes.ts`: class 9, not a box-token lane. The HTTP half 301 -> 302,
    // the gated count stays 190 (302 - 112), the exempt-HTTP count 111 -> 112.
    // 306 with the Overlord's history door (Overlord W1, PR B1), in `coord/overlordHistoryRoutes.ts`, a routes file of its own:
    // `POST /api/overlord/history`, one box-token machine lane IN EXEMPT: the HTTP half 302 -> 303, the gated count stays 190
    // (303 - 113), the exempt-HTTP count 112 -> 113.
    expect(scanRoutes('coord/overlordHistoryRoutes.ts').length).toBe(1);
    // 307 since the runway read, `GET /api/pools/runway`, session-gated and NOT EXEMPT, no box token:
    // the HTTP half 303 -> 304, the gated count 190 -> 191, the exempt-HTTP count stays 113.
    // 309 since Rebind and Restart the Overlord (Overlord W1 designation B), in `coord/overlordRoutes.ts`: `POST /api/overlord/rebind`
    // and `POST /api/overlord/restart`, each session-gated (the account gate, Rebind with a step-up) and NOT EXEMPT, no box token:
    // the HTTP half 304 -> 306, the gated count 191 -> 193, the exempt-HTTP count stays 113.
    // 310 since the authority witness door, `POST /api/overlord/witness` in `coord/overlordRoutes.ts`, session-gated with no step-up
    // and NOT EXEMPT (in FLAG_AWARE): the HTTP half 306 -> 307, the gated count 193 -> 194, the exempt-HTTP count stays 113.
    expect(scanRoutes('poolRunwayRoute.ts').length).toBe(1);
    // 316 since programme lifecycle W2's six in `coord/ledgersRoutes.ts` (three operator doors, session-gated and NOT EXEMPT; the
    // end proposal and the two session-or-token reads IN EXEMPT): the HTTP half 307 -> 313, the gated count 194 -> 197 (313 - 116),
    // the exempt-HTTP count 113 -> 116.
    // 323 with the seven outside-folder doors (X2 P2.3), in `docs/routes.ts`, session-gated and NOT EXEMPT, no box token: the
    // HTTP half 313 -> 320, the gated count 197 -> 204, the exempt-HTTP count stays 116.
    // 324 since programme lifecycle W3's backfill door in `coord/ledgersRoutes.ts`, session-gated and NOT EXEMPT: the HTTP half
    // 320 -> 321, the gated count 204 -> 205 (321 - 116), the exempt-HTTP count stays 116.
    // 326 since landing order wave 5j-b (2026-11-25, D-9049): the operator's pause and withdraw doors in `coord/routes.ts`,
    // session-gated and NOT EXEMPT, no box token: the HTTP half 321 -> 323, the gated count 205 -> 207, the exempt-HTTP count stays 116.
    // 329 with the review page's three routes (X3 R2), in `review/routes.ts`: `GET /review` EXEMPT as class 9, `GET /review.html`
    // and `GET /review/` gated 404s. The HTTP half 323 -> 326, the gated count 207 -> 209, the exempt-HTTP count 116 -> 117.
    expect(scanRoutes('review/routes.ts').map(key)).toEqual(['POST /api/review/open', 'GET /review', 'GET /review.html', 'GET /review/']);
    // 331 with both Docs settings doors (X2 P4.3): session-gated and NOT EXEMPT, no box token. The HTTP half
    // 326 -> 328, gated 209 -> 211 (328 - 117); the exempt-HTTP count stays 117.
    // 332 since the Overlord's readiness read, `GET /api/overlord/readiness` in `coord/overlordRoutes.ts`, session-gated and NOT
    // EXEMPT, no box token: the HTTP half 328 -> 329, the gated count 211 -> 212 (329 - 117), the exempt-HTTP count stays 117.
    // 334 with sequence C's two reads: `GET /api/overlord/sequence`, the Overlord's cursor read, in `coord/overlordSequenceRoutes.ts`,
    // a routes file of its own, one box-token machine lane IN EXEMPT; and `GET /api/overlord/invariants`, the operator's read of the
    // invariant monitor in `coord/overlordRoutes.ts`, session-gated and NOT EXEMPT, no box token. The HTTP half 329 -> 331, the
    // gated count 212 -> 213 (331 - 118), the exempt-HTTP count 117 -> 118.
    // 336 since the account holds' two doors (Overlord W1 renewal readings H), in `continuity/routes.ts`: `GET
    // /api/continuity/account-holds` and `POST /api/continuity/account-holds/:lane/clear`, session-gated and NOT EXEMPT, no box
    // token: the HTTP half 331 -> 333, the gated count 213 -> 215 (333 - 118), the exempt-HTTP count stays 118.
    // 341 with the artifact tier's five console doors (X5 A2.3), in `docs/routes.ts`: session-gated and NOT EXEMPT, no box token.
    // The HTTP half 333 -> 338, the gated count 215 -> 220 (338 - 118), the exempt-HTTP count stays 118.
    expect(scanRoutes('coord/overlordSequenceRoutes.ts').length).toBe(1);
    // 342 with board B2's read: `GET /api/overlord/board`, the Overlord's board, in `coord/overlordBoardRoutes.ts`, a routes file of
    // its own, one box-token machine lane IN EXEMPT. The HTTP half 338 -> 339, the gated count stays 220 (339 - 119), the
    // exempt-HTTP count 118 -> 119.
    // 343 with the box frames read (Desktop polish wave 187): `GET /api/testbox/frames` in `testboxFramesRoutes.ts`, a routes
    // file of its own, a box-token machine lane IN EXEMPT (a session or the box token). The HTTP half 339 -> 340, the gated
    // count stays 220 (340 - 120), the exempt-HTTP count 119 -> 120.
    // 345 with the chat's two reads (Overlord W1 chat), `GET /api/overlord/chat` and `GET /api/overlord/chat/earlier`, in
    // `coord/overlordRoutes.ts`: session-gated and NOT EXEMPT, no box token. The HTTP half 340 -> 342, the gated count 220 -> 222
    // (342 - 120), the exempt-HTTP count stays 120.
    // 347 with the label card doors (Overlord W2 label queue), `GET /api/labels` and `POST /api/labels/:id`, in
    // `coord/labelCardRoutes.ts`, a routes file of its own: session-gated and NOT EXEMPT, behind the account gate, no box token.
    // The HTTP half 342 -> 344, the gated count 222 -> 224 (344 - 120), the exempt-HTTP count stays 120.
    // 348 with overlaps B's ruling door (Overlord W2), `POST /api/programme-pairs/rule` in `coord/ledgersRoutes.ts`,
    // session-gated and NOT EXEMPT, no box token: the HTTP half 344 -> 345, the gated count 224 -> 225 (345 - 120), the
    // exempt-HTTP count stays 120.
    // 349 with the act journal's head read (Overlord W2, act journal A), `GET /api/overlord/act-head` in `coord/overlordRoutes.ts`:
    // session-gated and NOT EXEMPT, no box token. The HTTP half 345 -> 346, the gated count 225 -> 226 (346 - 120), the exempt-HTTP
    // count stays 120.
    // 353 with the coordinator's request doors (Overlord W2 coordinator doors), `POST /api/requests/:id/ack`, `/decline`, `/blocked`
    // and `/failed`, in `coord/requestRoutes.ts`, a routes file of its own: four box-token machine lanes IN EXEMPT. The HTTP half
    // 346 -> 350, the gated count stays 226 (350 - 124), the exempt-HTTP count 120 -> 124.
    expect(scanRoutes('coord/overlordBoardRoutes.ts').length).toBe(1);
    expect(scanRoutes('testboxFramesRoutes.ts').length).toBe(1);
    // 355 with the act read and its Seen door (Overlord W2 act reads A), `GET /api/acts` (a box-token lane IN EXEMPT, the goals
    // read's shape) and `POST /api/acts/:id/seen` (session-gated, NOT EXEMPT, behind the account gate, no box token), in
    // `coord/overlordActRoutes.ts`, a routes file of its own: the HTTP half 350 -> 352, the gated count 226 -> 227, the
    // exempt-HTTP count 124 -> 125.
    // 361 with Kit's six routes, session-gated and NOT EXEMPT; its writes also ask the account gate. The HTTP half
    // 352 -> 358, the gated count 227 -> 233 (358 - 125), the exempt-HTTP count stays 125.
    expect(scanRoutes('coord/labelCardRoutes.ts').length).toBe(2);
    expect(scanRoutes('coord/overlordActRoutes.ts').length).toBe(2);
    expect(scanRoutes('kit/routes.ts').length).toBe(7);
    // 368 with the Flows doors (flows design 2026-11-19 §8), in `flows/routes.ts`, a routes file of its own: `GET /api/flows`,
    // `GET /api/flows/:id`, `GET /api/flows/:id/versions/:version`, `POST /api/flows`, `PUT /api/flows/:id/draft`,
    // `POST /api/flows/:id/publish` and `DELETE /api/flows/:id`, each session-gated and NOT EXEMPT, no box token: the HTTP half
    // 358 -> 365, the gated count 233 -> 240 (365 - 125), the exempt-HTTP count stays 125.
    // 369 with the automatic-ticket setting's door (D-9205), `POST /api/hierarchy/auto-tickets` in `coord/hierarchyRoutes.ts`,
    // session-gated and NOT EXEMPT, no box token: the HTTP half 365 -> 366, the gated count 240 -> 241, the exempt-HTTP count stays 125.
    // 370 with Flows wave 2's `PUT /api/flows/default` (the flow new programmes pin), in `flows/routes.ts`, session-gated,
    // NOT EXEMPT, no box token: the HTTP half 366 -> 367, the gated count 241 -> 242 (367 - 125), the exempt-HTTP count stays 125.
    // 371 with the comment destination read (spec 2026-11-30, SC1), `GET /api/doc-comments/destination` in
    // `coord/docCommentsRoutes.ts`, a routes file of its own: session-gated and NOT EXEMPT, behind the account gate, no box token
    // (so in FLAG_AWARE): the HTTP half 367 -> 368, the gated count 242 -> 243 (368 - 125), the exempt-HTTP count stays 125.
    // 372 with Flows wave 3a's `GET /api/flows/:id/programmes` (the programmes on a flow and where each one is), in
    // `flows/routes.ts`, session-gated, NOT EXEMPT, no box token: the HTTP half 368 -> 369, the gated count 243 -> 244
    // (369 - 125), the exempt-HTTP count stays 125.
    expect(scanRoutes('flows/routes.ts').length).toBe(9);
    // 374 with the comment send and the console's list (spec 2026-11-30, SC2), `POST /api/doc-comments` and
    // `GET /api/doc-comments` in `coord/docCommentsRoutes.ts`, session-gated and NOT EXEMPT, behind the account gate, no box
    // token (both in FLAG_AWARE): the HTTP half 369 -> 371, the gated count 244 -> 246 (371 - 125), the exempt-HTTP count stays 125.
    // 375 with Flows wave 3b's `POST /api/coord/programmes/:slug/flow-outcome` (a coordinator's flow outcome, recorded in
    // shadow), in `flows/outcomeRoute.ts`, a routes file of its own: a box-token machine lane IN EXEMPT: the HTTP half
    // 371 -> 372, the gated count stays 246 (372 - 126), the exempt-HTTP count 125 -> 126.
    // 379 with the coordinator's side (spec 2026-11-30, SC3): Notify, `POST /api/doc-comments/:id/renotify` in
    // `coord/docCommentsRoutes.ts`, session-gated and NOT EXEMPT, behind the account gate, no box token (in FLAG_AWARE); and the
    // coordinator's three doors, `GET /api/programmes/:slug/doc-comments`, `POST /api/doc-comments/:id/read` and
    // `POST /api/doc-comments/:id/answer` in `coord/docCommentsCoordRoutes.ts`, a routes file of its own: box-token machine
    // lanes IN EXEMPT. The HTTP half 372 -> 376, the gated count 246 -> 247 (376 - 129), the exempt-HTTP count 126 -> 129.
    // 380 with Kit W3 PR B's `GET /api/kit/route` (the hand run's kit, `ccrc run`'s one read), in `kit/routes.ts`: a box-token
    // read, EXEMPT: the HTTP half 376 -> 377, the gated count stays 247 (377 - 130), the exempt-HTTP count 129 -> 130.
    // 382 with the credential gateway (Kit W4): `POST /api/gateway/tools` and `POST /api/gateway/call` in
    // `kit/gatewayRoutes.ts`, a routes file of its own: box-token lanes IN EXEMPT. The HTTP half 377 -> 379, the gated count
    // stays 247 (379 - 132), the exempt-HTTP count 130 -> 132.
    // 383 with the where read (W88 B4), `GET /api/docs/:project/where` in `docs/routes.ts`, session-gated and NOT EXEMPT, no box
    // token: the HTTP half 379 -> 380, the gated count 247 -> 248 (380 - 132), the exempt-HTTP count stays 132.
    expect(scanRoutes('kit/gatewayRoutes.ts').length).toBe(2);
    expect(scanRoutes('flows/outcomeRoute.ts').length).toBe(1);
    expect(scanRoutes('coord/docCommentsRoutes.ts').length).toBe(4);
    expect(scanRoutes('coord/docCommentsCoordRoutes.ts').length).toBe(3);
    // 389 with the console sign-in doors (Kit W5): `GET /api/kit/services`, `POST /api/kit/services/:service/sign-in`,
    // `GET /api/kit/oauth/callback`, `POST /api/kit/services/:service/sign-in/code`, `POST /api/kit/services/:service/check`
    // and `POST /api/kit/services/:service/sign-out` in `kit/oauthRoutes.ts`, a routes file of its own: session-gated and NOT
    // EXEMPT, behind the account gate, no box token (five in FLAG_AWARE: the callback answers its 303 dark too, final review
    // M8). The HTTP half 380 -> 386, the gated count
    // 248 -> 254 (386 - 132), the exempt-HTTP count stays 132.
    expect(scanRoutes('kit/oauthRoutes.ts').length).toBe(6);
    // 394 with the Overlord's reader doors (W2r PR 1, C94): `POST /api/overlord/docs`, `GET /api/overlord/items/:id`,
    // `GET /api/overlord/programmes/:slug/story`, `GET /api/overlord/landing` and `GET /api/overlord/feed` in
    // `coord/overlordReaderRoutes.ts`, a routes file of its own: five box-token machine lanes IN EXEMPT. The HTTP half 386 -> 391,
    // the gated count stays 254 (391 - 137), the exempt-HTTP count 132 -> 137.
    expect(scanRoutes('coord/overlordReaderRoutes.ts').length).toBe(5);
    // 395 with the start consent's door (auto-start PR 1): `POST /api/overlord/auto-start` in `coord/overlordRoutes.ts`,
    // session-gated and NOT EXEMPT, behind the account gate (a step-up for `on`), no box token, in FLAG_AWARE (it answers
    // `auth-off` dark). The HTTP half 391 -> 392, the gated count 254 -> 255 (392 - 137), the exempt-HTTP count stays 137.
    // 396 with the Docs reader's programme read (W96): `GET /api/docs/:project/programme` in `docs/routes.ts`, session-gated
    // and NOT EXEMPT, no box token. The HTTP half 392 -> 393, the gated count 255 -> 256 (393 - 137), the exempt-HTTP count
    // stays 137.
    // 397 with the name pool's doors (delegated rulings PR 13): `GET /api/overlord/name-pool/:askId` and
    // `POST /api/overlord/name-pool` in `coord/overlordNamePoolRoutes.ts`, a routes file of its own: two box-token machine lanes
    // IN EXEMPT. The HTTP half 392 -> 394, the gated count stays 255 (394 - 139), the exempt-HTTP count 137 -> 139.
    // 398 with both: the HTTP half 395, the gated count 256 (395 - 139), the exempt-HTTP count 139.
    expect(scanRoutes('coord/overlordNamePoolRoutes.ts').length).toBe(2);
    // 406 with page memory's eight doors (Docs interactive pages M1.4): `GET` and `PUT /api/docs-page-memory`, their folder
    // twins, the two revision reads, the list and the clear, in `coord/pageMemoryRoutes.ts`, a routes file of its own,
    // registered inside the docs plugin's scope: session-gated and NOT EXEMPT, no box token, not FLAG_AWARE (with no marker
    // header they answer 403 `foreign-request` dark and armed-with-a-session alike). The HTTP half 395 -> 403, the gated
    // count 256 -> 264 (403 - 139), the exempt-HTTP count stays 139.
    expect(scanRoutes('coord/pageMemoryRoutes.ts').length).toBe(8);
    // 407 with the research ask door (Overlord W2r PR 3), one box-token lane IN EXEMPT. The HTTP half 403 -> 404,
    // the gated count stays 264 (404 - 140), the exempt-HTTP count 139 -> 140.
    expect(scanRoutes('coord/overlordResearchRoutes.ts').length).toBe(1);
    // 409 with the work state's two doors (collaboration section 3): `POST` and `GET /api/sessions/:id/work-state` in
    // `continuity/workStateRoutes.ts`, a routes file of its own: a box-token lane and an exempt-but-authenticated read, both IN
    // EXEMPT. The HTTP half 404 -> 406, the gated count stays 264 (406 - 142), the exempt-HTTP count 140 -> 142.
    expect(scanRoutes('continuity/workStateRoutes.ts').length).toBe(2);
    // 410 with the first-run read (effortless install wave 10), `GET /api/setup` in `setup/routes.ts`, a routes file of its
    // own, registered in local mode only: session-gated and NOT EXEMPT, no box token. The HTTP half 406 -> 407, the gated
    // count 264 -> 265 (407 - 142), the exempt-HTTP count stays 142.
    expect(scanRoutes('setup/routes.ts').length).toBe(1);
    // 414 with the programme limits' doors (spec 2026-12-07) in `coord/programmeLimitsRoutes.ts`, a routes file of its own:
    // three session-gated and NOT EXEMPT, no box token, and the limits read IN EXEMPT. The HTTP half 407 -> 411, the gated
    // count 265 -> 268 (411 - 143), the exempt-HTTP count 142 -> 143.
    expect(scanRoutes('coord/programmeLimitsRoutes.ts').length).toBe(4);
    expect(ROUTES.length).toBe(414);
    expect(scanRoutes('laneModelsRoutes.ts').length).toBe(1);
    expect(scanRoutes('coord/delegationBackfillRoutes.ts').length).toBe(2);
    expect(scanRoutes('coord/approvalCensusRoutes.ts').length).toBe(1);
    expect(scanRoutes('testboxAdmin.ts').length).toBe(2);
    // …and the three partitions add up: the websockets plus the HTTP half.
    expect(ROUTES.filter(isWs).length + ROUTES.filter((r) => !isWs(r)).length).toBe(ROUTES.length);
    // DERIVED, not the literal 68 (D-1242's family, extended — F7). `WS_ROUTES`
    // is declared with exactly its three members and the sweep test below proves
    // each was FOUND, so this equality says "the HTTP half is everything that is
    // not one of those sockets" — which is what the literal stood in for.
    //
    // THE FLOOR STAYS, and it is not decoration: the derived form is an identity
    // that a collapsed `ROUTES` satisfies at 0 = 0, which is the one thing the
    // literal could never do. `httpCount > 50` in the D-1223 block below asserts
    // the same floor from the other end; this one keeps it local to the
    // assertion it protects.
    expect(ROUTES.filter((r) => !isWs(r)).length).toBeGreaterThan(50);
    expect(ROUTES.filter((r) => !isWs(r)).length).toBe(ROUTES.length - WS_ROUTES.length);
  });

  it('found the specific registrations this file reasons about', () => {
    const keys = ROUTES.map(key);
    for (const k of [
      'GET /health', 'POST /api/notify', 'POST /api/mail', 'GET /api/mail/:id',
      'POST /api/runs', 'GET /api/runs', 'GET /api/feed', 'POST /api/coord/pause',
      'POST /api/coord/reclaim-pause',
      'GET /api/coord/stall-watch', 'POST /api/coord/stall-watch',
      'GET /api/coord/collect-lane', 'POST /api/coord/collect-lane',
      'GET /api/coord/shadow-journal',
      'GET /api/coord/dispatch-abandon', 'POST /api/coord/dispatch-abandon',
      'GET /api/coord/scope-sweep', 'POST /api/coord/scope-sweep',
      'GET /api/coord/delegation-adopt', 'POST /api/coord/delegation-adopt',
      'GET /api/coord/run-close', 'POST /api/coord/run-close',
      'POST /api/sessions/:id/prompt', 'GET /ws/fleet', 'GET /ws/pty/:id',
      'POST /api/auth/login', 'POST /api/auth/logout', 'GET /api/auth/status',
      // Task 8's four, which split TWO ways under the gate: the register pair is
      // gated (enrolling requires already being in), the assert pair is exempt
      // (it IS the door). A scanner that missed either would leave the sweep
      // blind to exactly that distinction.
      'POST /api/auth/passkey/register/start', 'POST /api/auth/passkey/register/finish',
      'POST /api/auth/passkey/assert/start', 'POST /api/auth/passkey/assert/finish',
      // Revocation (MF-2). `DELETE` is the first non-GET/POST verb on this
      // server, which is exactly why `scanRoutes`' regex has always matched all
      // five shorthands rather than the two in use.
      'GET /api/auth/passkeys', 'DELETE /api/auth/passkey/:id',
      // The third file's five (update-management W2): a scanner that stopped
      // reading `update/routes.ts` would lose all of them at once.
      'GET /api/updates', 'POST /api/updates/intent', 'POST /api/updates/refresh',
      'POST /api/updates/ack', 'GET /api/updates/intent/:nodeId',
      // …and wave 5's two moves, which the same lost-file failure would drop with them.
      'POST /api/updates/apply', 'POST /api/updates/rollback',
      // …and the fourth file's two (box-token lifecycle), lost together if `token/routes.ts` stopped being read.
      'POST /api/token/claim', 'POST /api/token/rotate',
      // The fifth file's four (the native Docs reader's W3): a scanner that stopped
      // reading `docs/routes.ts` would lose all of them at once, the refresh POST too.
      'GET /api/docs/projects', 'GET /api/docs/:project/tree', 'GET /api/docs/:project/file',
      'POST /api/docs/:project/refresh',
      'GET /api/docs/:project/history',
      'GET /api/docs/:project/where',
      'GET /api/docs/:project/programme',
      'GET /api/docs/:project/range',
      'GET /api/docs/settings', 'PUT /api/docs/settings',
      // The sixth file's one (named workspaces S4): a scanner that stopped reading `linear/routes.ts` would lose it.
      'GET /api/linear/resolve',
      // …and its four Settings routes for workspace keys (#1444, plan task LK11), lost with it.
      'GET /api/linear/workspaces', 'POST /api/linear/workspaces', 'POST /api/linear/workspaces/:id/check',
      'DELETE /api/linear/workspaces/:id',
      // The eighth file's thirteen (the Linear proxy, #1444): lost together if `linear/proxyRoutes.ts` stopped being read.
      'GET /api/linear/proxy/workspaces', 'GET /api/linear/proxy/teams', 'GET /api/linear/proxy/issues/:id',
      'POST /api/linear/proxy/search', 'GET /api/linear/proxy/issues/:id/comments', 'GET /api/linear/proxy/statuses',
      'GET /api/linear/proxy/projects', 'GET /api/linear/proxy/labels', 'GET /api/linear/proxy/users',
      'POST /api/linear/proxy/issues', 'POST /api/linear/proxy/issues/:id', 'POST /api/linear/proxy/issues/:id/comments',
      'POST /api/linear/proxy/issues/:id/links',
      // The ninth file's nine (programme ledgers PL3): a scanner that stopped reading `coord/ledgersRoutes.ts` would lose them all.
      'POST /api/programmes/:slug/items', 'GET /api/programmes/:slug/items', 'POST /api/items/:id/confirm',
      'POST /api/items/:id/return', 'POST /api/items/:id/withdraw', 'POST /api/items/:id/blocking',
      'POST /api/programmes/:slug/spec', 'POST /api/programmes/:slug/modifications',
      'POST /api/programmes/:slug/modifications/merged',
      // The eleventh file's one (the coordinator call record, D-8126): lost if `coord/coordCallsRoute.ts` stopped being read.
      'POST /api/coord/programmes/:slug/calls',
      // The twenty-first file's one (the remaining-work door, Overlord W2): lost if `coord/programmeRemainingRoute.ts` stopped being read.
      'POST /api/coord/programmes/:slug/remaining',
      // The thirty-sixth file's four (the coordinator's request doors, Overlord W2): lost if `coord/requestRoutes.ts` stopped being read.
      'POST /api/requests/:id/ack', 'POST /api/requests/:id/decline', 'POST /api/requests/:id/blocked', 'POST /api/requests/:id/failed',
      // The tenth file's five (the reader lab's door): a scanner that stopped reading `readerLab/routes.ts` would lose them all.
      'POST /api/reader-lab/runs', 'GET /api/reader-lab/runs/:nonce', 'POST /api/reader-lab/runs/:nonce/close',
      'GET /api/reader-lab/probe/:nonce/:name', 'POST /api/reader-lab/probe/:nonce/:name',
      // The face door's two (the Overlord face plan, Task 6): a scanner that stopped reading `face/routes.ts` would lose both.
      'GET /api/face', 'POST /api/face',
      // The response doors (Overlord W1 responses A and B): lost if `responses/routes.ts` stopped being read.
      'POST /api/responses/receipts', 'POST /api/responses/:id/handled', 'GET /api/responses', 'GET /api/responses/retention',
      'POST /api/responses/retention',
      // The replay quiz's two (Overlord W1a quiz record): lost if `continuity/quizRoutes.ts` stopped being read.
      'POST /api/continuity/quiz-runs', 'POST /api/continuity/quiz-runs/:id/rule',
      // …and run 3212's two (the unattended confirmation and the coordinator's Live).
      'POST /api/continuity/quiz-runs/:id/confirm', 'POST /api/continuity/quiz-baseline/live', 'POST /api/continuity/quiz-status',
      // …and review 3232's withdraw.
      'POST /api/continuity/quiz-runs/:id/withdraw',
      // Kit's six, lost together if the sweep stopped reading its routes file.
      'GET /api/kit', 'GET /api/kit/drift', 'GET /api/kit/seed',
      'POST /api/kit/seed', 'PUT /api/kit/layers/:scope/:key', 'PUT /api/kit/sources/:name',
      // …and Kit W3 PR B's box-token read.
      'GET /api/kit/route',
      // The credential gateway's two (Kit W4), lost together if the sweep stopped reading `kit/gatewayRoutes.ts`.
      'POST /api/gateway/tools', 'POST /api/gateway/call',
    ]) expect(keys, `${k} was not found by the scanner`).toContain(k);
    // Both a GET and a POST on the same path, which is the case a path-only
    // exempt table would get wrong (the POST is a box-token machine lane, the
    // GET is the PWA's read).
    expect(keys.filter((k) => k.endsWith(' /api/runs')).sort()).toEqual(['GET /api/runs', 'POST /api/runs']);
  });

  it('sweeps all three websockets, and finds them registered', () => {
    const keys = ROUTES.map(key);
    for (const w of WS_ROUTES) expect(keys).toContain(`GET ${w}`);
    // DERIVED, not the literal 3 (D-1242's family): `WS_ROUTES` is declared three
    // lines from here with exactly these members, and this file already writes
    // `WS_ROUTES.length` elsewhere. Paired with the loop above — which proves
    // every member was actually FOUND in the scan — the equality says the scan
    // sees those sockets and no others, which is what the literal was standing in
    // for. It was the one avoidable member of this file's six hand-kept cardinals.
    expect(ROUTES.filter(isWs)).toHaveLength(WS_ROUTES.length);
  });
});

// ── the scanner, measured against reality ────────────────────────────────

/**
 * Every route Fastify itself says it has, reconstructed from `printRoutes`.
 *
 * WHY THIS EXISTS (review R4): the exact counts above catch a scanner that
 * NARROWS on the two files it reads, but they are blind to the opposite failure —
 * a route registered in a syntax the regex at the top of this file never matches
 * (`app.route({…})`, a template-literal path, a third source file, a plugin's own
 * routes). Such a route never enters the count, every number stays green, and it
 * is SILENTLY UNGATED. Counting is not measuring; the whole sweep's authority
 * rests on the scanner being complete, and until now that was assumed.
 *
 * `printRoutes` prints a radix TREE, so a node carries only the segment its
 * parent does not — `/api/sessions` → `/:id/pr` → `ompt` is
 * `/api/sessions/:id/prompt`. Depth comes from the indent (four columns a level)
 * and the full path is the stack joined, which is why this walks rather than
 * greps. `HEAD` rows are dropped: Fastify auto-exposes one per GET route and
 * `exemptKey` normalises them onto their GET.
 */
function realRouteTable(app: FastifyInstance): Set<string> {
  const out = new Set<string>();
  const stack: string[] = [];
  let matched = 0;
  for (const line of app.printRoutes({ commonPrefix: false }).split('\n')) {
    const m = /^([│\s]*)[├└]──\s(\S*)\s\(([^)]+)\)\s*$/.exec(line);
    if (line.trim() === '') continue;
    // A line the parser cannot read is a BROKEN PARSER, not a route to skip —
    // and a silently skipped line is how this guard would come to certify a table
    // it never saw. It is recorded as a pseudo-route so the assertion names it.
    if (!m) { out.add(`UNPARSED ${line}`); continue; }
    matched++;
    const depth = m[1]!.length / 4;
    stack.length = depth;
    stack[depth] = m[2]!;
    // The root wildcard prints as `*`; it is registered as `/*`.
    const full = stack.slice(0, depth + 1).join('') || '/';
    for (const method of m[3]!.split(',')) {
      const verb = method.trim();
      if (verb === 'HEAD') continue;
      out.add(`${verb} ${full === '*' ? '/*' : full}`);
    }
  }
  if (matched === 0) out.add('UNPARSED the whole tree — printRoutes changed shape');
  return out;
}

describe('the scanner is COMPLETE — measured against Fastify\'s own route table', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('every route the server really registers was found by the source scan', async () => {
    const w = await openApp(); app = w.app;
    const real = realRouteTable(app);
    const scanned = new Set(ROUTES.map(key));
    // The only registrations that legitimately do NOT appear in either source
    // file, named with their origin. `@fastify/static`'s wildcard is the whole
    // list — and it is already an EXEMPT entry with its own stated reason.
    const FROM_A_PLUGIN = new Set(['GET /*']);
    const unscanned = [...real].filter((r) => !scanned.has(r) && !FROM_A_PLUGIN.has(r)).sort();
    expect(unscanned,
      'routes the server serves that the sweep never sees — each one is silently UNGATED').toEqual([]);
  });

  it('…and in the other direction: nothing the scan found is a phantom', async () => {
    const w = await openApp(); app = w.app;
    const real = realRouteTable(app);
    const missing = ROUTES.map(key).filter((k) => !real.has(k)).sort();
    expect(missing, 'the scan invented routes this server does not register').toEqual([]);
  });

  it('the table parser is looking at something — guards the guard', async () => {
    // If `printRoutes` ever changes shape, both assertions above would pass
    // vacuously on an empty set. This fails first and specifically.
    const w = await openApp(); app = w.app;
    const real = realRouteTable(app);
    expect([...real].filter((r) => r.startsWith('UNPARSED'))).toEqual([]);
    // 414 scanned + the static wildcard when the bundle is built.
    // (59 stood here across several waves; the account-pools merge is where
    // it was finally re-measured, not where it went stale.)
    expect(real.size).toBe(ROUTES.length + (HAS_PWA ? 1 : 0));
    // And the reconstruction really joins the tree back up, rather than reading
    // leaf segments: these two only exist if the depth walk works.
    expect(real.has('GET /api/fleet/health')).toBe(true);
    expect(real.has('POST /api/sessions/:id/prompt')).toBe(true);
  });
});

// ── EXEMPT, in both directions ───────────────────────────────────────────

describe('EXEMPT is complete in both directions', () => {
  it('admits the capability read without a session under the armed gate', () => {
    const decision = authVerdict({ method: 'POST', routeOptions: { url: '/api/review/open' }, headers: {} },
      { enabled: true, secret: SECRET_UNREAD, store: new SessionStore(path.join(mkTmp('review-gate-'), 'sessions')) }, 0);
    expect(decision).toEqual({ allow: true, verdict: 'ok', reason: 'exempt', device: null });
  });

  it('documents nine exemption classes', () => {
    const source = readFileSync(path.join(srcRoot, 'auth/gate.ts'), 'utf8');
    expect(source).toContain('THE NINE REASONS, and there are only nine:');
  });

  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('every EXEMPT entry names a route this server really registers — no dead entries', async () => {
    const w = await openApp(); app = w.app;
    const dead: string[] = [];
    for (const k of EXEMPT.keys()) {
      const [method, url] = [k.slice(0, k.indexOf(' ')), k.slice(k.indexOf(' ') + 1)];
      // `GET /*` is @fastify/static's wildcard, registered only when the bundle
      // has been built into `server/dist-pwa/`. On a checkout without one the
      // entry is DORMANT, not dead — and the branch says so rather than being
      // quietly skipped.
      if (url === '/*' && !HAS_PWA) continue;
      if (!app.hasRoute({ method: method as 'GET', url })) dead.push(k);
    }
    expect(dead, 'EXEMPT names routes that do not exist').toEqual([]);
  });

  it('every EXEMPT entry states its reason, in the source', () => {
    // An exemption is a hole with an argument attached. A later edit that adds
    // one must have to write the argument, not merely add a line.
    for (const [k, reason] of EXEMPT) {
      expect(reason, `${k} carries no reason`).toBeTruthy();
      expect(reason.length, `${k}'s reason is too short to be one`).toBeGreaterThan(40);
    }
  });

  it('exempts exactly the nine classes the plan names — nothing has crept in', () => {
    // The whole set, spelled out, so that adding an exemption is a deliberate act
    // that edits this list with a reviewer looking at it. 30 = /health + the 15
    // hard-token coordination lanes + /api/notify + login + status + the SPA shell
    // + the two halves of the passkey door + the EIGHT exempt-BUT-authenticated
    // GETs: GET /api/runs, GET /api/runs/:id/items, GET /api/runs/:id/signals,
    // GET /api/feed, GET /api/lifecycle, GET /api/peers, GET /api/claims and
    // GET /api/asks.
    // (13/FIVE/25 until the ask pre-emption lane's three routes met account
    // pools wave 3 in this merge; the ask lane's two POSTs joined the box-token
    // class and its GET joined D-149's.)
    //
    // It read 24 and enumerated 24 until F7 (D-1302), a few lines above the
    // `toEqual` below, which now lists 30 keys: the tail omitted
    // `GET /api/runs/:id/items`,
    // which IS in the exempt-but-authenticated class and is the fifth member
    // `EXEMPT_BUT_AUTHENTICATED` in box-token-census.test.ts already derives.
    // 30 since `GET /api/runs/:id/signals` (routing slice 0, Task 5) joined
    // the same class — and this sentence said 29 about a 30-key array for
    // exactly one wave, the same hand-kept-count defect one paragraph up. A
    // breakdown beside the list it describes is the one place a reader checks
    // the list against, so it being wrong is worse than it being absent.
    // 31 since `POST /api/runs/:id/route` (routing spec 2026-09-14 §5.3,
    // slice 5, Task 2) joined the plain box-token lanes.
    // 32 since `GET /api/pools/epoch` (account-pool-membership wave 1 task 7)
    // joined the exempt-but-authenticated class, the ninth member — the same
    // dual-credential shape as `GET /api/feed`: `ccd-pool-sync.timer` reads it
    // cookieless from the fleet host, the PWA reads it with a session.
    // `POST /api/pools/accounts/:id`, task 7's other new route, is
    // DELIBERATELY NOT here — same stance as `POST /api/projects/:project/pool`
    // above: session-gated when armed, no box token, fleet control rather
    // than a coordination write.
    // 33 since `GET /api/updates/intent/:nodeId` (update-management W2, design
    // 2026-09-20 §12) joined the exempt-but-authenticated class, the tenth
    // member and the `GET /api/pools/epoch` shape again: from W4 a fleet node's
    // `ccd-update-sync.timer` pulls it cookieless, the PWA reads it with a
    // session. The four other update routes are DELIBERATELY NOT here —
    // session-gated when armed, no box token at all (decision 15).
    // The Linear proxy's twelve (#1444, plan task LK9) joined the plain box-token lanes, reason 2: a fleet-host session's
    // `ccrc-api linear` verbs, no cookie jar, the token refused in each route's own onRequest whatever the flag says.
    // 34 since `POST /api/token/claim` (box-token lifecycle, spec 4.6) opened the
    // SEVENTH class: a door that authenticates by a single-use code it issued
    // itself. Its sibling `POST /api/token/rotate` is DELIBERATELY NOT here —
    // session-only, the console's "Rotate now", like every update write.
    // The reader lab's probe pair (the reader lab plan, Task 3) opened the EIGHTH class: a probe that authenticates nobody
    // and grants nothing, answering one empty 204 and counting arrivals for a run a session opened (gate.ts reason 8).
    // The three run routes beside it are DELIBERATELY NOT here: opening, reading and closing a run need a session.
    expect([...EXEMPT.keys()].sort()).toEqual([
      'GET /*',
      // Overlord W2 act reads A: the act read, a dual-credential read IN EXEMPT.
      'GET /api/acts',
      'GET /api/approvals/:id',
      'GET /api/approvals/:id/ruling',
      'GET /api/approvals/key',
      'GET /api/asks',
      'GET /api/auth/status',
      'GET /api/claims',
      'GET /api/feed',
      'GET /api/kit/route',
      'GET /api/landing',
      'GET /api/ledger',
      'GET /api/lifecycle',
      'GET /api/linear/proxy/issues/:id',
      'GET /api/linear/proxy/issues/:id/comments',
      'GET /api/linear/proxy/labels',
      'GET /api/linear/proxy/projects',
      'GET /api/linear/proxy/statuses',
      'GET /api/linear/proxy/teams',
      'GET /api/linear/proxy/users',
      'GET /api/linear/proxy/workspaces',
      'GET /api/linking',
      'GET /api/mail',
      'GET /api/mail/:id',
      'GET /api/mail/inbox',
      'GET /api/overlord/board',
      'GET /api/overlord/feed',
      'GET /api/overlord/inbox',
      'GET /api/overlord/items/:id',
      'GET /api/overlord/landing',
      'GET /api/overlord/messages/:id',
      'GET /api/overlord/name-pool/:askId',
      'GET /api/overlord/programmes/:slug/story',
      'GET /api/overlord/sequence',
      'GET /api/peers',
      'GET /api/pools/epoch',
      'GET /api/programmes/:slug/doc-comments',
      'GET /api/programmes/:slug/goals',
      'GET /api/programmes/:slug/history',
      'GET /api/programmes/:slug/items',
      'GET /api/programmes/:slug/limits',
      'GET /api/programmes/:slug/plan',
      'GET /api/reader-lab/probe/:nonce/:name',
      'GET /api/runs',
      'GET /api/runs/:id',
      'GET /api/runs/:id/items',
      'GET /api/runs/:id/record',
      'GET /api/runs/:id/signals',
      'GET /api/sessions/:id/card',
      'GET /api/sessions/:id/notes',
      'GET /api/sessions/:id/probe',
      'GET /api/sessions/:id/programme',
      'GET /api/sessions/:id/work-state',
      'GET /api/testbox',
      'GET /api/testbox/frames',
      'GET /api/timers',
      'GET /api/updates/intent/:nodeId',
      'GET /health',
      'GET /review',
      'POST /api/approvals',
      'POST /api/auth/login',
      'POST /api/auth/passkey/assert/finish',
      'POST /api/auth/passkey/assert/start',
      'POST /api/claims',
      'POST /api/claims/:id/release',
      'POST /api/continuity/quiz-baseline/live',
      'POST /api/continuity/quiz-runs',
      'POST /api/continuity/quiz-runs/:id/confirm',
      'POST /api/continuity/quiz-status',
      'POST /api/coord/programmes/:slug/calls',
      'POST /api/coord/programmes/:slug/flow-outcome',
      'POST /api/coord/programmes/:slug/remaining',
      'POST /api/coordinators/:session/intent',
      'POST /api/doc-comments/:id/answer',
      'POST /api/doc-comments/:id/read',
      // The credential gateway (Kit W4): box-token gated in each door's own onRequest, no cookie.
      'POST /api/gateway/call',
      'POST /api/gateway/tools',
      'POST /api/items/:id/blocking',
      'POST /api/items/:id/confirm',
      'POST /api/items/:id/return',
      'POST /api/items/:id/withdraw',
      'POST /api/landing/entries', 'POST /api/landing/order',
      // Delegation wave 5 PR8: a lease parent's Retain, box-token gated, cookieless through `ccrc-api` (gate.ts reason 2).
      'POST /api/leases/:lease/retain',
      'POST /api/ledger/deviations',
      'POST /api/linear/proxy/issues',
      'POST /api/linear/proxy/issues/:id',
      'POST /api/linear/proxy/issues/:id/comments',
      'POST /api/linear/proxy/issues/:id/links',
      'POST /api/linear/proxy/search',
      'POST /api/linking/confirm',
      'POST /api/linking/suggest',
      'POST /api/mail',
      'POST /api/mail/:id/ack',
      'POST /api/notify',
      'POST /api/overlord/docs',
      'POST /api/overlord/history',
      'POST /api/overlord/messages/:id/acknowledge',
      'POST /api/overlord/name-pool',
      'POST /api/overlord/research',
      'POST /api/programmes/:slug/end-proposal',
      'POST /api/programmes/:slug/items',
      'POST /api/programmes/:slug/modifications',
      'POST /api/programmes/:slug/modifications/merged',
      'POST /api/programmes/:slug/plan',
      'POST /api/programmes/:slug/plan/close',
      'POST /api/programmes/:slug/plan/epics/drop',
      'POST /api/programmes/:slug/plan/met',
      'POST /api/programmes/:slug/plan/phases/refs',
      'POST /api/programmes/:slug/plan/take',
      'POST /api/programmes/:slug/plan/tickets',
      'POST /api/programmes/:slug/plan/tickets/done',
      'POST /api/programmes/:slug/plan/tickets/move',
      'POST /api/programmes/:slug/spec',
      'POST /api/questions/:id/release',
      'POST /api/questions/:id/rule',
      'POST /api/reader-lab/probe/:nonce/:name',
      // Overlord W2 coordinator doors: the owning coordinator's four answers to a relayed request, box-token gated (gate.ts reason 2).
      'POST /api/requests/:id/ack', 'POST /api/requests/:id/blocked', 'POST /api/requests/:id/decline', 'POST /api/requests/:id/failed',
      'POST /api/review/open',
      'POST /api/runs',
      'POST /api/runs/:id/advance',
      'POST /api/runs/:id/close',
      'POST /api/runs/:id/dispatch',
      'POST /api/runs/:id/end-request',
      'POST /api/runs/:id/items',
      'POST /api/runs/:id/review-rounds',
      'POST /api/runs/:id/route',
      'POST /api/sessions/:id/act-key',
      'POST /api/sessions/:id/handover',
      'POST /api/sessions/:id/notes',
      'POST /api/sessions/:id/probe',
      'POST /api/sessions/:id/report',
      'POST /api/sessions/:id/start',
      'POST /api/sessions/:id/start/loads',
      'POST /api/sessions/:id/work-state',
      'POST /api/teams/:team/plan/map',
      'POST /api/teams/:team/plan/triage',
      'POST /api/testbox/tools-sync',
      'POST /api/timers',
      'POST /api/timers/:id/cancel',
      'POST /api/token/claim',
    ]);
    // `/api/auth/logout` is the auth route that is NOT here — logging out is
    // something only a logged-in caller can do.
    expect(EXEMPT.has('POST /api/auth/logout')).toBe(false);
    expect(EXEMPT.has('POST /api/token/rotate')).toBe(false);
    // AND THE TASK 8 SPLIT, asserted as its own clause rather than left implicit
    // in the list above: ENROLLING A KEY IS GATED. An exempt register route
    // would let anyone on the tailnet register their own authenticator and log
    // in with it forever — it is the decision that makes `attestation: 'none'`
    // safe (`webauthn.ts`), and it is one line away from being reversed by
    // someone tidying the table into a `/api/auth/passkey/*` wildcard.
    expect(EXEMPT.has('POST /api/auth/passkey/register/start')).toBe(false);
    expect(EXEMPT.has('POST /api/auth/passkey/register/finish')).toBe(false);
  });

  it('EXEMPT_BUT_AUTHENTICATED (the property sweep\'s hand-kept set) equals what gate.ts actually declares', () => {
    // Review round 1, I3+I4: `gate.ts` grew a NINTH exempt-but-authenticated
    // entry (`GET /api/pools/epoch`) and this file's own hand-kept set stayed
    // at eight — nothing pinned the two together, so the property sweep below
    // silently fell back to treating the new route as a PLAIN exempt route
    // (dark-vs-anonymous only) instead of the stronger class (anonymous MUST
    // be 401), and the session-cookie arm of its dual credential went
    // untested. Comparing SETS, not sizes: a size-only check would pass if
    // one name were swapped for another.
    expect([...EXEMPT_BUT_AUTHENTICATED].sort()).toEqual([...EXEMPT_BUT_AUTHENTICATED_DERIVED].sort());
  });

  it('the thirty-nine box-token lanes in EXEMPT are those coord routes, and one hundred and thirty with notify, pools/epoch, updates/intent, the Linear proxy, the credential gateway, the ledgers, the linking lanes, the call record, the remaining-work door, the flow outcome door, the request doors, the plan lanes, the start report, the loads report, the act-key claim, the report door, the card door, the note door, the timer doors, the probe door, the quiz record door, its confirmation, its tick report, the coordinator\'s Live, the Overlord\'s inbox doors, its history door, its cursor read, its board, its reader doors, its name pool doors, its research ask door, its act read, the section comments\' coordinator doors, the work state\'s doors and the test box\'s frames read', () => {
    // ORDER-PINNED TITLE. `box-token-census.test.ts` reads the number words in the
    // line above IN SEQUENCE — lanes first, total second — so rewording the title
    // the other way round is a red suite until that expectation moves with it
    // (D-1233). The comment you are reading is NOT scanned; only the title line is.
    //
    // The claim "they are already guarded" is checked against the source, not
    // trusted: an exemption whose stated justification is a gate the route does
    // not actually have is the worst kind of hole.
    const coord = readFileSync(path.join(srcRoot, 'coord/routes.ts'), 'utf8');
    const server = readFileSync(path.join(srcRoot, 'server.ts'), 'utf8');
    const handlers = [...coord.matchAll(/app\.(get|post)\('([^']+)'/g)]
      .map((m) => ({ k: `${m[1]!.toUpperCase()} ${m[2]!}`, at: m.index! }));
    const gated = handlers.filter(({ at }, i) => {
      const end = handlers[i + 1]?.at ?? coord.length;
      const body = coord.slice(at, end);
      return /requireMailToken\(req/.test(body) || /checkMailToken\(/.test(body);
    }).map((h) => h.k);
    // TWENTY-FIVE since `POST /api/coordinators/:session/intent` (delegation broker wave 3, Task 15) joined the plain box-token
    // lanes: a session declares its own coordinator intent through `ccrc-api`, attribution checked, never session-only.
    // TWENTY-FOUR since `POST /api/runs/:id/route` (routing spec 2026-09-14
    // §5.3, slice 5, Task 2) joined the plain box-token lanes: the
    // coordinator's door onto the escalation/demotion ladders, never a
    // session-only write.
    // TWENTY-THREE since `GET /api/runs/:id/signals` (routing slice 0, Task 5)
    // joined the same dual-credential class: the coordinator skill reads a
    // run's speed/quality signals cookieless from the fleet host, same shape
    // as `GET /api/runs` beside it.
    // TWENTY-TWO since `GET /api/feed` joined the same dual-credential class:
    // `ccrc-api feed list` reads cookieless from the fleet host while the PWA
    // reads with a session. TWENTY-ONE before that, when `GET /api/asks` (Task
    // 11, the same lane's READ side) added the inline `checkMailToken` fallback
    // the other exempt-but-authenticated GETs already carry, so this scan (which reads
    // ONLY the token check, not the credential shape around it) counts it
    // here beside them, not as a plain lane.
    // NINETEEN since `POST /api/asks/:id/release` (Task 10, the ask
    // pre-emption lane's decline route) joined the plain box-token lanes,
    // same shape as `/answer` directly above it.
    // EIGHTEEN since `GET /api/runs/:id/items` joined the
    // exempt-but-authenticated class — the coordinator reads its own wave
    // ledger cookieless from the fleet host, and must, because settling keys
    // on ids only this route publishes.
    // SEVENTEEN before that, since build 9b's claims and ledger routes: GET /api/claims
    // joined the exempt-but-authenticated class beside runs/lifecycle/peers;
    // POST /api/claims + POST /api/claims/:id/release joined the plain
    // box-token lanes (POST /api/claims/:id/break is deliberately NOT here —
    // it is UNGATED, the abandon-door shape, and not EXEMPT either); and the
    // allocator pair, POST /api/ledger/deviations + GET /api/ledger, are
    // plain box-token lanes too (requireMailToken — the fleet host is the
    // caller, with no cookie jar). The scan reads the SOURCE rather than
    // trusting the table, which is the whole point — an exemption whose
    // stated justification is a gate the route does not actually have is the
    // worst kind of hole.
    expect(gated.sort()).toEqual([
      'GET /api/approvals/:id', 'GET /api/approvals/:id/ruling', 'GET /api/approvals/key',
      'GET /api/asks', 'GET /api/claims', 'GET /api/feed', 'GET /api/landing', 'GET /api/ledger', 'GET /api/lifecycle', 'GET /api/mail',
      'GET /api/mail/:id', 'GET /api/mail/inbox', 'GET /api/peers', 'GET /api/runs', 'GET /api/runs/:id', 'GET /api/runs/:id/items', 'GET /api/runs/:id/record', 'GET /api/runs/:id/signals',
      'GET /api/testbox',
      'POST /api/approvals',
      'POST /api/claims', 'POST /api/claims/:id/release', 'POST /api/coordinators/:session/intent', 'POST /api/landing/entries',
      'POST /api/landing/order', 'POST /api/leases/:lease/retain', 'POST /api/ledger/deviations',
      'POST /api/mail', 'POST /api/mail/:id/ack',
      // W3 Q3f (D-7030): the question family's claimant pair, box-token lanes like the four doors they share cores with.
      'POST /api/questions/:id/release', 'POST /api/questions/:id/rule',
      'POST /api/runs', 'POST /api/runs/:id/advance', 'POST /api/runs/:id/close',
      'POST /api/runs/:id/dispatch', 'POST /api/runs/:id/end-request', 'POST /api/runs/:id/items', 'POST /api/runs/:id/route',
      // TB9 (D-7554): the test box's sync takes the box token as the fallback, the `GET /api/runs` shape (its read is above).
      'POST /api/testbox/tools-sync',
    ]);
    for (const k of gated) expect(EXEMPT.has(k), `${k} is box-token gated but not EXEMPT`).toBe(true);
    // …and `/api/notify`, the twenty-fourth lane, which lives in server.ts
    // (D-1242: this comment used to call it the eighteenth, double-counting
    // the coord routes' own eighteen — since corrected once already for
    // `POST /api/asks/:id/answer` joining the nineteen, again for `POST
    // /api/asks/:id/release` joining the twenty, again for `GET /api/asks`
    // joining the twenty-one, again for `GET /api/feed` joining the
    // twenty-two, again for `GET /api/runs/:id/signals` joining the
    // twenty-three, and now for `POST /api/runs/:id/route` joining the
    // twenty-four).
    expect(server).toContain('checkMailToken(deps.mailToken');
    expect(EXEMPT.has('POST /api/notify')).toBe(true);
    // …and the update projection read, which lives in `update/routes.ts` — the
    // third file this sweep reads since update-management W2: session first, the
    // box token as the fallback, exactly the `GET /api/pools/epoch` shape.
    const update = readFileSync(path.join(srcRoot, 'update/routes.ts'), 'utf8');
    expect(update).toContain('checkMailToken(deps.mailToken');
    expect(EXEMPT.has('GET /api/updates/intent/:nodeId')).toBe(true);
    // …and the Linear proxy's thirteen, in `linear/proxyRoutes.ts` (#1444): each registration passes its own token verdict
    // to the route's onRequest, and every one is EXEMPT.
    const proxy = readFileSync(path.join(srcRoot, 'linear/proxyRoutes.ts'), 'utf8');
    const proxyRoutes = [...proxy.matchAll(/app\.(get|post)\('([^']+)'/g)].map((m, i, all) => ({
      k: `${m[1]!.toUpperCase()} ${m[2]!}`, body: proxy.slice(m.index!, all[i + 1]?.index ?? proxy.length),
    }));
    expect(proxyRoutes).toHaveLength(13);
    for (const { k, body } of proxyRoutes) {
      expect(body, `${k} consults no box token`).toMatch(/checkMailToken\(/);
      expect(EXEMPT.has(k), `${k} is box-token gated but not EXEMPT`).toBe(true);
    }
    // …and the credential gateway's two, in `kit/gatewayRoutes.ts` (Kit W4), the same shape as the proxy's.
    const gateway = readFileSync(path.join(srcRoot, 'kit/gatewayRoutes.ts'), 'utf8');
    const gatewayRoutes = [...gateway.matchAll(/app\.(get|post)\('([^']+)'/g)].map((m, i, all) => ({
      k: `${m[1]!.toUpperCase()} ${m[2]!}`, body: gateway.slice(m.index!, all[i + 1]?.index ?? gateway.length),
    }));
    expect(gatewayRoutes.map((r) => r.k)).toEqual(['POST /api/gateway/tools', 'POST /api/gateway/call']);
    for (const { k, body } of gatewayRoutes) {
      expect(body, `${k} consults no box token`).toMatch(/checkMailToken\(/);
      expect(EXEMPT.has(k), `${k} is box-token gated but not EXEMPT`).toBe(true);
    }
  });
});

// ── the coordinator intent door (delegation broker wave 3, Task 15) ───────────────────────────────────────────────────

describe('the coordinator intent door: exempt from the session gate, and not for lack of a lock', () => {
  const KEY = 'POST /api/coordinators/:session/intent';
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('is in EXEMPT, with a reason that names the box token and the registry attribution it stands on', () => {
    expect(EXEMPT.has(KEY), 'a fleet session with no cookie jar calls it; unexempted it is dead the moment the flag arms').toBe(true);
    const reason = EXEMPT.get(KEY)!;
    expect(reason).toContain('box-token gated');
    expect(reason).toContain('attribution');
    expect(reason, 'it hard-requires the token; it is not the dual-credential class').not.toContain('EXEMPT-BUT-AUTHENTICATED');
    expect(EXEMPT_BUT_AUTHENTICATED.has(KEY)).toBe(false);
  });

  it('is not one of the ungated release valves, and not a session-only write either', () => {
    const pause = readFileSync(path.join(here, 'coord-pause-route.test.ts'), 'utf8');
    for (const name of ['UNGATED', 'SESSION_ONLY']) {
      const m = new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)\\]\\)`).exec(pause);
      expect(m, `the ${name} literal moved`).not.toBeNull();
      expect(m![1]).not.toContain('/api/coordinators/');
    }
  });

  it('with the gate ARMED and the lane configured, a missing or wrong token gets the ROUTE\'s own 401 (no gate verdict), and nothing is touched', async () => {
    let applierCalls = 0;
    const watcher = { stop: () => undefined, serverCapsSettled: async () => {}, delegationApplier: () => { applierCalls++; return Promise.resolve(null); } };
    const w = await openApp({ coord: true, watcher }); app = w.app;
    mkdirSync(path.join(w.home, '.cc-sessions'), { recursive: true });         // an EMPTY registry: a sender with no row is unknown
    const payload = { action: 'set', byId: 'demo-ws', byUuid: 'u' };
    for (const headers of [{}, { 'x-ccrc-mail-token': 'not-the-box-token' }] as Array<Record<string, string>>) {
      const res = await app.inject({ method: 'POST', url: '/api/coordinators/demo-ws/intent', headers, payload });
      expect(res.statusCode, JSON.stringify(headers)).toBe(401);
      const body = JSON.parse(res.body) as Record<string, unknown>;
      expect(body.error).toBe('unauthenticated');
      expect(body, 'the SESSION gate answered a route that is EXEMPT from it').not.toHaveProperty('verdict');
      expect(gateRefused(res)).toBe(false);
    }
    expect(applierCalls, 'a refused token reached the lane').toBe(0);
    // With the box token and no cookie the gate lets the call through to the route's own checks (this fixture home has no registry
    // row for the sender, so attribution refuses it before the lane is reached).
    const ok = await app.inject({ method: 'POST', url: '/api/coordinators/demo-ws/intent', headers: { 'x-ccrc-mail-token': BOX_TOKEN }, payload });
    expect(gateRefused(ok)).toBe(false);
    expect(ok.statusCode).toBe(403);
    expect(JSON.parse(ok.body)).toMatchObject({ ok: false, error: 'unknown-sender' });
    expect(applierCalls).toBe(0);
  });
});

// ── the attributed landing writes (landing order wave 5f) ─────────────────────────────────────────────────────────────

describe('the linking suggest door\'s EXEMPT reason names its coordinator check (D-8808, review 2971 F7)', () => {
  it('says the caller must claim an open run, and the word a session that does not is refused with', () => {
    const reason = EXEMPT.get('POST /api/linking/suggest')!;
    expect(reason).toContain('box-token gated');
    expect(reason).toContain('claims an open run');
    expect(reason).toContain('not-a-coordinator');
  });
});

describe('the landing write doors: exempt from the session gate, and the route still requires the box token', () => {
  const KEYS = ['POST /api/landing/entries', 'POST /api/landing/order'] as const;
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('are plain EXEMPT box-token lanes: not dual-credential, not session-only, not ungated', () => {
    const pause = readFileSync(path.join(here, 'coord-pause-route.test.ts'), 'utf8');
    for (const k of KEYS) {
      expect(EXEMPT.has(k), k).toBe(true);
      expect(EXEMPT.get(k)).toContain('box-token gated');
      expect(EXEMPT.get(k), k).not.toContain('EXEMPT-BUT-AUTHENTICATED');
      expect(EXEMPT_BUT_AUTHENTICATED.has(k), k).toBe(false);
    }
    // Since landing order wave 5j-b (D-9049) `SESSION_ONLY` holds the operator's two doors, `/api/landing/pause` and
    // `/api/landing/withdraw`; neither literal may hold these two box-token lanes.
    for (const name of ['UNGATED', 'SESSION_ONLY']) {
      const m = new RegExp(`const ${name} = new Set\\(\\[([^\\]]*)\\]\\)`).exec(pause);
      expect(m, `the ${name} literal moved`).not.toBeNull();
      expect(m![1]).not.toContain('/api/landing/entries');
      expect(m![1]).not.toContain('/api/landing/order');
    }
  });

  it('with the gate ARMED: no token is the route\'s own 401, a session cookie alone does not stand in for it, and the token without a cookie reaches attribution', async () => {
    const w = await openApp({ coord: true }); app = w.app;
    const cookie = await login(app);
    mkdirSync(path.join(w.home, '.cc-sessions'), { recursive: true });          // an EMPTY registry: a sender with no row is unknown
    const payloads = {
      'POST /api/landing/entries': { byId: 'lane-a', byUuid: 'u', project: 'project-a', pr: 11, pinnedSha: 'a'.repeat(40), handoffCommit: 'b'.repeat(40) },
      'POST /api/landing/order': { byId: 'lane-a', byUuid: 'u', project: 'project-a', pr: 11, fixesMain: true },
    };
    for (const k of KEYS) {
      const url = k.slice('POST '.length);
      const payload = payloads[k];
      for (const headers of [{}, { cookie }, { 'x-ccrc-mail-token': 'not-the-box-token' }, { cookie, 'x-ccrc-mail-token': 'not-the-box-token' }] as Array<Record<string, string>>) {
        const res = await app.inject({ method: 'POST', url, headers, payload });
        expect(res.statusCode, `${k} ${Object.keys(headers).join('+') || 'bare'}`).toBe(401);
        expect(res.json()).toMatchObject({ ok: false, error: 'unauthenticated' });
        expect(res.json(), 'the SESSION gate answered a route that is EXEMPT from it').not.toHaveProperty('verdict');
        expect(gateRefused(res)).toBe(false);
      }
      const ok = await app.inject({ method: 'POST', url, headers: { 'x-ccrc-mail-token': BOX_TOKEN }, payload });
      expect(gateRefused(ok), k).toBe(false);
      expect(ok.statusCode, k).toBe(403);
      expect(ok.json()).toMatchObject({ ok: false, error: 'unknown-sender' });
    }
  });
});

// ── the sweep: CCRC_AUTH=on, no cookie ───────────────────────────────────

describe('with the gate ARMED and no cookie', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  const gated = ROUTES.filter((r) => !isWs(r) && !EXEMPT.has(key(r)));

  it('sweeps EXACTLY the routes that are neither websockets nor exempt', () => {
    // Guards the `it.each` below the same way the scanner meta-test guards the
    // scan: an EXEMPT table that had swallowed everything would leave nothing to
    // assert and report green. Exact rather than a floor, for the same reason.
    // The scanned, websocket and exempt counts are derived by the assertion
    // below; the sole unscanned exemption is named and checked separately.
    // The gated non-exempt routes this file reasons about by name are
    // `POST /api/claims/:id/break`,
    // which meets the session gate on an armed box exactly as abandon and pause
    // do, — program-leverage wave 4 — `POST /api/sessions/:id/kickoff`, and —
    // program-leverage wave 5 — `POST /api/runs/:id/reclaim`, the fourth
    // ungated operator door and DELIBERATELY not EXEMPT: with `CCRC_AUTH` armed
    // it must sit behind the session gate exactly as abandon, pause and break
    // do (`auth/gate.ts`'s NOT-EXEMPT note: gating them there "strengthens
    // D-282 rather than reversing it").
    //
    // The kickoff route is DELIBERATELY not EXEMPT: it is a cookie-bearing PWA
    // write, the browser has one, and nothing on a fleet host posts it
    // cookieless. Being gated is the whole posture, not a cost.
    //
    // UNCHANGED at its then-value by `GET /api/runs/:id/items`, and that was the
    // arithmetic working rather than a coincidence: that route is EXEMPT, so it
    // raised the scanned count and the exempt count by one each and left the
    // difference alone. A new route that is NOT exempt moves this number, which
    // is exactly what the kickoff route just did.
    // 44 since account pools wave 3's `POST /api/projects/:project/pool` met
    // armed feed authentication in this merge — the pool route is NOT exempt,
    // while feed already existed and only joined EXEMPT, so the difference stayed
    // at 44. The caps pair before it are also NOT exempt (an operator dial is not
    // a machine lane), so both raised the scanned count without raising the exempt
    // count — the arithmetic this comment's own paragraph above describes.
    // DERIVED (F7), the same move as the HTTP half above. The relation on the
    // line below already WAS this arithmetic; collapsing the literal into it
    // means the count cannot disagree with the sets it is a count of.
    //
    // The `- 1` it used to carry was an ASSUMPTION — that exactly one EXEMPT key
    // is not a scanned registration — so it is replaced by the set itself, which
    // is strictly stronger: it names WHICH key, and a second unscanned entry
    // (a typo'd path, a route that moved out of these two files) reds here with
    // that key in the message instead of silently keeping the count right.
    const unscanned = [...EXEMPT.keys()].filter((k) => !ROUTES.map(key).includes(k));
    expect(unscanned,
      'an EXEMPT entry names no scanned registration — a typo here is an exemption for nothing, ' +
      'and an exemption for nothing is how a real route later inherits one')
      .toEqual(['GET /*']);
    expect(gated.length, 'the gated sweep went vacuous').toBeGreaterThan(30);
    expect(gated.length).toBe(ROUTES.length - ROUTES.filter(isWs).length - (EXEMPT.size - unscanned.length));
  });

  it.each(gated.map((r) => [key(r), r] as const))(
    '%s answers 401 no-session', async (_k, r) => {
      const w = await openApp(); app = w.app;
      const res = await app.inject({ method: r.method as 'GET', url: concrete(r.routePath) });
      expect(gateRefused(res), `${key(r)} answered ${res.statusCode} ${res.body.slice(0, 120)}`).toBe(true);
      expect(verdictOf(res)).toBe('no-session');
    });

  // D-6910: the box token never reaches either review-cap route. A gated route ignores the header, so the token alone
  // is refused exactly as no credential is: no machine lane composes the ask or lifts a cap. The cap's counts and times
  // do reach a token holder, as `reviewCap` on `GET /api/runs` and `GET /api/runs/:id`; they hold no secret, so this
  // gate is posture, not confidentiality.
  it.each([['GET', '/api/coord/review-cap/7'], ['POST', '/api/coord/review-cap']] as const)(
    '%s %s refuses the box token alone', async (method, url) => {
      const w = await openApp(); app = w.app;
      const res = await app.inject({ method, url, headers: tokenHeader, ...(method === 'POST' ? { payload: { run: 7 } } : {}) });
      expect(gateRefused(res), `${method} ${url} answered ${res.statusCode}`).toBe(true);
      expect(verdictOf(res)).toBe('no-session');
    });

  it.each(WS_ROUTES)('the %s upgrade is refused before any socket exists', async (route) => {
    const w = await openApp(); app = w.app;
    // `injectWS` resolves only on a `101`; a non-101 rejects with the status in
    // the message. That IS the assertion — a 401 here means the hook answered
    // before @fastify/websocket ever handed the connection to `ws`, which for
    // `/ws/pty/:id` is also the difference between refusing and spawning a pty.
    await expect(app.injectWS(concrete(route))).rejects.toThrow('Unexpected server response: 401');
  });

  it.each([...EXEMPT.keys()].filter((k) => k !== 'GET /*'))(
    '%s is NOT refused by the gate', async (k) => {
      const w = await openApp(); app = w.app;
      const method = k.slice(0, k.indexOf(' '));
      const url = concrete(k.slice(k.indexOf(' ') + 1));
      // D-149's lane refuses an anonymous caller ITSELF, with a verdict-carrying
      // body that `gateRefused` cannot distinguish from the gate's. So it is
      // probed with the credential it actually takes — and THAT is the proof the
      // gate let it through: a gated route ignores the box token entirely, so if
      // this route left `EXEMPT` the header below would make no difference.
      const headers = EXEMPT_BUT_AUTHENTICATED.has(k) ? tokenHeader : undefined;
      const res = await app.inject({ method: method as 'GET', url, ...(headers ? { headers } : {}) });
      // Not "answers 200": `/api/mail` still answers its OWN 401 for a caller
      // with no box token, and `/api/runs` a 501 with no coordination database.
      // The property is that THE GATE let it through.
      expect(gateRefused(res), `${k} was refused by the session gate`).toBe(false);
    });

  it.each([...EXEMPT_BUT_AUTHENTICATED])(
    '%s is exempt from the GATE and refused by its own HANDLER', async (k) => {
      // Both halves, because either one alone is the bug. Exempt-and-open would
      // publish the run list to the tailnet; gated-and-closed would wedge the
      // coordinator out of its own program (D-149).
      const w = await openApp(); app = w.app;
      const method = k.slice(0, k.indexOf(' '));
      const url = concrete(k.slice(k.indexOf(' ') + 1));
      const anon = await app.inject({ method: method as 'GET', url });
      expect(anon.statusCode, `${k} answered an anonymous caller`).toBe(401);
      const withToken = await app.inject({ method: method as 'GET', url, headers: tokenHeader });
      expect(withToken.statusCode, `${k} refused a valid box token`).not.toBe(401);
      const withCookie = await app.inject({
        method: method as 'GET', url, headers: { cookie: await login(app) },
      });
      expect(withCookie.statusCode, `${k} refused a live session`).not.toBe(401);
    });

  it('the SPA shell loads with no cookie — the login screen must be able to render', async () => {
    const w = await openApp(); app = w.app;
    if (!HAS_PWA) {
      // Fail SHUT is still the right answer with no bundle to serve: there is no
      // login screen on this box, so there is nothing to let through.
      const res = await app.inject({ method: 'GET', url: '/' });
      expect(gateRefused(res)).toBe(true);
      return;
    }
    // A Docs page URL (design 2026-10-01 §3.13) is a shell URL too: `/docs/...` is a
    // page the SPA routes, never a server route, so a signed-out hard load of a shared
    // link must reach the login screen rather than the gate's refusal.
    for (const url of ['/', '/index.html', '/sessions/deep/link', '/docs/example-project/specs/x.md?ref=ws/example']) {
      const res = await app.inject({ method: 'GET', url });
      expect(gateRefused(res), `${url} was refused — the login screen cannot load`).toBe(false);
      expect(res.statusCode, url).toBe(200);
    }
  });
});

// ── the two shapes a hole would take ─────────────────────────────────────

describe('the exempt check is set membership on the MATCHED ROUTE, not the raw url', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('a param route reaches its exemption through the router pattern', async () => {
    const w = await openApp(); app = w.app;
    // The url `/api/mail/7` is in no table anywhere. It is exempt because the
    // ROUTER matched `/api/mail/:id`, which is. A raw-url comparison would 401
    // this — and with it every box-token machine lane that carries a param,
    // i.e. the whole coordinator surface.
    for (const url of ['/api/mail/7', '/api/mail/7?x=1']) {
      const res = await app.inject({ method: 'GET', url });
      expect(gateRefused(res), `${url} was gate-refused`).toBe(false);
    }
    const ack = await app.inject({ method: 'POST', url: '/api/mail/7/ack' });
    expect(gateRefused(ack)).toBe(false);
  });

  it('a crafted url cannot borrow an exemption it did not match', async () => {
    const w = await openApp(); app = w.app;
    // `/api/runs/1/dispatch` is exempt, while `/api/runs/1` is not a route at
    // all and `GET /api/fleet` is a wholly different, genuinely gated entry.
    // Neither may ride the other's exemption.
    //
    // `GET /api/runs` and `GET /api/feed` both used to serve as foils and no
    // longer can: D-149 and D-2507 put them in the exempt-but-authenticated
    // class, so the GATE lets them through and their handlers refuse. Matching
    // that handler 401 here would keep this test green while measuring the wrong
    // mechanism; `/api/fleet` has no handler-owned auth and remains the real foil.
    expect(gateRefused(await app.inject({ method: 'POST', url: '/api/runs/1/dispatch' }))).toBe(false);
    expect(gateRefused(await app.inject({ method: 'GET', url: '/api/fleet' }))).toBe(true);
  });

  it('EXEMPT is keyed by METHOD as well as path — POST /api/runs is a machine lane, GET is not', async () => {
    const w = await openApp(); app = w.app;
    // One path, two meanings. A path-only table publishes every open program to
    // anything on the tailnet.
    expect(gateRefused(await app.inject({ method: 'POST', url: '/api/runs' }))).toBe(false);
    const read = await app.inject({ method: 'GET', url: '/api/runs' });
    expect(gateRefused(read)).toBe(true);
    expect(verdictOf(read)).toBe('no-session');
  });
});

// D-5936 (spec 2026-10-20 §4.5): the workflow control verb is the operator's door, so it is never exempt. The row is
// written before the route (D-5937) registers it: a key that names it, or a pattern that would match it, reds here.
describe('the workflow control verb is never exempt (D-5936)', () => {
  const ROUTE = 'POST /api/sessions/:id/workflows/:runId/control';
  const URL = '/api/sessions/project-a/workflows/wf_fixture01/control';
  /** A Fastify route pattern as a whole-path matcher: `:param` is one segment, `*` is any tail. */
  const patternRe = (url: string): RegExp => new RegExp(
    `^${url.split(/(:[A-Za-z_]\w*|\*)/).map((p) => (p === '*' ? '.*' : p.startsWith(':') ? '[^/]+' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`);

  it('no `EXEMPT` key matches `POST /api/sessions/:id/workflows/:runId/control`', () => {
    expect(exemptKey('POST', '/api/sessions/:id/workflows/:runId/control')).toBe(ROUTE);
    expect(EXEMPT.has(ROUTE)).toBe(false);
    const hits = [...EXEMPT.keys()].filter((k) => {
      const [method, url] = [k.slice(0, k.indexOf(' ')), k.slice(k.indexOf(' ') + 1)];
      return method === 'POST' && (patternRe(url).test(URL) || patternRe(url).test(ROUTE.slice(5)));
    });
    expect(hits, 'an EXEMPT key reaches the workflow control verb').toEqual([]);
  });

  it('the matcher above sees a key that would exempt it, so the row cannot pass for want of looking', () => {
    for (const k of [ROUTE, 'POST /api/sessions/:sid/workflows/:run/control', 'POST /api/sessions/*']) {
      const url = k.slice(k.indexOf(' ') + 1);
      expect(patternRe(url).test(URL), k).toBe(true);
    }
    expect(patternRe('/api/sessions/:id/workflows').test(URL)).toBe(false);
  });
});

// ── the flag: dark by default ────────────────────────────────────────────

describe('with CCRC_AUTH off — the shipped default', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  const httpRoutes = ROUTES.filter((r) => !isWs(r));

  /**
   * Routes whose OWN behaviour depends on the flag, so the dark answer is
   * legitimately different from either armed one. Both are named rather than
   * inferred, and both answer `501 not-configured` on a box with no session gate
   * — there is nothing there to log into or out of.
   */
  const FLAG_AWARE = new Set([
    'POST /api/auth/login', 'POST /api/auth/logout',
    // Task 8's four. Predicted by the note below when it was written, and it
    // landed exactly that way: with no session gate there is nothing to enrol
    // into and nothing to log into, so all four answer `501 not-configured`.
    'POST /api/auth/passkey/register/start', 'POST /api/auth/passkey/register/finish',
    'POST /api/auth/passkey/assert/start', 'POST /api/auth/passkey/assert/finish',
    // The revocation pair, same reasoning: with no session gate there is nothing
    // to enrol into, so there is nothing to list or revoke either.
    'GET /api/auth/passkeys', 'DELETE /api/auth/passkey/:id',
    // Step-up's three (D-5512, accounts plan Task A5): with no session gate there is
    // no session to step up, so all three answer `501 auth-off` dark.
    'POST /api/auth/step-up/start', 'POST /api/auth/step-up/finish', 'POST /api/auth/step-up/passphrase',
    // The Linear connection's two credential writes (named workspaces S4b): they take the account gate, whose first
    // refusal is `auth-off` (501) dark and whose step-up refusal is `step-up-required` (403) armed with a session
    // that has not stepped up, so dark and authenticated differ BY DESIGN, as they do for the step-up routes.
    'PUT /api/linear/connection', 'DELETE /api/linear/connection',
    // Programme lifecycle W2: the hand-over door takes the account gate's step-up before it reads its body, so dark it answers
    // `auth-off` (501) and armed with a session that has not stepped up `step-up-required` (403), which differ BY DESIGN. The
    // start and the state door read their body first (or answer `not-configured` past the gate), so they stay in the comparison.
    'POST /api/programmes/:slug/coordinator',
    // The revoke checklist's tick (N6, D-7738; accounts plan Task A17): it takes the account gate with `cap: null`, as it
    // runs no ccd verb, so dark it answers `auth-off` (501) and armed with a session it reads its body (400 for none),
    // which differ BY DESIGN. The other write routes ask the `account-v2` cap, which the sweep's fixture fleet does not
    // advertise, so they answer `unsupported` (501) armed, as they do dark, and stay in the comparison.
    'POST /api/accounts/revoke-ack',
    // The Settings routes' three key acts (#1444, plan task LK11, spec §10.1): each takes the account gate with
    // `cap: null`, whose first refusal is `auth-off` (501) dark. Armed with a session that has not stepped up, the add
    // and the remove answer `step-up-required` (403); the check asks for no step-up and reaches its handler, which, with
    // no journal in the sweep's deps, answers `linear-unavailable` (503). Dark and authenticated differ BY DESIGN.
    'POST /api/linear/workspaces', 'POST /api/linear/workspaces/:id/check', 'DELETE /api/linear/workspaces/:id',
    // The secret's route (programme ledgers plan PL6): it takes the account gate with `cap: null` and a step-up, so dark it
    // answers `auth-off` (501) and armed with a session that has not stepped up `step-up-required` (403): BY DESIGN.
    'PUT /api/items/:id/secret',
    // The stored secret's Remove door (the PL6 follow-up): the same gate and step-up, so the same two answers: BY DESIGN.
    'DELETE /api/programmes/:slug/secrets/:slot',
    // The private-name list's upload (Overlord W2, private names B): the account gate with `cap: null` and a step-up, so
    // dark it answers `auth-off` (501) and armed with a session that has not stepped up `step-up-required` (403): BY DESIGN.
    'PUT /api/overlord/private-names',
    // The Overlord's designation doors (Overlord W1 designation A): each asks the account gate with `cap: null` (the two writes
    // with a step-up too), whose first refusal is `auth-off` (501) dark and `unauthenticated` (401) armed with no session, so
    // dark and anonymous differ BY DESIGN.
    'GET /api/overlord/designation', 'POST /api/overlord/designate', 'DELETE /api/overlord/designate',
    // Its two Settings doors (Overlord W1 designation C): the same gate with `cap: null` (a step-up for `fable` and for a
    // widening), so the same two answers: BY DESIGN.
    'POST /api/overlord/account-set', 'POST /api/overlord/model',
    // Rebind and Restart the Overlord (Overlord W1 designation B): the same gate with `cap: null` (Rebind with a step-up), so the
    // same two answers: BY DESIGN.
    'POST /api/overlord/rebind', 'POST /api/overlord/restart',
    // Clearing a latch always asks the account gate, unlike lowering or Pause.
    'POST /api/overlord/latches/:cause/clear',
    // Confirm the restore (authority journal C): the read and the door each ask the account gate with `cap: null` (the door with a
    // step-up), so dark each answers `auth-off` (501): BY DESIGN.
    'GET /api/overlord/restore', 'POST /api/overlord/restore/confirm',
    // The witness door asks the account gate with no step-up, and also answers auth-off when dark.
    'POST /api/overlord/witness',
    // The start consent's door (auto-start PR 1) asks the account gate with `cap: null` (a step-up for `on`), so dark it answers
    // `auth-off` (501): BY DESIGN.
    'POST /api/overlord/auto-start',
    // The chat's two reads (Overlord W1 chat): the account gate with `cap: null` and no step-up, refused while sign-in is off before
    // any read, so dark each answers `auth-off` (501): BY DESIGN.
    'GET /api/overlord/chat', 'GET /api/overlord/chat/earlier',
    // The decision-model doors' five writes (Overlord W2, decision model B): each takes the account gate with `cap: null`, so dark
    // each answers `auth-off` (501); armed with a session the arm, key PUT, and a widening off or ceiling ask the step-up first, and
    // the rest reach their handler, which with no coordination store answers `not-configured`: BY DESIGN. The read is not here.
    'POST /api/decision-model/rows/:id/arm', 'POST /api/decision-model/rows/:id/off', 'POST /api/decision-model/rows/:id/ceiling',
    'PUT /api/decision-model/key', 'DELETE /api/decision-model/key',
    // The replay quiz's rule door (Overlord W1a quiz record): the account gate with `cap: null` and a step-up, so dark it
    // answers `auth-off` (501) and armed with a session that has not stepped up `step-up-required` (403): BY DESIGN.
    'POST /api/continuity/quiz-runs/:id/rule',
    // Its withdraw (review 3232 F1e): the account gate with `cap: null` and no step-up, so dark it answers `auth-off` (501):
    // BY DESIGN.
    'POST /api/continuity/quiz-runs/:id/withdraw',
    // The label card doors (Overlord W2 label queue): the account gate with `cap: null` and no step-up, refused while sign-in is off
    // before any read, so dark each answers `auth-off` (501): BY DESIGN (index F14: a label comes from an event under the cookie).
    'GET /api/labels', 'POST /api/labels/:id',
    // Kit's layer and source writes take the account gate with `cap: null`: dark they answer `auth-off` (501), but an
    // authenticated request without a body reaches validation (400). They still take the anonymous probe below.
    // The seed apply stays in the comparison: the sweep's fleet does not advertise its cap, so dark `auth-off` and
    // authenticated `unsupported` are both 501.
    'PUT /api/kit/layers/:scope/:key', 'PUT /api/kit/sources/:name',
    // The comment destination read (spec 2026-11-30 §8, SC1): the account gate with `cap: null` and no step-up, refused while
    // sign-in is off before any read, so dark it answers `auth-off` (501): BY DESIGN (a comment is written in the operator's name).
    'GET /api/doc-comments/destination',
    // The comment send and the console's list (spec 2026-11-30 §8, SC2): the same account gate, so dark each answers `auth-off`
    // (501) before any read or write: BY DESIGN.
    'GET /api/doc-comments', 'POST /api/doc-comments',
    // Notify the coordinator now (spec 2026-11-30 §7, SC3): the same account gate, so dark it answers `auth-off` (501) before
    // any read or write: BY DESIGN.
    'POST /api/doc-comments/:id/renotify',
    // The console sign-in doors (Kit W5): each takes the account gate with `cap: null`, so dark each answers `auth-off` (501)
    // before it reads a body or the store. Armed with a session, the sign-in asks the step-up (403) and the rest reach their
    // handler, which with no coordination store answers `store-unavailable` (503): BY DESIGN. Not the callback (final review
    // M8): it answers its gate's refusal as it answers everything, a 303 to the Kit page with the word, so dark (`auth-off`) and
    // signed in (`store-unavailable` here) it answers the same 303, and the sweep holds it to that like any gated route.
    'GET /api/kit/services', 'POST /api/kit/services/:service/sign-in',
    'POST /api/kit/services/:service/sign-in/code', 'POST /api/kit/services/:service/check',
    'POST /api/kit/services/:service/sign-out',
    // The Flows writes (Kit wave 15 PR A): each asks the account gate with `cap: null` first, so dark each answers `auth-off`
    // (501). Armed with a session, publish asks the step-up (403), and the other four reach their handler, which with no
    // coordination store answers `unavailable` (503): BY DESIGN. The four Flows reads ask no account gate and stay in the sweep.
    'POST /api/flows', 'PUT /api/flows/:id/draft', 'POST /api/flows/:id/publish', 'DELETE /api/flows/:id', 'PUT /api/flows/default',
  ]);

  it('FLAG_AWARE is exactly those sixty — joining it is how a route leaves the sweep', () => {
    // Review F2. The set is self-checking in ONE direction (a member is held to an
    // exact 501 dark) and nothing pinned its size, so a future route — Task 8's
    // passkey endpoints plausibly 501 when the gate is dark — could join it and
    // quietly stop being compared against its authenticated answer. Membership is
    // the only way out of the strongest assertion in this file, so it is spelled
    // out here and a reviewer has to look at the diff.
    //
    // DECLARED, NOT DERIVED, deliberately — the alternative ("everything that
    // 501s dark") would swallow `GET /api/push/key`, `POST /api/push/subscribe`,
    // `GET /api/runs`, `GET /api/feed` and every other route that answers
    // `not-configured` for its own unrelated reason, dropping all of them from the
    // authenticated comparison. That is precisely the failure this test exists to
    // prevent, arrived at by automation.
    expect([...FLAG_AWARE].sort()).toEqual([
      'DELETE /api/auth/passkey/:id',
      'DELETE /api/decision-model/key',
      'DELETE /api/flows/:id',
      'DELETE /api/linear/connection',
      'DELETE /api/linear/workspaces/:id',
      'DELETE /api/overlord/designate',
      'DELETE /api/programmes/:slug/secrets/:slot',
      'GET /api/auth/passkeys',
      'GET /api/doc-comments',
      'GET /api/doc-comments/destination',
      'GET /api/kit/services',
      'GET /api/labels',
      'GET /api/overlord/chat',
      'GET /api/overlord/chat/earlier',
      'GET /api/overlord/designation',
      'GET /api/overlord/restore',
      'POST /api/accounts/revoke-ack',
      'POST /api/auth/login',
      'POST /api/auth/logout',
      'POST /api/auth/passkey/assert/finish',
      'POST /api/auth/passkey/assert/start',
      'POST /api/auth/passkey/register/finish',
      'POST /api/auth/passkey/register/start',
      'POST /api/auth/step-up/finish',
      'POST /api/auth/step-up/passphrase',
      'POST /api/auth/step-up/start',
      'POST /api/continuity/quiz-runs/:id/rule',
      'POST /api/continuity/quiz-runs/:id/withdraw',
      'POST /api/decision-model/rows/:id/arm',
      'POST /api/decision-model/rows/:id/ceiling',
      'POST /api/decision-model/rows/:id/off',
      'POST /api/doc-comments',
      'POST /api/doc-comments/:id/renotify',
      'POST /api/flows',
      'POST /api/flows/:id/publish',
      'POST /api/kit/services/:service/check',
      'POST /api/kit/services/:service/sign-in',
      'POST /api/kit/services/:service/sign-in/code',
      'POST /api/kit/services/:service/sign-out',
      'POST /api/labels/:id',
      'POST /api/linear/workspaces',
      'POST /api/linear/workspaces/:id/check',
      'POST /api/overlord/account-set',
      'POST /api/overlord/auto-start',
      'POST /api/overlord/designate',
      'POST /api/overlord/latches/:cause/clear',
      'POST /api/overlord/model',
      'POST /api/overlord/rebind',
      'POST /api/overlord/restart',
      'POST /api/overlord/restore/confirm',
      'POST /api/overlord/witness',
      'POST /api/programmes/:slug/coordinator',
      'PUT /api/decision-model/key',
      'PUT /api/flows/:id/draft',
      'PUT /api/flows/default',
      'PUT /api/items/:id/secret',
      'PUT /api/kit/layers/:scope/:key',
      'PUT /api/kit/sources/:name',
      'PUT /api/linear/connection',
      'PUT /api/overlord/private-names',
    ]);
    // …and both really are exempt-or-gated as the loop below assumes: login is
    // EXEMPT (the door), logout is GATED (only a logged-in caller can log out).
    expect(EXEMPT.has('POST /api/auth/login')).toBe(true);
    expect(EXEMPT.has('POST /api/auth/logout')).toBe(false);
  });

  it('the gate changes the status of EXACTLY the gated routes, and of nothing else', async () => {
    // THE PROPERTY, in one loop over all 411 HTTP routes, with THREE probes each:
    // dark, armed-anonymous, and armed-with-a-live-session. Comparing dark
    // against AUTHENTICATED is what makes this a real status assertion for the
    // gated routes too (review R1) — the earlier version asserted only
    // `!gateRefused` on the dark side, which a 503, a 500 or a 404 satisfies just
    // as well, so it proved the gate had not refused without proving the route
    // was reachable at all. A logged-in caller must see EXACTLY what a box with
    // the gate dark sees; that is the whole promise of "the gate is the only
    // thing this slice changes", and it needs no expected-status table to rot.
    const dark = await openApp({ enabled: false, secret: false });
    const armed = await openApp();
    try {
      const cookie = await login(armed.app);
      const drift: string[] = [];
      for (const r of httpRoutes) {
        const k = key(r);
        // Defensively per route (review R1): a throw in here — a non-JSON armed
        // body reaching `verdictOf`, a handler that 500s in a new way — used to
        // abort the whole loop and leave every later route SILENTLY unmeasured,
        // which is the one failure mode a sweep must not have.
        try {
          const url = concrete(r.routePath);
          const dk = await dark.app.inject({ method: r.method as 'GET', url });
          const anon = await armed.app.inject({ method: r.method as 'GET', url });
          // NOT sent to a flag-aware route, and `POST /api/auth/logout` is why:
          // probing it with the live cookie REVOKES the session, and every route
          // after it in the loop then reads as 401. (Found by this very sweep on
          // its first run — 35 routes drifted at once, which is what a shared
          // credential quietly consumed mid-loop looks like.)
          const auth = FLAG_AWARE.has(k)
            ? null
            : await armed.app.inject({ method: r.method as 'GET', url, headers: { cookie } });

          // 1. The flag OFF is a passthrough for every route, gated or not.
          if (gateRefused(dk)) drift.push(`${k}: DARK, and the gate refused it anyway`);

          // 2. Armed and anonymous: exempt routes answer for themselves, gated
          //    routes answer exactly `401 no-session`.
          //
          //    …and D-149's category is neither. An EXEMPT-BUT-AUTHENTICATED
          //    route is let through by the hook and then refuses an anonymous
          //    caller itself, so its dark and armed-anonymous answers are
          //    legitimately DIFFERENT — which is the plain exempt branch's whole
          //    assertion. It is held to the STRONGER pair instead: refuse
          //    anonymously (like a gated route) and match dark when
          //    authenticated (clause 3 below, which it is not excused from).
          //    NOT folded into `FLAG_AWARE`: that set's own docstring warns
          //    against exactly this — it would excuse the route from the
          //    dark-vs-authenticated comparison, and `GET /api/runs` answering
          //    `501` dark here is an artefact of no coord database in the
          //    fixture, not a fact about the flag.
          if (EXEMPT_BUT_AUTHENTICATED.has(k)) {
            if (anon.statusCode !== 401) {
              drift.push(`${k}: exempt-but-authenticated, yet armed-anonymous → ${anon.statusCode}`);
            }
          } else if (EXEMPT.has(k)) {
            if (!FLAG_AWARE.has(k) && dk.statusCode !== anon.statusCode) {
              drift.push(`${k}: EXEMPT but dark ${dk.statusCode} ≠ armed-anonymous ${anon.statusCode}`);
            }
          } else if (anon.statusCode !== 401 || verdictOf(anon) !== 'no-session') {
            drift.push(`${k}: gated but armed-anonymous → ${anon.statusCode} ${anon.body.slice(0, 80)}`);
          }

          // 3. Armed WITH a live session: identical to dark, for every route that
          //    is not itself flag-aware — the assertion that covers all 411 HTTP routes, not the 143 exempt.
          //    (Both counts are derived and checked against this very sentence at the
          //    bottom of this file. They read fifty-five and fifteen for several builds
          //    after the tree had grown past both — D-1223.)
          if (auth === null) {
            if (dk.statusCode !== 501) drift.push(`${k}: dark → ${dk.statusCode}, want 501 not-configured`);
          } else if (dk.statusCode !== auth.statusCode) {
            drift.push(`${k}: dark ${dk.statusCode} ≠ authenticated ${auth.statusCode}`);
          }
        } catch (err) {
          drift.push(`${k}: threw while probing — ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      expect(drift).toEqual([]);
    } finally { await dark.app.close(); await armed.app.close(); }
  });

  it.each(WS_ROUTES)('the %s socket still upgrades with the gate dark', async (route) => {
    // All three sockets, not just `/ws/fleet` (review R2). The flag-off claim is
    // about 3 websockets and every HTTP route alike, and one socket did not
    // establish it. Safe to open here for the same reason the armed sweep is
    // safe to run: `spawnPty` is stubbed, so `/ws/pty` attaches nothing, and its
    // close path's `tmux resize-window` goes through the whitelist-guarded
    // runner like every other exec in this suite.
    const w = await openApp({ enabled: false, secret: false }); app = w.app;
    const ws = await app.injectWS(concrete(route));
    expect(ws.readyState).toBe(ws.OPEN);
    ws.close();
  });

  it('touches no disk: a box with the flag off and no secret file boots and serves', async () => {
    const w = await openApp({ enabled: false, secret: false }); app = w.app;
    const res = await app.inject({ method: 'GET', url: '/api/accounts' });
    expect(res.statusCode).toBe(200);
  });
});

// ── a live session passes ────────────────────────────────────────────────

describe('a live session cookie passes the gate', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('login → cookie → the gated route answers its own status, not the gate\'s', async () => {
    const w = await openApp(); app = w.app;
    const cookie = await login(app);
    const res = await app.inject({ method: 'GET', url: '/api/accounts', headers: { cookie } });
    expect(res.statusCode).toBe(200);
    const ws = await app.injectWS('/ws/fleet', { headers: { cookie } });
    expect(ws.readyState).toBe(ws.OPEN);
    ws.close();
  });

  it('a cookie for a DIFFERENT token does not, and is told it was signed OUT (D-127)', async () => {
    const w = await openApp({ cookieSecure: true }); app = w.app;
    await login(app);
    const forged = serializeCookie(SESSION_COOKIE, 'a'.repeat(43), { secure: false, maxAgeSeconds: 60 });
    const res = await app.inject({
      method: 'GET', url: '/api/accounts', headers: { cookie: forged.slice(0, forged.indexOf(';')) },
    });
    expect(gateRefused(res)).toBe(true);
    // `'expired'`, NOT the `'no-session'` the store answered. A cookie was
    // PRESENTED, so "you were signed out" is the true sentence and a cold "sign
    // in to reach this box" is not — the gate has both facts and must not narrow
    // them to the store's one (D-127).
    expect(verdictOf(res)).toBe('expired');
    // …and THIS is why it matters rather than being a nicety: the expire-cookie
    // guard fires only on `'expired'`, so under the conflation it missed the case
    // it was written for — an idle-lapsed row, swept away, whose browser then
    // presented a dead cookie for the rest of its 30-day Max-Age with no in-app
    // way to shed it (logout is gated, the cookie is HttpOnly).
    const set = res.headers['set-cookie'];
    const line = Array.isArray(set) ? String(set[0]) : String(set);
    expect(line).toContain(`${SESSION_COOKIE}=;`);
    expect(line).toContain('Max-Age=0');
    expect(line).toContain('Secure');
  });

  it('…while NO cookie stays `no-session` — the two arms are the point', async () => {
    // The other half of D-127, and the assertion that keeps the fix from being a
    // blanket rename: a caller who sent nothing has nothing to be signed out of.
    const w = await openApp(); app = w.app;
    const res = await app.inject({ method: 'GET', url: '/api/accounts' });
    expect(verdictOf(res)).toBe('no-session');
    expect(res.headers['set-cookie']).toBeUndefined();
    // An EMPTY cookie value is the no-cookie arm too — handled one line earlier
    // than the store call, so it never reaches the D-127 mapping.
    const empty = await app.inject({
      method: 'GET', url: '/api/accounts', headers: { cookie: `${SESSION_COOKIE}=` },
    });
    expect(verdictOf(empty)).toBe('no-session');
    expect(empty.headers['set-cookie']).toBeUndefined();
  });

  it('a session minted under a superseded generation is expired, not accepted', async () => {
    // The `ccrc passwd` invalidation, end to end: log in at generation 1, then
    // rewrite the secret file at generation 2 while the server runs. No restart.
    const w = await openApp({ generation: 1 }); app = w.app;
    const cookie = await login(app);
    expect((await app.inject({ method: 'GET', url: '/api/accounts', headers: { cookie } })).statusCode).toBe(200);
    writeFileSync(path.join(w.home, '.ccrc', 'auth.scrypt'),
      `${await hashLine(PASSPHRASE, FAST_PARAMS, 2)}\n`, { mode: 0o600 });
    const after = await app.inject({ method: 'GET', url: '/api/accounts', headers: { cookie } });
    expect(gateRefused(after)).toBe(true);
    expect(verdictOf(after)).toBe('expired');
  });

  it('the store is loaded ONCE at boot — a session written before boot verifies', async () => {
    // Proves `await store.load()` ran in `buildServer`: this record was never
    // created through the login route, it was on disk before the server existed.
    // (An unloaded store answers `'no-session'` safely but never `'ok'`.)
    const home = mkTmp('ccrc-auth-gate-boot-');
    const base = testDeps(home);
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    writeFileSync(path.join(home, '.ccrc', 'auth.scrypt'), `${await hashLine(PASSPHRASE, FAST_PARAMS, 1)}\n`);
    // Minted through the store's own API, then a fresh server reads that file.
    const seeder = new SessionStore(path.join(home, '.ccrc', 'sessions.json'));
    await seeder.load();
    const { token } = await seeder.create('fixture', 1, Date.now());
    app = await buildServer({
      ...base, cfg: { ...base.cfg, authEnabled: true, cookieSecure: false }, spawnPty: stubPty,
    });
    const res = await app.inject({
      method: 'GET', url: '/api/accounts', headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });
    expect(res.statusCode, res.body).toBe(200);
  });
});

// ── fail SHUT ────────────────────────────────────────────────────────────

describe('fail SHUT — the D-39 inversion', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  it('ARMED with NO passphrase file refuses every gated route — it does not pass through', async () => {
    // `coord/token.ts`'s D-39 folded `'unconfigured'` into `'ok'` and ran
    // /api/mail unauthenticated. The same mistake here, inverted, would run the
    // WHOLE server unauthenticated on a box whose operator armed the flag and
    // has not run `ccrc passwd` yet — the single most likely misconfiguration
    // this slice will ever meet.
    const w = await openApp({ secret: false }); app = w.app;
    for (const url of ['/api/accounts', '/api/fleet', '/api/runs', '/api/feed']) {
      const res = await app.inject({ method: 'GET', url });
      expect(gateRefused(res), `${url} was let through with no passphrase configured`).toBe(true);
      expect(verdictOf(res), url).toBe('unconfigured');
    }
    await expect(app.injectWS('/ws/fleet')).rejects.toThrow('Unexpected server response: 401');
    // `/api/auth/status` is EXEMPT, so it still answers — and it must answer
    // ANONYMOUSLY. Reading `authed` off the gate's `allow` (which is `true` here,
    // for `reason: 'exempt'`) would tell a cold browser it was signed in, on the
    // one box state where nobody can be.
    const status = await app.inject({ method: 'GET', url: '/api/auth/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({ authed: false });
  });

  it('a GARBLED passphrase file refuses to boot, rather than starting on a secret it cannot trust', async () => {
    await expect(openApp({ secretText: 'scrypt$N=notanumber$aaaa$bbbb$gen=1\n' }))
      .rejects.toThrow(/not a plain decimal integer|auth\.scrypt/);
  });

  it('a secret broken WHILE the server runs answers 401, never a 500', async () => {
    const w = await openApp(); app = w.app;
    const cookie = await login(app);
    writeFileSync(path.join(w.home, '.ccrc', 'auth.scrypt'), 'not a secret line at all\n');
    const res = await app.inject({ method: 'GET', url: '/api/accounts', headers: { cookie } });
    // The polarity that matters: an uncaught throw inside `onRequest` is a 500,
    // which is an error page on a path whose only correct answer is a refusal.
    expect(res.statusCode).toBe(401);
    expect(verdictOf(res)).toBe('unconfigured');
  });
});

// ── the two refusal shapes ───────────────────────────────────────────────

describe('the refusal', () => {
  let app: FastifyInstance | undefined;
  afterEach(async () => { if (app) await app.close(); app = undefined; });

  /**
   * A bare app with `installGate` on it and `request.ws` FORCED — the only way to
   * measure the upgrade branch's BODY.
   *
   * `injectWS` can report the status of a rejected upgrade and nothing else (it
   * rejects with `Unexpected server response: 401`), so the armed sweep above
   * proves the refusal happened and cannot see what was in it. Fastify runs root
   * `onRequest` hooks in registration order, so a hook added here BEFORE
   * `installGate` sets the same flag `@fastify/websocket`'s own hook would have
   * set — which is the one input that branch reads — and then an ordinary
   * `inject` can read the body back.
   */
  const gateWithWs = async (ws: boolean): Promise<FastifyInstance> => {
    const probe = Fastify({ logger: false });
    await probe.register(fastifyWebsocket);          // decorates `request.ws`
    probe.addHook('onRequest', async (req) => { req.ws = ws; });
    const home = mkTmp('ccrc-auth-wsbody-');
    mkdirSync(path.join(home, '.ccrc'), { recursive: true });
    const secretPath = path.join(home, '.ccrc', 'auth.scrypt');
    writeFileSync(secretPath, `${await hashLine(PASSPHRASE, FAST_PARAMS, 1)}\n`);
    installGate(probe, {
      enabled: true, secretPath, cookieSecure: false,
      // Task 8's `/ws/*` Origin check reads this. These probes send NO `Origin`
      // header, which is the `'absent'` verdict — allowed, because a browser
      // always sends one on a real upgrade and its absence means no browser is
      // calling (`wsOriginVerdict`). So the refusals below are still the SESSION
      // gate's, unchanged, which is what this describe measures.
      origin: 'http://localhost:7788',
      store: new SessionStore(path.join(home, '.ccrc', 'sessions.json')),
    });
    probe.get('/api/probe', async () => ({ ok: true }));
    await probe.ready();
    return probe;
  };

  it('an ordinary refusal carries the JSON envelope the PWA reads', async () => {
    app = await gateWithWs(false);
    const res = await app.inject({ method: 'GET', url: '/api/probe' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ ok: false, error: 'unauthenticated', verdict: 'no-session' });
  });

  it('a refused UPGRADE carries NO body — the status line is the whole message', async () => {
    // The client of an upgrade is parsing an HTTP response it expected to be
    // `101`; a JSON body on a socket that is about to close is noise it never
    // reads. Without this the branch was asserted only by the fact that
    // `injectWS` rejects, which it would do just as happily with a body.
    app = await gateWithWs(true);
    const res = await app.inject({ method: 'GET', url: '/api/probe' });
    expect(res.statusCode).toBe(401);
    expect(res.body).toBe('');
  });

  it('an EXPIRED session is swept out of the jar on the way past', async () => {
    // `POST /api/auth/logout` is gated and the cookie is HttpOnly, so a browser
    // holding a dead token has no other way to shed it — it would keep presenting
    // it for the rest of its 30-day Max-Age.
    const w = await openApp({ generation: 1, cookieSecure: true }); app = w.app;
    const cookie = await login(app);
    writeFileSync(path.join(w.home, '.ccrc', 'auth.scrypt'),
      `${await hashLine(PASSPHRASE, FAST_PARAMS, 2)}\n`, { mode: 0o600 });
    const res = await app.inject({ method: 'GET', url: '/api/accounts', headers: { cookie } });
    expect(verdictOf(res)).toBe('expired');
    const set = res.headers['set-cookie'];
    const line = Array.isArray(set) ? String(set[0]) : String(set);
    expect(line).toContain(`${SESSION_COOKIE}=;`);
    expect(line).toContain('Max-Age=0');
    // The attributes must MATCH the login line's or the browser will not replace
    // the cookie — including `Secure`, which is why this app sets it.
    expect(line).toContain('Secure');
    expect(line).toContain('Path=/');
  });

  it('a `no-session` refusal does NOT clear anything — there is nothing to clear', async () => {
    const w = await openApp(); app = w.app;
    const res = await app.inject({ method: 'GET', url: '/api/accounts' });
    expect(verdictOf(res)).toBe('no-session');
    expect(res.headers['set-cookie']).toBeUndefined();
  });
});

// ── the pure decision ────────────────────────────────────────────────────

describe('authVerdict — the decision, with no server around it', () => {
  const req = (method: string, url: string | undefined, cookie?: string): GateRequest =>
    ({ method, routeOptions: { url }, headers: cookie === undefined ? {} : { cookie } });
  const store = new SessionStore(path.join(mkTmp('ccrc-auth-verdict-'), 'sessions.json'));
  const secretOk = { kind: 'ok' as const, secret: { n: 2, r: 8, p: 1, saltB64: '', hashB64: '', generation: 3 } };

  it('the flag off allows everything, before anything else is read', () => {
    expect(authVerdict(req('GET', '/api/accounts'), { enabled: false, secret: SECRET_UNREAD, store }, 0))
      .toEqual({ allow: true, verdict: 'ok', reason: 'flag-off', device: null });
  });

  it('an unmeasured secret with the flag ON denies — nobody looked is not permission', () => {
    // The belt-and-braces arm: it is unreachable through `installGate`, and it
    // exists so that a future caller who forgets to measure is refused rather
    // than admitted.
    const d = authVerdict(req('GET', '/api/accounts'), { enabled: true, secret: SECRET_UNREAD, store }, 0);
    expect(d).toEqual({ allow: false, verdict: 'unconfigured', reason: 'refused', device: null });
  });

  it('an absent and an unusable secret both deny, and stay distinct facts', () => {
    for (const secret of [{ kind: 'absent' as const }, { kind: 'unusable' as const, detail: 'EACCES' }]) {
      expect(authVerdict(req('GET', '/api/accounts'), { enabled: true, secret, store }, 0).allow).toBe(false);
    }
    // …and "distinct" is MEASURED, not asserted in the name (review fold-in: the
    // old version of this test claimed a distinction it never looked at).
    // `measureSecret` is what draws it, off the real filesystem: ENOENT is
    // `'absent'`, a present-but-garbled file is `'unusable'` and carries a detail
    // string. Collapsing them is the `secret.ts` polarity error one layer down —
    // a chmod reading as "no passphrase was ever set".
    const dir = mkTmp('ccrc-auth-distinct-');
    const missing = measureSecret(path.join(dir, 'nope.scrypt'));
    writeFileSync(path.join(dir, 'broken.scrypt'), 'not a secret line\n');
    const broken = measureSecret(path.join(dir, 'broken.scrypt'));
    expect(missing.kind).toBe('absent');
    expect(broken.kind).toBe('unusable');
    expect(missing.kind).not.toBe(broken.kind);
    expect(broken.kind === 'unusable' && broken.detail.length > 0).toBe(true);
  });

  it('a request the router matched to nothing is gated, not exempted', () => {
    // `routeOptions.url` is `undefined` exactly when `request.is404` is true.
    expect(exemptKey('GET', undefined)).toBeNull();
    expect(authVerdict(req('GET', undefined), { enabled: true, secret: secretOk, store }, 0).allow).toBe(false);
  });

  it('HEAD rides its route\'s GET exemption, and nothing else\'s', () => {
    expect(exemptKey('HEAD', '/health')).toBe('GET /health');
    expect(authVerdict(req('HEAD', '/health'), { enabled: true, secret: secretOk, store }, 0).allow).toBe(true);
    // …but a HEAD on a gated route is still gated. NOT `/api/runs` any more —
    // D-149 made that one exempt-but-authenticated, so it would pass the GATE
    // (and be refused by its own handler), which is a different property from
    // the one this line measures.
    expect(authVerdict(req('HEAD', '/api/accounts'), { enabled: true, secret: secretOk, store }, 0).allow)
      .toBe(false);
  });

  it('an empty or absent cookie is `no-session`, never a pass', () => {
    // Every one of these is the NO-COOKIE arm — `other=1` carries no session
    // cookie at all and `ccrc_session=` carries an empty value, which is caught
    // one line above the store call and so never reaches D-127's mapping.
    for (const cookie of [undefined, '', 'other=1', `${SESSION_COOKIE}=`]) {
      expect(authVerdict(req('GET', '/api/accounts', cookie), { enabled: true, secret: secretOk, store }, 0))
        .toEqual({ allow: false, verdict: 'no-session', reason: 'refused', device: null });
    }
  });

  it('D-127 is a REFUSAL-side mapping only — it can never turn a deny into an allow', () => {
    // The property the whole change rests on, asserted rather than argued: the
    // mapping rewrites `verdict` on a branch whose `allow` is a hard-coded
    // `false`, and `allow: true` is returned one line EARLIER, from a separate
    // `verdict === 'ok'` test that the mapping never sees.
    const deps = { enabled: true, secret: secretOk, store };
    for (const token of ['a'.repeat(43), 'not-base64!!', 'x', 'ccrc_session', '%%%']) {
      const d = authVerdict(req('GET', '/api/accounts', `${SESSION_COOKIE}=${token}`), deps, 0);
      expect(d.allow, token).toBe(false);
      expect(d.reason, token).toBe('refused');
      expect(d.verdict, token).toBe('expired');
    }
    // A malformed cookie header — `parseCookies` never throws, so garbage lands
    // in the presented-but-unmatched path and is called "signed out". Imprecise,
    // and far cheaper than the alternative.
    const junk = authVerdict(req('GET', '/api/accounts', `${SESSION_COOKIE}=%E0%A4%A`), deps, 0);
    expect(junk).toEqual({ allow: false, verdict: 'expired', reason: 'refused', device: null });
  });

  it('names WHY it allowed — three different facts, never one boolean', () => {
    // `allow: true` has three causes and only ONE of them is "this caller proved
    // who they are". Collapsing them is the "no overloaded null at a seam" rule
    // (CLAUDE.md) broken in the crown-jewel file, and it is load-bearing rather
    // than tidy: `GET /api/auth/status` is EXEMPT and publishes `authed`, so a
    // handler reading that field off `allow` would tell every anonymous browser
    // it was signed in.
    const off = authVerdict(req('GET', '/api/accounts'), { enabled: false, secret: SECRET_UNREAD, store }, 0);
    const exempt = authVerdict(req('GET', '/health'), { enabled: true, secret: secretOk, store }, 0);
    expect(off.reason).toBe('flag-off');
    expect(exempt.reason).toBe('exempt');
    // Both are `allow: true` — which is exactly why the reason has to be there.
    expect([off.allow, exempt.allow]).toEqual([true, true]);
  });

  it('sessionVerdict asks the CREDENTIAL question, skipping both shortcuts', async () => {
    // `/health` is exempt, so `authVerdict` never looks at the cookie. The status
    // route needs the answer anyway, and this is the function that gives it.
    const dir = mkTmp('ccrc-auth-sessionverdict-');
    const live = new SessionStore(path.join(dir, 'sessions.json'));
    await live.load();
    const { token } = await live.create('probe', 3, 1_000);
    const deps = { enabled: true, secret: secretOk, store: live };

    // Exempt route, no cookie: the gate lets it through as `'exempt'`, and the
    // credential question answers `'no-session'` for the very same request.
    expect(authVerdict(req('GET', '/health'), deps, 1_000).reason).toBe('exempt');
    expect(sessionVerdict(req('GET', '/health'), deps, 1_000))
      .toEqual({ allow: false, verdict: 'no-session', reason: 'refused', device: null });

    // Exempt route, LIVE cookie: `'session'`, which is the only value that means
    // a credential verified.
    const withCookie = req('GET', '/health', `${SESSION_COOKIE}=${token}`);
    expect(sessionVerdict(withCookie, deps, 1_000)).toEqual({ allow: true, verdict: 'ok', reason: 'session', device: 'probe' });

    // And it never invents the two shortcuts it exists to skip.
    expect(sessionVerdict(req('GET', '/health'), { ...deps, enabled: false }, 1_000).reason)
      .not.toBe('flag-off');
  });
});

// ── wave 6: the device the gate measured ─────────────────────────────────

describe('GateDecision.device — attribution, never a decision input', () => {
  const req = (method: string, url: string | undefined, cookie?: string): GateRequest =>
    ({ method, routeOptions: { url }, headers: cookie === undefined ? {} : { cookie } });
  const secretOk = { kind: 'ok' as const, secret: { n: 2, r: 8, p: 1, saltB64: '', hashB64: '', generation: 3 } };

  const liveStore = async (): Promise<SessionStore> => {
    const s = new SessionStore(path.join(mkTmp('ccrc-auth-device-'), 'sessions.json'));
    await s.load();
    return s;
  };

  it('carries the session row`s own label on the one arm that verified a credential', async () => {
    const store = await liveStore();
    const { token } = await store.create('Mozilla/5.0 (iPhone)', 3, 1_000);
    const deps = { enabled: true, secret: secretOk, store };
    expect(sessionVerdict(req('GET', '/api/accounts', `${SESSION_COOKIE}=${token}`), deps, 1_000))
      .toEqual({ allow: true, verdict: 'ok', reason: 'session', device: 'Mozilla/5.0 (iPhone)' });
  });

  it('is null on every arm that did NOT verify a credential', async () => {
    // SEVEN construction sites, and each one must SAY it measured nothing
    // rather than omit the field: an optional `device?` would let a site forget
    // it, and a reader cannot tell a forgotten field from a measured absence —
    // which is exactly what a genuinely deviceless allow already means.
    const store = await liveStore();
    const deps = { enabled: true, secret: secretOk, store };
    expect(authVerdict(req('GET', '/api/accounts'), { ...deps, enabled: false }, 1_000))
      .toEqual({ allow: true, verdict: 'ok', reason: 'flag-off', device: null });
    expect(authVerdict(req('GET', '/health'), deps, 1_000))
      .toEqual({ allow: true, verdict: 'ok', reason: 'exempt', device: null });
    expect(sessionVerdict(req('GET', '/api/accounts'), { ...deps, secret: SECRET_UNREAD }, 1_000))
      .toEqual({ allow: false, verdict: 'unconfigured', reason: 'refused', device: null });
    expect(sessionVerdict(req('GET', '/api/accounts'), deps, 1_000))
      .toEqual({ allow: false, verdict: 'no-session', reason: 'refused', device: null });
    expect(sessionVerdict(req('GET', '/api/accounts', `${SESSION_COOKIE}=junk`), deps, 1_000))
      .toEqual({ allow: false, verdict: 'expired', reason: 'refused', device: null });
    expect(NO_SESSION)
      .toEqual({ allow: false, verdict: 'no-session', reason: 'refused', device: null });
  });

  it('never becomes a decision input — allow and reason are unchanged by the label', async () => {
    const store = await liveStore();
    const deps = { enabled: true, secret: secretOk, store };
    const a = await store.create('iPhone', 3, 1_000);
    const b = await store.create('', 3, 1_000);
    const da = sessionVerdict(req('GET', '/api/accounts', `${SESSION_COOKIE}=${a.token}`), deps, 1_000);
    const db = sessionVerdict(req('GET', '/api/accounts', `${SESSION_COOKIE}=${b.token}`), deps, 1_000);
    expect([da.allow, da.reason]).toEqual([db.allow, db.reason]);
    expect(da.device).not.toBe(db.device);
  });

  it('verifyMeasured is the primitive and verify derives — one loop, not two lookups', async () => {
    const store = await liveStore();
    const { token } = await store.create('iPhone', 3, 1_000);
    expect(store.verifyMeasured(token, 3, 1_000)).toEqual({ verdict: 'ok', label: 'iPhone' });
    expect(store.verify(token, 3, 1_000)).toBe('ok');
    // No row matched ⇒ nothing was measured. `null`, never `''`: an empty label
    // is a row that WAS measured and reported nothing — a fact `SessionStore.create`
    // accepts as-is (this test calls it directly with `''`). The login route never
    // produces one in practice — `server.ts`'s `deviceLabel` substitutes
    // `'unknown device'` for a missing/blank user-agent — but the store layer still
    // keeps the two facts distinct rather than leaning on that route's behavior.
    expect(store.verifyMeasured('nope', 3, 1_000)).toEqual({ verdict: 'no-session', label: null });
    expect(store.verifyMeasured(token, 4, 1_000)).toEqual({ verdict: 'expired', label: null });
  });
});

// ── fix round 1, item 1: attribution as a MECHANISM, not a 2-sample check ──
//
// The prior three tests prove "these 7 sites, these 2 labels" — a review
// planted a mutant that denies when the device label contains `'Android'`
// and it left `tsc` clean and the entire suite byte-identical. A sample-based
// test can only be as good as its samples; this is a STRUCTURAL proof instead,
// modelled on `auth-routes.test.ts`'s login-route slice and its
// `trustProxy is settled` scan: read the actual SOURCE, slice out the
// function that decides, strip its comments (this file's prose says
// "device"/"label" constantly — only CODE may count), delete every
// occurrence of the one SAFE write (`device: measured.label` / `label:
// rec.label`, and their `null` twins), and assert nothing with that name is
// left. Any future branch, comparison, or `.includes()` keyed on the label —
// on ANY string, not just the two this file happens to sample — leaves a
// stray `device`/`label` token behind and reds. Verified by replanting the
// reviewer's own mutant (task-53-report.md records the measurement).
describe('device/label never appear in a decision branch — a structural scan, not a sample', () => {
  const gateSrc = readFileSync(path.resolve(__dirname, '../src/auth/gate.ts'), 'utf8');
  const sessionsSrc = readFileSync(path.resolve(__dirname, '../src/auth/sessions.ts'), 'utf8');
  const serverSrc = readFileSync(path.join(srcRoot, 'server.ts'), 'utf8');

  // Comments in this file talk ABOUT device/label constantly; only code counts.
  const stripComments = (s: string): string =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  it('authVerdict never mentions device outside its own two `device: null` literals', () => {
    const at = gateSrc.indexOf('export function authVerdict(');
    expect(at, 'authVerdict not found').toBeGreaterThan(0);
    const end = gateSrc.indexOf('\n\n/**', at);
    expect(end, 'end of authVerdict not found').toBeGreaterThan(at);
    const body = stripComments(gateSrc.slice(at, end));
    // Guard the guard: a slice gone empty (a rename, a moved function) would
    // satisfy every assertion below by having nothing in it.
    expect(body.length, 'the slice must not be empty').toBeGreaterThan(100);
    const stripped = body.replace(/device:\s*null/g, '');
    expect(stripped, 'authVerdict must not reference device outside its own literal')
      .not.toMatch(/\bdevice\b/);
  });

  it('sessionVerdict never branches on device or the measured label — every mention is the one safe write', () => {
    const at = gateSrc.indexOf("if (deps.secret.kind !== 'ok')");
    expect(at, 'sessionVerdict body not found').toBeGreaterThan(0);
    const end = gateSrc.indexOf('\n\n/**', at);
    expect(end, 'end of sessionVerdict not found').toBeGreaterThan(at);
    const body = stripComments(gateSrc.slice(at, end));
    expect(body.length, 'the slice must not be empty').toBeGreaterThan(200);
    const stripped = body.replace(/device:\s*(null|measured\.label)/g, '');
    expect(stripped, 'sessionVerdict must not branch on device').not.toMatch(/\bdevice\b/);
    // This is the assertion the D1/D2 mutants actually trip: `if
    // (measured.label.includes('Android'))` or `if (measured.label === '')`
    // both leave a `label` token here that the one safe pattern above did not
    // consume, regardless of which string the branch was keyed on.
    expect(stripped, 'sessionVerdict must not branch on the measured label').not.toMatch(/\blabel\b/);
  });

  it('verifyMeasured never lets the label decide the verdict — same proof, one layer down', () => {
    const at = sessionsSrc.indexOf("const presented = Buffer.from(sha256hex(token), 'hex');");
    expect(at, 'verifyMeasured body not found').toBeGreaterThan(0);
    const end = sessionsSrc.indexOf('\n\n  /**', at);
    expect(end, 'end of verifyMeasured not found').toBeGreaterThan(at);
    const body = stripComments(sessionsSrc.slice(at, end));
    expect(body.length, 'the slice must not be empty').toBeGreaterThan(100);
    const stripped = body.replace(/label:\s*(null|rec\.label)/g, '');
    expect(stripped, 'verifyMeasured must not branch on label').not.toMatch(/\blabel\b/);
  });

  // ── fix round 2 (final whole-branch review, F5a): the three scans above
  // slice only `authVerdict`/`sessionVerdict`/`verifyMeasured` — the
  // functions that CONSTRUCT a `GateDecision`. A decision keyed on
  // `GateDecision.device` written anywhere ELSE — the `installGate` hook
  // that RECEIVES the decision, or a route handler reading it back out —
  // was outside every one of those slices and would pass all three
  // unnoticed. This is the boundary the guard exists to close: the reviewer
  // named it as the residual, not a hypothetical.
  it('installGate never mentions device or label anywhere in its body — it only ever RECEIVES a decision, never constructs one', () => {
    const at = gateSrc.indexOf('export function installGate(');
    expect(at, 'installGate not found').toBeGreaterThan(0);
    // installGate is the LAST function in gate.ts (verified by the file-level
    // guard below), so there is no `\n\n/**` sentinel to slice against —
    // the rest of the file IS the function body plus its closing brace.
    const body = stripComments(gateSrc.slice(at));
    expect(body.length, 'the slice must not be empty').toBeGreaterThan(200);
    // Unlike the three functions above, installGate has NO safe write to
    // strip out first: it never builds a `GateDecision`, only reads one
    // (`decision.allow`, `decision.verdict`) — so `device`/`label` must not
    // appear here under ANY spelling at all.
    expect(body, 'installGate must not reference device').not.toMatch(/\bdevice\b/);
    expect(body, 'installGate must not reference label').not.toMatch(/\blabel\b/);
  });

  it('installGate really is the last function in gate.ts — the guard above is not slicing past a boundary that moved', () => {
    // Guards the guard above: if a function were added AFTER installGate,
    // `gateSrc.slice(at)` would silently start covering it too (harmless)
    // or, if installGate itself moved earlier, would silently stop covering
    // part of its own body (not harmless) without either failing loudly.
    // This assertion makes "installGate is last" a checked fact, not an
    // assumption the slice above quietly depends on.
    const at = gateSrc.indexOf('export function installGate(');
    const nextFn = gateSrc.indexOf('\nexport function ', at + 1);
    expect(nextFn, 'a function was added after installGate — update the scan above to bound its slice')
      .toBe(-1);
  });

  it('pwaDec (server.ts) — the one ROUTE-LEVEL site reading .device — never branches on it, only hands it to deviceActor', () => {
    // The other place `GateDecision.device` reaches outside gate.ts/sessions.ts
    // at all: `pwaDec` reads `sessionAuth(req).device` to build the dec a
    // human-driven route declares. A future mutant here (e.g. denying a
    // route, or choosing a different `surface`, when the device label
    // matches some string) would be exactly the same defect class the
    // reviewer's `installGate` mutant demonstrated, one file over.
    const at = serverSrc.indexOf('const pwaDec = (');
    expect(at, 'pwaDec not found').toBeGreaterThan(0);
    const end = serverSrc.indexOf('\n\n  /**', at);
    expect(end, 'end of pwaDec not found').toBeGreaterThan(at);
    const body = stripComments(serverSrc.slice(at, end));
    expect(body.length, 'the slice must not be empty').toBeGreaterThan(50);
    // The one safe write: `.device` is passed straight into `deviceActor(…)`
    // and nowhere else — strip that call, then nothing named `device` may
    // remain.
    const stripped = body.replace(/deviceActor\(sessionAuth\(req\)\.device\)/g, '');
    expect(stripped, 'pwaDec must not branch on device').not.toMatch(/\bdevice\b/);
  });
});

/**
 * D-1223 — THE SWEEP'S OWN PROSE, CHECKED AGAINST WHAT THIS FILE DERIVES.
 *
 * Three comments in this file stated "all 55 HTTP routes" and "the 15 exempt
 * ones" long after the tree had grown past both. That is the D-1156 family
 * exactly — a census nothing checks — and the one site of it whose derived
 * value already lives here at runtime, in `ROUTES`. So the pin lives here too
 * rather than in `box-token-census.test.ts`: that file scans prose against a
 * surface it derives BY READING SOURCE, and this count is derived by scanning
 * the route table, which the census would have to duplicate to check. Same
 * design, one more site — `box-token-census.test.ts`'s "HOW TO ADD A SITE" note
 * points here.
 *
 * DIGITS, not the census's number words: these claims are written as numerals,
 * so the two scanners read different alphabets on purpose. The claim lines are
 * kept free of any OTHER digit (a `review R2` had to move off one of them) —
 * every numeral on a scanned line is read as one of the counts asserted.
 *
 * EVERY NEEDLE IS SPELLED SPLIT (`'a ' + 'b'`), the idiom `deviation-refs.test.ts`
 * already uses for the same reason: the corpus being scanned is THIS file, so an
 * unsplit needle matches its own call site and the "exactly one line" guard fires
 * on a file that is perfectly correct. Measured — all three did, first run.
 */
describe('the gate sweep states the route counts it derives', () => {
  const SELF = readFileSync(path.join(here, 'auth-gate.test.ts'), 'utf8');
  const GATE_SRC = readFileSync(path.join(here, '..', 'src', 'auth', 'gate.ts'), 'utf8');
  const httpCount = ROUTES.filter((r) => !isWs(r)).length;
  const exemptHttp = ROUTES.filter((r) => !isWs(r) && EXEMPT.has(key(r))).length;

  /** One line, named by a needle, failing LOUDLY on none or many — an anchor
   *  that stopped matching yields `''`, and `''` has no digits, which would
   *  satisfy every assertion below it vacuously. */
  const claim = (needle: string): string => {
    const hit = SELF.split('\n').filter((l) => l.includes(needle));
    expect(hit.length, `expected exactly one line containing ${needle}`).toBe(1);
    return hit[0]!;
  };
  const digitsIn = (t: string): number[] => [...t.matchAll(/\d+/g)].map((m) => Number(m[0]));

  it('the derived counts are real numbers, not an empty scan', () => {
    expect(httpCount).toBeGreaterThan(50);
    expect(exemptHttp).toBeGreaterThan(5);
    expect(exemptHttp).toBeLessThan(httpCount);
  });

  it('the property loop names the HTTP-route count', () => {
    expect(digitsIn(claim('in one loop ' + 'over all')),
      'the sweep claims to cover a number of routes this file does not derive')
      .toEqual([httpCount]);
  });

  it('the third probe names the whole and the exempt part', () => {
    expect(digitsIn(claim('the assertion ' + 'that covers all')),
      'the third probe states a whole or an exempt count this file does not derive')
      .toEqual([httpCount, exemptHttp]);
  });

  // F7 (D-1302). gate.ts's own module docstring said "all 55 routes" while the
  // tree derived 68 — the SAME defect D-1223's docstring names, at the one copy
  // D-1223 did not reach. It survived because `box-token-census.test.ts` reads
  // number WORDS and this is a numeral, while the scan above reads `SELF`, which
  // is this test file and not gate.ts. One more corpus, same alphabet.
  it("gate.ts's own docstring names the HTTP-route count it stands in front of", () => {
    const hit = GATE_SRC.split('\n').filter((l) => l.includes('stands in front of all'));
    expect(hit.length, 'expected exactly one line in gate.ts claiming a route count').toBe(1);
    expect(digitsIn(hit[0]!),
      'gate.ts claims a route count this tree does not derive').toEqual([httpCount]);
  });

  it('the websocket row names the socket count', () => {
    expect(digitsIn(claim('websockets and ' + 'every HTTP route')),
      'the flag-off claim states a socket count this file does not derive')
      .toEqual([WS_ROUTES.length]);
  });

  it('the scanner-meta comment names the scanned route count', () => {
    expect(digitsIn(claim('scanned + the ' + 'static wildcard')),
      'the scanner-meta comment states a count this file does not derive')
      .toEqual([ROUTES.length]);
  });
});
