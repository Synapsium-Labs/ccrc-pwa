// D-1156: the box-token surface, DERIVED from its own call sites, and every
// prose site that states a count about it checked against that derivation.
//
// WHY THIS EXISTS. Three sites in the tree stated a surface nothing checked.
// Wave 5 corrected the CLAUDE.md one and then MEASURED that nothing held the
// correction: it restored the false sentence and the suite stayed green. It
// deliberately did not write this scanner, because a scanner asserting the truth
// of all three claims reds the build until every site is corrected — so the
// mechanism and the corrections have to land together, in the wave that changes
// the count anyway. This is that wave: it adds `/api/coord/caps`.
//
// THE SET IS NAMED, and that is the whole design (D-1162). The three sites were
// each counting a DIFFERENT thing — "box-token-gated coordination routes"
// (hard-require), "box-token machine lanes" (including the dual-credential GETs
// — five when this note was written in 2026-09, six once the ask lane added
// `GET /api/asks`, and seven once feed joined them — and `/api/notify`), and
// `requireMailToken` call sites alone. A scanner
// demanding one word from all three would be wrong twice. So this file derives
// ONE set — every route handler that CONSULTS the box token, by either
// mechanism, across the three files that register one — and the prose was rewritten
// to speak that set rather than the scanner widened to tolerate three
// vocabularies.
//
// HOW TO ADD A SITE — and the next one is now done. Wave 8 corrected
// `ccd/ccrc-api`'s deliberately-absent block, which stated the ungated set as
// two against the four in `UNGATED` (D-1168), and put it under a scanner. It
// landed in `coord-pause-route.test.ts`'s `enumerations()` rather than here, and
// the reason is the same one that sent D-1223 to `auth-gate.test.ts`: the
// stronger home is the file that already derives the thing being checked.
// `enumerations()` feeds BOTH the count test and the lists-ALL test, so that
// block must now name every door as well as state the count; the recipe this
// note used to prescribe (slice with `passage()`, compare `numeralsIn()` against
// `word(<the derived size>)`) reads number words and nothing else. The rule the
// sites share is unchanged: the number is derived where it is derivable, and the
// prose beside it is checked against that.
//
// THAT NOTE HAS NOW BEEN EXERCISED ONCE, which is the only way to know it is
// true. `auth-gate.test.ts` stated "all 55 HTTP routes" and "the 15 exempt ones"
// where the tree derives 68 and 24 (D-1223) — the same defect family, and it
// took one describe block. It landed THERE rather than here for a reason worth
// copying: that file already derives its count at runtime from the route table,
// and a census scanning it from here would have had to rebuild that table to
// have anything to compare against. The rule the two sites share is "the number
// is derived where it is derivable, and the prose beside it is checked against
// that"; where the derivation already lives decides which file holds the pin.
// That site reads DIGITS, this one reads number words, and each says so.
//
// CORPUS SCOPING, stated so it cannot creep. Repo-root docs plus the source that
// states a census. NOT `docs/superpowers/{plans,specs,programs}`, whose archived
// generations say TWO doors, THREE doors and "all six coordinator write routes"
// BY DESIGN — correcting them would falsify the history the D-N ledger depends
// on. NOT `graphify-out/`, a generated artefact. NOT `ccd/`, which was out of
// scope in wave 6 and is on the coordinator's agent-first deploy lane — its one
// census site, `ccd/ccrc-api`'s deliberately-absent block, was corrected in wave
// 8 and is now scanned by `coord-pause-route.test.ts`'s `enumerations()`, which
// reads the door names and the CAPS cardinal together (D-1168, closed).
import { describe, it, expect } from 'vitest';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { DOCS_PAGE_PREFIX } from '../../shared/docs.js';
import { ccdSource } from './ccdWsHelpers.js';
import { HELPER_ROUTES } from './boxTokenHelperRoutes.js';
import { MANUAL_PATH } from './manualText.js';
import {
  REPO, read, COORD_SRC, SERVER_SRC, UPDATE_SRC, TOKEN_SRC, LEDGER_SRC, LINEAR_PROXY_SRC, LINKING_SRC, CALLS_SRC, REMAINING_SRC, REQUEST_SRC, FLOW_OUTCOME_SRC, GATEWAY_SRC, KIT_OAUTH_SRC, PLAN_SRC, CONTINUITY_SRC, GATE_PATTERNS, registrationsIn, lanesIn, handlerBody, UNGATED_DOORS, SESSION_ONLY_DOORS,
} from './routeRegistrations.js';

/** The Overlord's designation doors' file (Overlord W1 designation A): three session-gated routes and no box-token lane, so no lane source. */
const OVERLORD_SRC = read('server/src/coord/overlordRoutes.ts');
/** The private-name list's doors (Overlord W2, private names B): a routes file of its own with NO box-token lane. Its two doors,
 *  the upload `PUT` and the status read `GET /api/overlord/private-names`, are the operator's and session-gated:
 *  `NAME_LIST_DOORS`. */
const NAME_LIST_SRC = read('server/src/operatorModel/nameListRoutes.ts');
/** The replay quiz's record path (Overlord W1a quiz record): a routes file of its own. Its one box-token lane is the record
 *  door, `POST /api/continuity/quiz-runs`, whose caller is the operator's shell on the fleet box (`ccrc quiz-record`), gated
 *  in its own onRequest; its rule door is the operator's, session-gated with a step-up: `QUIZ_SESSION_DOORS`. */
const QUIZ_SRC = read('server/src/continuity/quizRoutes.ts');

/** The Models sheet's write door (programme model-class-advance, wave R4): `POST /api/models/:lane`, a routes file of its own with NO
 *  box-token lane. The operator's door, session-gated: `MODELS_DOORS`. (The read beside it, `GET /api/models/:lane`, is in `server.ts`.) */
const MODELS_SRC = read('server/src/laneModelsRoutes.ts');
/** The approval census's read (approvals PR 1, Task 1.4): `GET /api/approvals/census`, a routes file of its own with NO box-token
 *  lane. The operator's read, session-gated: `APPROVAL_CENSUS_DOORS`. */
const APPROVAL_CENSUS_SRC = read('server/src/coord/approvalCensusRoutes.ts');
/** The artifact tier's listener (native Docs HTML artifacts X5, A1.3): four `GET` doors on an instance of its own, NEVER the console's.
 *  No box token, no cookie and no session: `ARTIFACT_DOORS`. */
const ARTIFACT_SRC = read('server/src/artifacts/routes.ts');

/** The one-time pass over the delegation broker's unmeasured records (session helpers S2, D-8874): `GET` and `POST
 *  /api/coord/delegation-backfill`, a routes file of its own with NO box-token lane. The operator's, session-gated:
 *  `DELEGATION_BACKFILL_DOORS`. */
const DELEGATION_BACKFILL_SRC = read('server/src/coord/delegationBackfillRoutes.ts');

/** The decision-model doors (Overlord W2, decision model B): a routes file of its own with NO box-token lane. Its six registrations
 *  on five paths, the read, arm, off, ceiling and the key's `PUT` and `DELETE`, are the operator's and session-gated:
 *  `DECISION_MODEL_DOORS`. */
const DECISION_MODEL_SRC = read('server/src/coord/decisionModelRoutes.ts');
/** The label card doors (Overlord W2, the label queue): a routes file of its own with NO box-token lane. The read and the answer are
 *  the operator's, behind the account gate: `LABEL_DOORS`. */
const LABEL_SRC = read('server/src/coord/labelCardRoutes.ts');
const GATE_SRC = read('server/src/auth/gate.ts');
const README = read(MANUAL_PATH);
const CLAUDE_MD = read('CLAUDE.md');
const AUTH_GATE_TEST = read('server/test/auth-gate.test.ts');
const CCD_SRC = ccdSource();

/** The box frames recipe's read (Desktop polish wave 187; review 4069's F6): `GET /api/testbox/frames`, a routes file of its
 *  own whose box-token check is COMPOSED in `coord/routes.ts` and handed in (`registerTestboxFramesRoute(app, { boxToken })`).
 *  The helper's call is that route's registration there, read from the one table of helper routes, `boxTokenHelperRoutes.ts`,
 *  which `coord-token.test.ts` reads too (review 4086's F-F), so the check in its arguments is credited to the frames read and
 *  not to `GET /api/testbox`, the status read registered above it. Each row is held to its own file below. */
const HELPER_KEYS = new Set(Object.values(HELPER_ROUTES).map((r) => r.key));
/** `lanesIn` with the helper calls of `HELPER_ROUTES` counted as registrations, so each slice runs to the next of either. */
const lanesWithHelpersIn = (src: string): string[] => {
  const helpers = [...src.matchAll(/\b(register\w+)\(app\b/g)].filter((m) => HELPER_ROUTES[m[1]!] !== undefined)
    .map((m) => ({ key: HELPER_ROUTES[m[1]!]!.key, at: m.index! }));
  const starts = [...registrationsIn(src), ...helpers].sort((x, y) => x.at - y.at);
  return starts.filter(({ at }, i) => GATE_PATTERNS.some((re) => re.test(src.slice(at, starts[i + 1]?.at ?? src.length)))).map((s) => s.key);
};
const COORD_SLICED = lanesWithHelpersIn(COORD_SRC);
const COORD_LANES = COORD_SLICED.filter((k) => !HELPER_KEYS.has(k));
/** The helper routes whose composed check consults the box token: the frames read's one. */
const TESTBOX_FRAMES_LANES = COORD_SLICED.filter((k) => HELPER_KEYS.has(k));
const UPDATE_LANES = lanesIn(UPDATE_SRC);
const TOKEN_LANES = lanesIn(TOKEN_SRC);
const LEDGER_LANES = lanesIn(LEDGER_SRC);
const LINEAR_PROXY_LANES = lanesIn(LINEAR_PROXY_SRC);
const LINKING_LANES = lanesIn(LINKING_SRC);
const CALLS_LANES = lanesIn(CALLS_SRC);
const REMAINING_LANES = lanesIn(REMAINING_SRC);
/** The coordinator's request doors (Overlord W2 coordinator doors, `coord/requestRoutes.ts`): four box-token lanes, each handler
 *  opening with its own `requireMailToken(req` check. */
const REQUEST_LANES = lanesIn(REQUEST_SRC);
/** The flow outcome door (Flows wave 3b, `flows/outcomeRoute.ts`): one box-token lane, its handler opening with its own
 *  `requireMailToken(req` check. */
const FLOW_OUTCOME_LANES = lanesIn(FLOW_OUTCOME_SRC);
/** The credential gateway's two doors (Kit W4, `kit/gatewayRoutes.ts`): box-token lanes, each registration passing its own
 *  `checkMailToken` verdict to its `onRequest`, then the launch credential decides. */
const GATEWAY_LANES = lanesIn(GATEWAY_SRC);
const PLAN_LANES = lanesIn(PLAN_SRC);
const CONTINUITY_LANES = lanesIn(CONTINUITY_SRC);
const QUIZ_LANES = lanesIn(QUIZ_SRC);
/** The Overlord's inbox doors (Overlord W1, inbox piece), a routes file of its own beside `overlordRoutes.ts`, which registers only the
 *  operator's session-gated doors: three box-token machine lanes, each behind the Overlord gate. */
const OVERLORD_INBOX_SRC = read('server/src/coord/overlordInboxRoutes.ts');
const OVERLORD_INBOX_LANES = lanesIn(OVERLORD_INBOX_SRC);
/** The Overlord's history door (Overlord W1, PR B1), a routes file of its own beside the inbox's: one box-token machine lane behind
 *  the Overlord gate. */
const OVERLORD_HISTORY_SRC = read('server/src/coord/overlordHistoryRoutes.ts');
const OVERLORD_HISTORY_LANES = lanesIn(OVERLORD_HISTORY_SRC);
/** The Overlord's cursor read of the sequence (Overlord W1, sequence C), a routes file of its own beside the history's: one box-token
 *  machine lane behind the Overlord gate. */
const OVERLORD_SEQUENCE_SRC = read('server/src/coord/overlordSequenceRoutes.ts');
const OVERLORD_SEQUENCE_LANES = lanesIn(OVERLORD_SEQUENCE_SRC);
const OVERLORD_BOARD_SRC = read('server/src/coord/overlordBoardRoutes.ts');
const OVERLORD_BOARD_LANES = lanesIn(OVERLORD_BOARD_SRC);
/** The Overlord's reader doors (Overlord W2r PR 1, C94), a routes file of its own beside the board's: five box-token machine lanes,
 *  each behind the Overlord gate, and nothing else. */
const OVERLORD_READER_SRC = read('server/src/coord/overlordReaderRoutes.ts');
const OVERLORD_READER_LANES = lanesIn(OVERLORD_READER_SRC);
/** The name pool's two doors (delegated rulings PR 13), a routes file of its own beside the readers': two box-token machine lanes,
 *  each behind the Overlord gate, and nothing else. */
const OVERLORD_NAME_POOL_SRC = read('server/src/coord/overlordNamePoolRoutes.ts');
const OVERLORD_NAME_POOL_LANES = lanesIn(OVERLORD_NAME_POOL_SRC);
// The research ask door (Overlord W2r PR 3, C93, C95): one box-token lane in a routes file of its own.
const OVERLORD_RESEARCH_SRC = read('server/src/coord/overlordResearchRoutes.ts');
const OVERLORD_RESEARCH_LANES = lanesIn(OVERLORD_RESEARCH_SRC);
/** The Overlord's act read and its Seen door (Overlord W2, act reads A), a routes file of its own: the read is its one box-token
 *  lane (a dual-credential read, IN EXEMPT) and the Seen door is the operator's, behind the account gate: `ACT_DOORS`. */
const ACT_SRC = read('server/src/coord/overlordActRoutes.ts');
const ACT_LANES = lanesIn(ACT_SRC);
/** The coordinator's doors of comments on a document section (spec 2026-11-30 §7, SC3), a routes file of its own, registered from
 *  `server.ts`: three box-token machine lanes (the list, the read and the answer), each handler opening with its own
 *  `requireMailToken(req` check, then attribution and `claimsProgramme`. The reader's doors beside them are no lanes. */
const DOC_COMMENT_COORD_SRC = read('server/src/coord/docCommentsCoordRoutes.ts');
const DOC_COMMENT_COORD_LANES = lanesIn(DOC_COMMENT_COORD_SRC);
/** A session's work state (collaboration section 3, Task 4), a routes file of its own, registered from `server.ts`: its POST is a
 *  box-token lane, and its GET an exempt-but-authenticated read (a session OR the box token), both checking the token in their own
 *  `onRequest`; both IN EXEMPT, and nothing else is registered there. */
const WORK_STATE_SRC = read('server/src/continuity/workStateRoutes.ts');
const WORK_STATE_LANES = lanesIn(WORK_STATE_SRC);
const ALL_LANES = [...COORD_LANES, ...lanesIn(SERVER_SRC), ...UPDATE_LANES, ...TOKEN_LANES, ...LINEAR_PROXY_LANES, ...LEDGER_LANES, ...LINKING_LANES, ...CALLS_LANES, ...REMAINING_LANES, ...REQUEST_LANES, ...FLOW_OUTCOME_LANES, ...GATEWAY_LANES, ...PLAN_LANES, ...CONTINUITY_LANES, ...QUIZ_LANES, ...OVERLORD_INBOX_LANES, ...OVERLORD_HISTORY_LANES, ...OVERLORD_SEQUENCE_LANES, ...OVERLORD_BOARD_LANES, ...OVERLORD_READER_LANES, ...OVERLORD_NAME_POOL_LANES, ...OVERLORD_RESEARCH_LANES, ...TESTBOX_FRAMES_LANES, ...ACT_LANES, ...DOC_COMMENT_COORD_LANES, ...WORK_STATE_LANES];
/** The box-token machine lanes gate.ts counts first (#1444, PL3): the coordination routes, the Linear proxy's and the programme
 *  ledgers', before `/api/notify`, `/api/pools/epoch` and the update projection read join them in the total. */
const MACHINE_LANES = [...COORD_LANES, ...LINEAR_PROXY_LANES, ...LEDGER_LANES, ...LINKING_LANES, ...CALLS_LANES, ...REMAINING_LANES, ...REQUEST_LANES, ...FLOW_OUTCOME_LANES, ...GATEWAY_LANES, ...PLAN_LANES, ...CONTINUITY_LANES, ...QUIZ_LANES, ...OVERLORD_INBOX_LANES, ...OVERLORD_HISTORY_LANES, ...OVERLORD_SEQUENCE_LANES, ...OVERLORD_BOARD_LANES, ...OVERLORD_READER_LANES, ...OVERLORD_NAME_POOL_LANES, ...OVERLORD_RESEARCH_LANES, ...TESTBOX_FRAMES_LANES, ...ACT_LANES, ...DOC_COMMENT_COORD_LANES, ...WORK_STATE_LANES];

/** The one session-only write that cannot be harvested, with the reason stated so
 *  it is a recorded exception rather than a retyped list. `SESSION_ONLY` lives in
 *  a file that scans `coord/routes.ts` alone, and this route is registered in
 *  `server.ts`, so it is ABSENT there BY MEASUREMENT rather than by oversight —
 *  that file's own docstring says so. If the scan there widens to `server.ts`,
 *  this literal comes out and the harvest covers it. */
const KICKOFF = '/api/sessions/:id/kickoff';

/** The archive door (workspace lifecycle wave 2, spec §5.2). With `{programme:'end'}` it ends a coordinator's open
 *  runs through the abandon door's own decision, so it is a coordination WRITE — session-gated, no box token (D-282's
 *  argument: the token's holder is the coordinator being archived). Registered in `server.ts`, so `SESSION_ONLY`
 *  cannot see it, for the kickoff route's reason; named here beside it. */
const ARCHIVE = '/api/sessions/:id/archive';

/** The digest's correction door (coordinator-first routing plan Task 17, D-5300, D-5493 (6)). It queues the operator's sentence as
 *  durable system mail to a coordinator, so it is a coordination WRITE — session-gated, no box token (the operator's
 *  door, like the kickoff route). Registered in `server.ts`, so `SESSION_ONLY` cannot see it, for the kickoff route's
 *  reason; named here beside it. */
const DIGEST_CORRECT = '/api/digest/correct';

/** The console's prompt route (Overlord W1 private store B, Task 5). For the designated session it records the operator's message and
 *  queues the nudge as system mail, so it is a coordination WRITE — session-gated, no box token (the operator's door). Registered in
 *  `server.ts`, so `SESSION_ONLY` cannot see it, for the kickoff route's reason; named here beside it. */
const PROMPT = '/api/sessions/:id/prompt';

/** Every coordination write the bullet must describe as carrying no box token. */
/** The update control plane's session-only routes (design 2026-09-20 §12 census
 *  step (b): all six of §12's session routes — W2's four and wave 5's two moves). Registered from `server/src/update/routes.ts`,
 *  which `coord-pause-route.test.ts`'s `SESSION_ONLY` harvest cannot see for the
 *  kickoff route's reason. Hand-kept for the NAMES only: the update-surface
 *  describe below derives the same set from the file and compares in both
 *  directions, so a route there cannot join or leave without this literal
 *  moving. */
const UPDATE_DOORS = ['/api/updates', '/api/updates/intent', '/api/updates/refresh', '/api/updates/ack',
  '/api/updates/apply', '/api/updates/rollback'];

/** The box-token lifecycle's two routes (spec 4.6), registered from
 *  `server/src/token/routes.ts`, which no harvest above can see. Hand-kept for the
 *  NAMES only, like `UPDATE_DOORS`: the token-surface describe below derives the
 *  file's registrations and compares in both directions. `CODE_DOORS` authenticate
 *  by a single-use code the server issued itself (EXEMPT, reason 7); `TOKEN_DOORS`
 *  are session-only. Neither consults the box token. */
const CODE_DOORS = ['/api/token/claim'];
const TOKEN_DOORS = ['/api/token/rotate'];

/** The programme ledgers' operator doors (plan PL4): the waiting list, a programme's goals, the tick (which queues
 *  system mail to the coordinator) and the dismiss. Registered by `registerLedgerOperatorRoutes` in `coord/ledgersRoutes.ts`
 *  and called from `server.ts` beside `/api/digest/correct`, so `SESSION_ONLY` cannot see them, for the kickoff route's
 *  reason. Hand-kept for the NAMES only: the ledgers describe below derives the same set from the file and compares in both
 *  directions, so a route there cannot join or leave without this literal moving. */
// …and the secret's own route (plan PL6), a credential act: the account gate with a step-up, still no box token.
// …and D-8076's act and decline of an end-request item: the operator's Abandon run and Keep the run, session only, no box token.
// …and D-8194's read of one item by its id, whatever its state and age: session only, no box token.
// …and D-8126's Seen on a big call (`/api/calls/:id/seen`), the operator's, session only, no box token.
const LEDGER_OPERATOR_DOORS = ['/api/waiting', '/api/items/:id', '/api/items/:id/tick', '/api/items/:id/dismiss', '/api/items/:id/act', '/api/items/:id/decline', '/api/calls/:id/seen', '/api/items/:id/secret', '/api/programmes/:slug/secrets', '/api/programmes/:slug/secrets/:slot',
  // The portfolio (Overlord W1): the operator's read and the rank door.
  '/api/portfolio', '/api/portfolio/rank',
  // The goal-conflict ruling door (Overlord W2 overlaps B): the operator rules a pair; it works dark and records `flag-off`.
  '/api/programme-pairs/rule',
  // The answer marks (Overlord W1): the operator's two marks on a Waiting on you row; they work dark and record `flag-off`.
  '/api/answer-marks',
  // The ratify door (Overlord W1, portfolio B): the operator ratifies a goals version; it takes the account gate, so dark it refuses.
  '/api/programmes/:slug/goals/ratify',
  // Programme lifecycle W2: the operator's start, state and hand-over doors; the start takes the account gate, the state door's
  // pause works dark (`flag-off`) and its other edges and the hand-over take the step-up.
  '/api/programmes', '/api/programmes/:slug/state', '/api/programmes/:slug/coordinator',
  // Programme lifecycle W3: the backfill door; it previews with the session alone and applies behind the step-up.
  '/api/programmes/decisions'];

/** The continuity routes file's session-gated doors (Overlord W1a, the timers piece, slug continuity-session-doors-list):
 *  every door `continuity/routes.ts` registers beyond its box-token lanes (`CONTINUITY_LANES`), whichever piece adds it. The
 *  operator's read and cancel of a session's timers today; renewal hand-offs' `POST /api/sessions/:id/renew` joins it when it
 *  lands. Hand-kept for the NAMES only, like `LEDGER_OPERATOR_DOORS`: the describe below derives the file's registrations and
 *  compares in both directions, and none consults the box token or sits in EXEMPT. Because `lanesIn` slices the file from
 *  each registration to the next, no helper that calls `checkMailToken(` may sit below the file's last registration. */
// The renewal backstop's two doors (Overlord W1 renewal readings A): one path, listed once per registration (GET and POST).
const CONTINUITY_SESSION_DOORS = ['/api/sessions/:id/timers', '/api/sessions/:id/timers/:timerId/cancel',
  '/api/continuity/renewal-backstop', '/api/continuity/renewal-backstop',
  // The renewal hand-offs (Overlord W1a, Tasks 1 and 4): the operator's Renew now, and the Setting "when soft renewals happen".
  // `/api/coord/renewal-mode` twice: its GET and its POST are two registrations of the one path.
  '/api/sessions/:id/renew', '/api/coord/renewal-mode', '/api/coord/renewal-mode',
  // The renewal readings PR H: the operator's read of the standing account holds and the clear of one.
  '/api/continuity/account-holds', '/api/continuity/account-holds/:lane/clear'];

/** The Overlord's designation doors (Overlord W1 designation A and C, `coord/overlordRoutes.ts`): the read, and Start and retire on the
 *  one path (`POST` and `DELETE /api/overlord/designate`). The operator's, behind the account gate and a step-up on the two writes, no
 *  box token, none in EXEMPT. Hand-kept for the NAMES only, like `LEDGER_OPERATOR_DOORS`: the describe below derives the file's
 *  registrations and compares in both directions. */
const OVERLORD_OPERATOR_DOORS = ['/api/overlord/designation', '/api/overlord/designate',
  // the Settings doors (Overlord W1 designation C): the model class and the account set, the same gate, a step-up for `fable` and a widening
  '/api/overlord/model', '/api/overlord/account-set',
  // designation B: Rebind (a step-up) and Restart (a recovery, no step-up)
  '/api/overlord/rebind', '/api/overlord/restart',
  '/api/overlord/ladder', '/api/overlord/readiness',
  // the operator's read of the invariant monitor (Overlord W1 sequence C): the session gate, no box token, no step-up
  '/api/overlord/invariants',
  // the act journal's signed head (Overlord W2, act journal A): the session gate, no box token, no step-up, a read that writes nothing
  '/api/overlord/act-head',
  '/api/overlord/rung', '/api/overlord/pause', '/api/overlord/latches/:cause/clear',
  // the console's witness exchange (Overlord W1 authority journal, Task 6): the account gate, no step-up, no box token
  '/api/overlord/witness',
  // Confirm the restore (authority journal C): the guard's state, and the door behind the step-up
  '/api/overlord/restore', '/api/overlord/restore/confirm',
  // the start consent (auto-start PR 1): the account gate, on behind the step-up, off and Try again with none, no box token
  '/api/overlord/auto-start',
  // the chat's two reads (Overlord W1 chat): the account gate with no cap, no step-up, no box token
  '/api/overlord/chat', '/api/overlord/chat/earlier'];

/** The private-name list's doors (Overlord W2, private names B), one path registered twice, `PUT` and `GET`: hand-kept for the
 *  NAMES only, compared with the file's registrations in both directions below. Neither consults the box token or sits in
 *  EXEMPT. */
const NAME_LIST_DOORS = ['/api/overlord/private-names', '/api/overlord/private-names'];

/** The replay quiz's rule door (Overlord W1a quiz record): the operator confirms or discards a recorded run, behind a session
 *  and the account gate's step-up. Hand-kept for the NAME only, compared with the quiz file's registrations in both directions
 *  below; it consults no box token and does not sit in EXEMPT. */
const QUIZ_SESSION_DOORS = ['/api/continuity/quiz-runs/:id/rule', '/api/continuity/quiz-runs/:id/withdraw'];

/** The Models sheet's write door (programme model-class-advance, wave R4), registered from `server/src/laneModelsRoutes.ts`, which no
 *  harvest above can see: `POST /api/models/:lane`, revert of one class. Hand-kept for the NAME only, like
 *  `NAME_LIST_DOORS`: the describe below derives the file's registrations and compares in both directions. The operator's, behind the
 *  session gate, no box token, in no EXEMPT table. */
const MODELS_DOORS = ['/api/models/:lane'];

/** The approval census's read (approvals PR 1, Task 1.4), registered from `server/src/coord/approvalCensusRoutes.ts`, which no harvest
 *  above can see: counts and redacted rows, never an input. Hand-kept for the NAME only, like `MODELS_DOORS`: the describe below
 *  derives the file's registrations and compares in both directions. The operator's, behind the session gate, no box token, in no
 *  EXEMPT table. */
const APPROVAL_CENSUS_DOORS = ['/api/approvals/census'];

/** The artifact listener's four doors (X5 A1.3, spec 3.4), registered from `server/src/artifacts/routes.ts` on the artifact tier's OWN
 *  Fastify instance, never the console's: the console's auth gate never sees them, so they are in no EXEMPT table and no
 *  `SESSION_ONLY_ALL` list. They take no box token, no cookie and no session: a path's capability token is the whole credential, and
 *  A1 answers the identical 404 on every one. Hand-kept for the NAME only, like `MODELS_DOORS`: the describe below derives the file's
 *  registrations and compares in both directions. */
const ARTIFACT_DOORS = ['/', '/a/:token', '/c/:token/*', '/clear'];

/** The one-time pass's door (session helpers S2, D-8874), registered from `server/src/coord/delegationBackfillRoutes.ts`, which no harvest
 *  above can see: the dry run (`GET`) and the pass or its undo (`POST`), one path registered twice, so listed once per registration and
 *  compared with the file's registrations in both directions below. The operator's, behind the session gate, no box token, in no EXEMPT
 *  table; the pass also refuses while sign-in is dark. */
const DELEGATION_BACKFILL_DOORS = ['/api/coord/delegation-backfill', '/api/coord/delegation-backfill'];

/** The decision-model doors (Overlord W2, decision model B): five paths, the key's registered twice (`PUT` and `DELETE`), listed once per
 *  registration and compared with the file's registrations in both directions below. None consults the box token or sits in EXEMPT. */
const DECISION_MODEL_DOORS = ['/api/decision-model', '/api/decision-model/rows/:id/arm', '/api/decision-model/rows/:id/off',
  '/api/decision-model/rows/:id/ceiling', '/api/decision-model/key', '/api/decision-model/key'];

/** The label card doors (Overlord W2, the label queue): the read and the answer, compared with the file's registrations in both
 *  directions below. Neither consults the box token or sits in EXEMPT; both ask the account gate. */
const LABEL_DOORS = ['/api/labels', '/api/labels/:id'];

/** The act doors' one session-gated door (Overlord W2, act reads A): the operator's Seen on an act, compared with the file's
 *  registrations less its one lane, the read, in both directions below. It consults no box token and sits in no EXEMPT row. */
const ACT_DOORS = ['/api/acts/:id/seen'];

/** Every session-only route the bullet must describe as carrying no box token. */
const SESSION_ONLY_ALL = [...SESSION_ONLY_DOORS, KICKOFF, ARCHIVE, DIGEST_CORRECT, PROMPT, ...LEDGER_OPERATOR_DOORS, ...UPDATE_DOORS, ...TOKEN_DOORS,
  ...CONTINUITY_SESSION_DOORS, ...OVERLORD_OPERATOR_DOORS, ...NAME_LIST_DOORS, ...QUIZ_SESSION_DOORS,
  ...DECISION_MODEL_DOORS, ...DELEGATION_BACKFILL_DOORS, ...MODELS_DOORS,...APPROVAL_CENSUS_DOORS, ...LABEL_DOORS, ...ACT_DOORS];

/** Number words, index-addressed. Starts the SCAN at `two` for the same reason
 *  `coord-pause-route.test.ts`'s `CARD_RE` does: `one` and `zero` are ordinary
 *  prose — README's own auth paragraph says "for one deploy generation" about
 *  something else entirely — and a scanner that read them would fire on
 *  sentences making no claim about this surface at all. */
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty', 'twenty-one', 'twenty-two', 'twenty-three', 'twenty-four',
  'twenty-five', 'twenty-six', 'twenty-seven', 'twenty-eight', 'twenty-nine', 'thirty', 'thirty-one', 'thirty-two',
  'thirty-three', 'thirty-four', 'thirty-five', 'thirty-six',
  // W3 Q3f (D-7030): the surface grew to thirty-eight with the question family's claimant pair.
  'thirty-seven', 'thirty-eight',
  // Test box plan TB9 (D-7554): forty with the test box's read and its tools sync, which take a session or the token.
  'thirty-nine', 'forty',
  // Landing order wave 5e: forty-one with GET /api/landing, a plain requireMailToken lane.
  'forty-one',
  // The Linear proxy (#1444, plan task LK9) and the programme ledgers (PL3): fifty-five machine lanes and fifty-eight in all.
  'forty-two', 'forty-three', 'forty-four', 'forty-five', 'forty-six', 'forty-seven', 'forty-eight', 'forty-nine',
  'fifty', 'fifty-one', 'fifty-two', 'fifty-three', 'fifty-four', 'fifty-five', 'fifty-six', 'fifty-seven', 'fifty-eight',
  // Landing order wave 5f: the two attributed landing writes, fifty-seven machine lanes and sixty in all.
  'fifty-nine', 'sixty',
  // Delegation wave 5 PR8: the lease parent's Retain, fifty-eight machine lanes and sixty-one in all.
  'sixty-one',
  // D-8071: GET /api/runs/:id/record, a session-or-token read: sixty-two machine lanes in all.
  'sixty-two',
  // D-8141: POST /api/linear/proxy/issues/:id/links, a box-token lane: sixty-three machine lanes in all.
  'sixty-three',
  // D-8076: POST /api/runs/:id/end-request, a plain requireMailToken lane in the ledgers file: sixty-four machine lanes in all.
  'sixty-four',
  // D-8147: GET /api/linking, a box-token lane in the linking file: sixty-five machine lanes in all.
  'sixty-five',
  // D-8126: GET /api/programmes/:slug/goals, a session-or-token read in the ledgers file: sixty-six machine lanes in all.
  'sixty-six',
  // D-8126: POST /api/coord/programmes/:slug/calls, a box-token lane in the call record's file: sixty-seven machine lanes in all.
  'sixty-seven',
  // D-8181: the plan verbs' seven (`GET /api/programmes/:slug/plan`, a session-or-token read, and six box-token writes) in the plan file: seventy-four machine lanes in all.
  'sixty-eight', 'sixty-nine', 'seventy', 'seventy-one', 'seventy-two', 'seventy-three', 'seventy-four',
  // Overlord W1a: POST /api/sessions/:id/start, the hook's start report, a box-token lane in the continuity file: seventy-five machine lanes in all.
  'seventy-five',
  // Overlord W1a, the card piece: GET /api/sessions/:id/card, a session's own card, a box-token lane in the continuity file: seventy-six machine lanes in all.
  'seventy-six',
  // Overlord W1a, the notes piece: the note door's three lanes in the continuity file: seventy-nine machine lanes in all.
  'seventy-seven', 'seventy-eight', 'seventy-nine',
  // Overlord W1a, the timers piece: the session's three timer doors, box-token lanes in the continuity file: eighty-two machine lanes in all.
  'eighty', 'eighty-one', 'eighty-two',
  // Overlord W1a, the probes piece: the probe door's two lanes in the continuity file: eighty-four machine lanes in all.
  'eighty-three', 'eighty-four',
  // Overlord W1 sandbox: POST /api/sessions/:id/start/loads, the hook's loads report, a box-token lane in the continuity file: eighty-five machine lanes in all.
  'eighty-five',
  // Overlord W2 remaining work A: POST /api/coord/programmes/:slug/remaining, a box-token lane in the remaining-work door's file: eighty-six machine lanes in all.
  'eighty-six',
  // Programme work map WM0: POST /api/programmes/:slug/plan/phases/refs (`plan phase-ref`), a box-token lane in the plan file: eighty-seven machine lanes in all.
  'eighty-seven',
  // D-8183: the inbound path's two (`POST /api/programmes/:slug/plan/take` and `POST /api/teams/:team/plan/triage`) in the plan file: eighty-nine machine lanes in all.
  'eighty-eight', 'eighty-nine',

  // Overlord W1a quiz record: POST /api/continuity/quiz-runs, the operator's record door, a box-token lane in the quiz file: ninety machine lanes in all.
  // Overlord W1 door process A1: POST /api/sessions/:id/act-key, the door process's claim, a box-token lane in the continuity file: ninety-one machine lanes in all.
  'ninety', 'ninety-one',
  // Programme work map WM1: POST /api/programmes/:slug/plan/tickets/done (`plan ticket-done`), a box-token lane in the plan file: ninety-two machine lanes in all.
  'ninety-two',
  // Overlord W1 door process B1: POST /api/sessions/:id/report, the hook's report door, a box-token lane in the continuity file: ninety-three machine lanes in all.
  'ninety-three',
  // D-8186: POST /api/teams/:team/plan/map (`plan map-propose`), the per-team migration's map, a box-token lane in the plan file: ninety-four machine lanes in all.
  'ninety-four',
  // D-8808: POST /api/linking/suggest, a coordinator's suggestion of a team, a box-token lane in the linking file: ninety-five machine lanes in all.
  'ninety-five',
  // D-8809: POST /api/linking/confirm, the Overlord's confirm of a team candidate, a box-token lane in the linking file: ninety-six machine lanes in all.
  'ninety-six',
  // Run 3212: POST /api/continuity/quiz-runs/:id/confirm (the weekly timer's unattended confirmation), POST
  // /api/continuity/quiz-status (its tick report) and POST /api/continuity/quiz-baseline/live (the coordinator's Live on the
  // baseline), three box-token lanes in the quiz file: ninety-nine machine lanes in all.
  'ninety-seven', 'ninety-eight', 'ninety-nine',
  // The Overlord's inbox doors (W1 inbox piece): GET /api/overlord/inbox, GET /api/overlord/messages/:id and POST
  // /api/overlord/messages/:id/acknowledge, three box-token lanes in the inbox routes file: one hundred and two in all.
  'one hundred', 'one hundred and one', 'one hundred and two',
  // The Overlord's history door (W1, PR B1): POST /api/overlord/history, a box-token lane in the history routes file: one hundred and three in all.
  'one hundred and three',
  // Programme lifecycle W2: POST /api/programmes/:slug/end-proposal, a box-token lane, and the two session-or-token reads
  // GET /api/programmes/:slug/history and GET /api/sessions/:id/programme, in the ledgers file: one hundred and six in all.
  'one hundred and four', 'one hundred and five', 'one hundred and six',
  // The Overlord's cursor read of the sequence (W1 sequence C): GET /api/overlord/sequence, a box-token lane in the sequence routes file: one hundred and seven in all.
  'one hundred and seven',
  // The Overlord's board (W1, PR B2): GET /api/overlord/board, a box-token lane in the board routes file: one hundred and eight in all.
  'one hundred and eight',
  // The box frames recipe's read (Desktop polish wave 187): GET /api/testbox/frames, its check composed in coord/routes.ts: one hundred and nine in all.
  'one hundred and nine',
  // The coordinator's request doors (Overlord W2 coordinator doors): POST /api/requests/:id/ack, /decline, /blocked and /failed, box-token lanes in the request routes file: one hundred and thirteen in all.
  'one hundred and ten', 'one hundred and eleven', 'one hundred and twelve', 'one hundred and thirteen',
  // The act read (Overlord W2, act reads A): GET /api/acts, a dual-credential box-token lane in the act routes file: one hundred and fourteen in all.
  'one hundred and fourteen',
  // Flows wave 3b: POST /api/coord/programmes/:slug/flow-outcome, a coordinator's flow outcome, a box-token lane in the Flows
  // module's outcome file: one hundred and twelve machine lanes, one hundred and fifteen in all.
  'one hundred and fifteen',
  // The coordinator's comment doors (section comments SC3): GET /api/programmes/:slug/doc-comments, POST /api/doc-comments/:id/read
  // and /answer, box-token lanes in the comment coordinator routes file: one hundred and fifteen machine lanes, one hundred and
  // eighteen in all.
  'one hundred and sixteen', 'one hundred and seventeen', 'one hundred and eighteen',
  // The credential gateway (Kit W4): POST /api/gateway/tools and POST /api/gateway/call, box-token lanes in the Kit module's
  // gateway routes file: one hundred and seventeen machine lanes, one hundred and twenty in all.
  'one hundred and nineteen', 'one hundred and twenty',
  // The Overlord's reader doors (W2r PR 1, C94): POST /api/overlord/docs, GET /api/overlord/items/:id, GET
  // /api/overlord/programmes/:slug/story, GET /api/overlord/landing and GET /api/overlord/feed, box-token lanes in the reader
  // routes file: one hundred and twenty-two machine lanes, one hundred and twenty-five in all.
  'one hundred and twenty-one', 'one hundred and twenty-two', 'one hundred and twenty-three', 'one hundred and twenty-four',
  'one hundred and twenty-five',
  // The name pool's two doors (delegated rulings PR 13): GET /api/overlord/name-pool/:askId and POST /api/overlord/name-pool,
  // box-token lanes in the name pool routes file: one hundred and twenty-four machine lanes, one hundred and twenty-seven in all.
  'one hundred and twenty-six', 'one hundred and twenty-seven',
  // The research ask door (Overlord W2r PR 3): POST /api/overlord/research, a box-token lane in the research routes file: one
  // hundred and twenty-five machine lanes, one hundred and twenty-eight in all.
  'one hundred and twenty-eight',
  // The work state's two doors (collaboration section 3): POST /api/sessions/:id/work-state, a box-token lane, and GET
  // /api/sessions/:id/work-state, an exempt-but-authenticated read, both in the work state routes file: one hundred and
  // twenty-seven machine lanes, one hundred and thirty in all.
  'one hundred and twenty-nine', 'one hundred and thirty',
  // The one attached-issues capture (linear-hierarchy wave 8): POST /api/linking/attached-capture, a coordinator's box-token lane
  // in the linking file: one hundred and twenty-eight machine lanes, one hundred and thirty-one in all.
  'one hundred and thirty-one'];
// D-2168: LONGEST FIRST, not numeric order. A JS alternation is leftmost-first,
// so with `twenty` ahead of `twenty-one` the shorter branch wins and `\b` ends
// the match at the hyphen — `twenty-one` scanned as `twenty`, and `twenty-two`
// as two tokens. Sorting by descending length makes every hyphenated form try
// before the bare word it starts with. `word()` is untouched, deliberately:
// widening it would change what a count MEANS rather than how it is read.
const SCAN_RE = new RegExp(
  `\\b(${[...WORDS.slice(2)].sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');

// A CONSTRAINT ON PROSE INSIDE THE SCANNED PASSAGES, stated because it is easy
// to trip and the failure reads like a false alarm until you know: within a
// scanned passage, ANY number word from `two` upward is read as a claim about
// this surface, and the passage's numbers must appear in the exact ORDER its
// assertion states. That is deliberate — it is what makes a SECOND stale number
// impossible to leave behind beside a corrected one — but it means an unrelated
// number in one of these paragraphs has to be spelled as a word the scan does
// not read (`both`, `either`, `one`) or moved out of the passage. Measured while
// writing this file: a correction to `gate.ts` that said "in TWO directions"
// reddened its own scanner.
//
// WHAT IT DOES NOT HOLD, corrected after the coordinator's review said the
// earlier version of this note overstated it (D-1214). Order is a proxy for
// attachment, not attachment itself. Rewriting a passage so that the CLAIMS swap
// places along with their numbers leaves the sequence unchanged — and correctly
// so, because that prose is still true. What the sequence does hold is the case
// that was measured green before it: two numbers exchanged while their sentences
// stay put.

const word = (n: number): string => {
  expect(WORDS[n], `the surface outgrew the word list at ${n}`).toBeDefined();
  return WORDS[n]!;
};

/** Every number word in a passage, IN TEXT ORDER and with repeats kept.
 *
 *  ORDERED, not a set (D-1214). The first version answered a `Set`, so the
 *  assertions below checked MEMBERSHIP only — and the coordinator's review
 *  measured what that lets through: transposing `eighteen` and `nineteen`
 *  between the two claims in `gate.ts` (":75" says how many box-token machine
 *  lanes there are, ":77" says how many things check the token) was GREEN across
 *  all five suites that read those words. D-1242's original defect was "wrong in
 *  KIND as well as in number", and a set catches the number half only.
 *
 *  A sequence is not full attachment-checking, and this file does not claim it
 *  is: it holds that each claim in a passage carries the count its POSITION says
 *  it should. That is exactly enough to red a transposition, which is the
 *  measured hole, and it stays derived — the alternative, anchoring each numeral
 *  to a hand-written neighbouring phrase, re-introduces the hand-kept prose this
 *  whole file exists to delete.
 *
 *  THE COST, stated because the first version of this docstring stated the
 *  opposite and was measured wrong (D-1233). It said a rewrite that moves the
 *  CLAIMS along with their numbers "leaves the sequence unchanged — and correctly
 *  so". Backwards: when the claims move, their numbers move with them, the
 *  sequence changes, and a perfectly true rewrite REDS. Measured — rewriting
 *  README's auth paragraph breakdown-first ("the eighteen … coordination routes
 *  … plus `/api/notify` — nineteen machine lanes in all") fails here. So a
 *  scanned passage's sentence ORDER is pinned until the expectation moves with
 *  it, and every scanned passage now carries a marker saying so beside the prose,
 *  where the person rewriting it will actually look. The two assertions are split
 *  for the same reason: "you state a count this tree does not have" and "the
 *  counts are right and attached the wrong way round" are different repairs, and
 *  one message for both sends the second reader hunting for a number that is
 *  correct. */
const numeralsIn = (text: string): string[] =>
  [...text.matchAll(SCAN_RE)].map((m) => m[0]!.toLowerCase());

  // D-2168: leftmost-first alternation in ascending order made `twenty-one`
  // scan as `twenty`, so a correct sentence about a 21-lane surface read as a
  // sentence about a 20-lane one. Landed while the surface was still 18/19,
  // where it is provably a no-op — this test is the whole evidence of the fix.
  it('reads a hyphenated number word as one token', () => {
    expect(numeralsIn('the twenty-one box-token machine lanes')).toEqual(['twenty-one']);
    expect(numeralsIn('all twenty-two of them')).toEqual(['twenty-two']);
    expect(numeralsIn('the nineteen lanes')).toEqual(['nineteen']);
    expect(numeralsIn('twenty lanes, then twenty-five')).toEqual(['twenty', 'twenty-five']);
  });

/** Assert a passage's counts, in two steps with two different repairs (D-1233).
 *  WHICH numbers first, then in WHAT ORDER — a passage that has the right counts
 *  attached the wrong way round is a different fault from one stating a number
 *  the tree does not have, and it is fixed differently. */
const expectNumerals = (name: string, text: string, expected: string[]): void => {
  const seq = numeralsIn(text);
  expect([...seq].sort(), `${name} states a count this tree does not have`)
    .toEqual([...expected].sort());
  expect(seq, `${name}: the counts are right but attached the wrong way round — if you ` +
    'reordered the sentences, reorder this expectation in the same change ' +
    '(this passage is ORDER-PINNED)').toEqual(expected);
};

/** Slice a named passage between two literal anchors, failing LOUDLY on either
 *  — `coord-pause-route.test.ts:343-357`'s helper, copied for its reason as much
 *  as its shape: an anchor that stopped matching yields `''`, and `''` satisfies
 *  every negative assertion below it. This tree has been bitten by that twice. */
const line = (name: string, text: string, needle: string): string => {
  const hit = text.split('\n').filter((l) => l.includes(needle));
  expect(hit.length, `${name}: expected exactly one line containing ${needle}`).toBe(1);
  return hit[0]!;
};

const passage = (name: string, text: string, from: string, to: string): string => {
  const a = text.indexOf(from);
  expect(a, `${name}: the opening anchor is gone`).toBeGreaterThan(-1);
  const b = text.indexOf(to, a + from.length);
  expect(b, `${name}: the closing anchor is gone`).toBeGreaterThan(a);
  const out = text.slice(a, b);
  expect(out.length, `${name} is too short to be the passage`).toBeGreaterThan(120);
  return out;
};

describe('the box-token surface is derived, and no prose site under-claims it', () => {
  it('the scan finds what it claims to scan', () => {
    // ANTI-VACUITY FIRST: every assertion below is satisfied by an empty set.
    // A floor, three named members that must be there, and the arithmetic
    // that says `server.ts` contributed exactly the two lanes it has.
    //
    // TWO, not one, since account-pool-membership wave 1 task 7 added
    // `GET /api/pools/epoch` (dual-credential, the `GET /api/feed` shape)
    // beside the long-standing `POST /api/notify` — the route's sibling,
    // `POST /api/pools/accounts/:id`, consults NO box token at all (same
    // stance as `POST /api/projects/:project/pool`), so it does not join
    // this set.
    expect(COORD_LANES.length, 'the coord scan collapsed').toBeGreaterThan(10);
    expect(COORD_LANES, 'the inline-gated mail route is missing — the scanner narrowed')
      .toContain('POST /api/mail');
    expect(COORD_LANES).toContain('GET /api/runs');
    expect(ALL_LANES, 'the server.ts lane is missing').toContain('POST /api/notify');
    expect(ALL_LANES, 'the new server.ts lane is missing').toContain('GET /api/pools/epoch');
    expect(ALL_LANES, 'the update projection read is missing — update/routes.ts is not being read')
      .toContain('GET /api/updates/intent/:nodeId');
    // STILL THREE since the box-token lifecycle added a fourth lane source,
    // `token/routes.ts`, and only because that file adds no lane — asserted
    // directly, so the arithmetic below cannot stay true for the wrong reason.
    expect(TOKEN_LANES, 'a token route consults the box token — the lane count moved').toEqual([]);
    // THREE since update-management W2: `server.ts`'s pair plus the update
    // projection read, the one handler in `update/routes.ts` that consults the
    // box token (design 2026-09-20 §12, decision 15).
    // …plus the Linear proxy's twelve since #1444 (plan task LK9), its own lane source, asserted on its own.
    expect(LINEAR_PROXY_LANES, 'the Linear proxy is not being read, or a route lost its token check').toHaveLength(13);
    // …and the programme ledgers' fourteen (plan PL3, programme lifecycle W2, D-8076's end-request and D-8126's goals read, a session-or-token lane), every one a lane, by name.
    expect(LEDGER_LANES.slice().sort(), 'the ledgers file lost a box-token lane, or gained one with no census row').toEqual([
      // Programme lifecycle W2: the coordinator's end proposal (a box-token lane) and the two session-or-token reads, the
      // programme's history and a session's programme.
      'GET /api/programmes/:slug/goals',
      'GET /api/programmes/:slug/history',
      'GET /api/programmes/:slug/items',
      'GET /api/sessions/:id/programme',
      'POST /api/items/:id/blocking',
      'POST /api/items/:id/confirm',
      'POST /api/items/:id/return',
      'POST /api/items/:id/withdraw',
      'POST /api/programmes/:slug/end-proposal',
      'POST /api/programmes/:slug/items',
      'POST /api/programmes/:slug/modifications',
      'POST /api/programmes/:slug/modifications/merged',
      'POST /api/programmes/:slug/spec',
    ]);
    // …and the linking standard's four (D-8147 the session's read, D-8808 the coordinator's suggestion, D-8809 the Overlord's
    // confirm, linear-hierarchy wave 8 the coordinator's one attached-issues capture), by name; the operator's write beside it is no lane.
    expect(LINKING_LANES, 'linking/routes.ts lost its box-token lane, or a write gained a token check').toEqual(['GET /api/linking', 'POST /api/linking/suggest', 'POST /api/linking/confirm', 'POST /api/linking/attached-capture']);
    // …and the continuity routes' one (Overlord W1a): the hook's start report, by name.
    expect(CONTINUITY_LANES, 'continuity/routes.ts lost a box-token lane').toEqual(['POST /api/sessions/:id/start', 'POST /api/sessions/:id/start/loads', 'POST /api/sessions/:id/act-key', 'POST /api/sessions/:id/report', 'GET /api/sessions/:id/card',
      'POST /api/sessions/:id/notes', 'GET /api/sessions/:id/notes', 'POST /api/sessions/:id/handover',
      'POST /api/timers', 'GET /api/timers', 'POST /api/timers/:id/cancel', 'GET /api/sessions/:id/probe', 'POST /api/sessions/:id/probe']);
    // …and the quiz file's four (Overlord W1a quiz record; run 3212): the operator's record door, the weekly timer's confirmation
    // and tick report, and the coordinator's Live, by name.
    expect(QUIZ_LANES, 'continuity/quizRoutes.ts lost a box-token lane, or the rule door gained a token check')
      .toEqual(['POST /api/continuity/quiz-runs', 'POST /api/continuity/quiz-runs/:id/confirm', 'POST /api/continuity/quiz-status',
        'POST /api/continuity/quiz-baseline/live']);
    // …and the Overlord's inbox doors' three (Overlord W1, inbox piece): the inbox, one message and its acknowledge, by name.
    expect(OVERLORD_INBOX_LANES, 'coord/overlordInboxRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['GET /api/overlord/inbox', 'GET /api/overlord/messages/:id', 'POST /api/overlord/messages/:id/acknowledge']);
    // …and the history door's one (Overlord W1, PR B1).
    expect(OVERLORD_HISTORY_LANES, 'coord/overlordHistoryRoutes.ts lost its box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/overlord/history']);
    // …and the cursor read's one (Overlord W1, sequence C).
    expect(OVERLORD_SEQUENCE_LANES, 'coord/overlordSequenceRoutes.ts lost its box-token lane, or gained a door with no census row')
      .toEqual(['GET /api/overlord/sequence']);
    // …and the board's one (Overlord W1, PR B2).
    expect(OVERLORD_BOARD_LANES, 'coord/overlordBoardRoutes.ts lost its box-token lane, or gained a door with no census row')
      .toEqual(['GET /api/overlord/board']);
    // …and the reader doors' five (Overlord W2r PR 1, C94), the only routes their file registers, each EXEMPT and box-token gated.
    expect(OVERLORD_READER_LANES, 'coord/overlordReaderRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/overlord/docs', 'GET /api/overlord/items/:id', 'GET /api/overlord/programmes/:slug/story', 'GET /api/overlord/landing', 'GET /api/overlord/feed']);
    expect(registrationsIn(OVERLORD_READER_SRC).map((r) => r.key), 'coord/overlordReaderRoutes.ts registers a route that is not a box-token lane')
      .toEqual(OVERLORD_READER_LANES);
    for (const k of OVERLORD_READER_LANES) expect(GATE_SRC.indexOf(`  ['${k}',`), `${k} is not EXEMPT`).toBeGreaterThan(-1);
    // …and the name pool's two (delegated rulings PR 13), the only routes their file registers, each EXEMPT and box-token gated.
    expect(OVERLORD_NAME_POOL_LANES, 'coord/overlordNamePoolRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['GET /api/overlord/name-pool/:askId', 'POST /api/overlord/name-pool']);
    expect(registrationsIn(OVERLORD_NAME_POOL_SRC).map((r) => r.key), 'coord/overlordNamePoolRoutes.ts registers a route that is not a box-token lane')
      .toEqual(OVERLORD_NAME_POOL_LANES);
    for (const k of OVERLORD_NAME_POOL_LANES) expect(GATE_SRC.indexOf(`  ['${k}',`), `${k} is not EXEMPT`).toBeGreaterThan(-1);
    // …and the research ask door's one (Overlord W2r PR 3), the only route its file registers, EXEMPT and box-token gated.
    expect(OVERLORD_RESEARCH_LANES, 'coord/overlordResearchRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/overlord/research']);
    expect(registrationsIn(OVERLORD_RESEARCH_SRC).map((r) => r.key), 'coord/overlordResearchRoutes.ts registers a route that is not a box-token lane')
      .toEqual(OVERLORD_RESEARCH_LANES);
    for (const k of OVERLORD_RESEARCH_LANES) expect(GATE_SRC.indexOf(`  ['${k}',`), `${k} is not EXEMPT`).toBeGreaterThan(-1);
    // …and the coordinator's request doors' four (Overlord W2 coordinator doors).
    expect(REQUEST_LANES, 'coord/requestRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/requests/:id/ack', 'POST /api/requests/:id/decline', 'POST /api/requests/:id/blocked', 'POST /api/requests/:id/failed']);
    expect(registrationsIn(REQUEST_SRC).map((r) => r.key), 'coord/requestRoutes.ts registers a route that is not a box-token lane')
      .toEqual(REQUEST_LANES);
    // …and the act read's one (Overlord W2, act reads A): the Seen door beside it consults no token.
    expect(ACT_LANES, 'coord/overlordActRoutes.ts lost its box-token lane, or gained a door with no census row')
      .toEqual(['GET /api/acts']);
    // …and the frames read's one (Desktop polish wave 187), credited to its own route, not to the status read above it.
    expect(TESTBOX_FRAMES_LANES, 'the frames read lost its composed box-token check, or the check is credited to another route')
      .toEqual(['GET /api/testbox/frames']);
    // …and the flow outcome door's one (Flows wave 3b), the only route its file registers.
    expect(FLOW_OUTCOME_LANES, 'flows/outcomeRoute.ts lost its box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/coord/programmes/:slug/flow-outcome']);
    expect(registrationsIn(FLOW_OUTCOME_SRC).map((r) => r.key), 'flows/outcomeRoute.ts registers a route that is not a box-token lane')
      .toEqual(FLOW_OUTCOME_LANES);
    // …and the credential gateway's two (Kit W4), the only routes its file registers.
    expect(GATEWAY_LANES, 'kit/gatewayRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/gateway/tools', 'POST /api/gateway/call']);
    expect(registrationsIn(GATEWAY_SRC).map((r) => r.key), 'kit/gatewayRoutes.ts registers a route that is not a box-token lane')
      .toEqual(GATEWAY_LANES);
    for (const k of GATEWAY_LANES) {
      const at = GATE_SRC.indexOf(`  ['${k}',`);
      expect(at, `${k} is not EXEMPT`).toBeGreaterThan(-1);
      expect(GATE_SRC.slice(at, GATE_SRC.indexOf('],', at)), `${k}'s reason does not say how it is gated`).toContain('box-token gated');
    }
    // …and the coordinator's comment doors' three (spec 2026-11-30, SC3), a file that registers nothing else.
    expect(DOC_COMMENT_COORD_LANES, 'coord/docCommentsCoordRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['GET /api/programmes/:slug/doc-comments', 'POST /api/doc-comments/:id/read', 'POST /api/doc-comments/:id/answer']);
    expect(registrationsIn(DOC_COMMENT_COORD_SRC).map((r) => r.key), 'coord/docCommentsCoordRoutes.ts registers a route that is not a box-token lane')
      .toEqual(DOC_COMMENT_COORD_LANES);
    // …and the work state's two (collaboration section 3), the only routes its file registers, each EXEMPT.
    expect(WORK_STATE_LANES, 'continuity/workStateRoutes.ts lost a box-token lane, or gained a door with no census row')
      .toEqual(['POST /api/sessions/:id/work-state', 'GET /api/sessions/:id/work-state']);
    expect(registrationsIn(WORK_STATE_SRC).map((r) => r.key), 'continuity/workStateRoutes.ts registers a route that is not a box-token lane')
      .toEqual(WORK_STATE_LANES);
    for (const k of WORK_STATE_LANES) expect(GATE_SRC.indexOf(`  ['${k}',`), `${k} is not EXEMPT`).toBeGreaterThan(-1);
    expect(ALL_LANES.length).toBe(COORD_LANES.length + 3 + LINEAR_PROXY_LANES.length + LEDGER_LANES.length + LINKING_LANES.length + CALLS_LANES.length + REMAINING_LANES.length + REQUEST_LANES.length + FLOW_OUTCOME_LANES.length + GATEWAY_LANES.length + PLAN_LANES.length + CONTINUITY_LANES.length + QUIZ_LANES.length + OVERLORD_INBOX_LANES.length + OVERLORD_HISTORY_LANES.length + OVERLORD_SEQUENCE_LANES.length + OVERLORD_BOARD_LANES.length + OVERLORD_READER_LANES.length + OVERLORD_NAME_POOL_LANES.length + OVERLORD_RESEARCH_LANES.length + TESTBOX_FRAMES_LANES.length + ACT_LANES.length + DOC_COMMENT_COORD_LANES.length + WORK_STATE_LANES.length);
    expect(UNGATED_DOORS.length, 'the door list collapsed').toBeGreaterThan(3);
  });

  it('LEDGER_OPERATOR_DOORS is exactly the rest of what the ledgers file registers, in both directions (plan PL4)', () => {
    const rest = registrationsIn(LEDGER_SRC).map((r) => r.key).filter((k) => !LEDGER_LANES.includes(k)).map((k) => k.slice(k.indexOf(' ') + 1));
    expect([...rest].sort(), 'ledgersRoutes.ts and LEDGER_OPERATOR_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...LEDGER_OPERATOR_DOORS].sort());
    for (const door of LEDGER_OPERATOR_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — it is the operator's door`).not.toContain(door);
    }
  });

  it('CONTINUITY_SESSION_DOORS is exactly the rest of what the continuity file registers, in both directions; none is a lane or EXEMPT', () => {
    const rest = registrationsIn(CONTINUITY_SRC).map((r) => r.key).filter((k) => !CONTINUITY_LANES.includes(k));
    expect(rest.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'continuity/routes.ts and CONTINUITY_SESSION_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...CONTINUITY_SESSION_DOORS].sort());
    for (const key of rest) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
    for (const door of CONTINUITY_SESSION_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — it is the operator's door`).not.toContain(door);
    }
  });

  it('OVERLORD_OPERATOR_DOORS is exactly what the designation doors file registers, in both directions; none is a lane or EXEMPT', () => {
    const regs = registrationsIn(OVERLORD_SRC).map((r) => r.key);
    expect([...new Set(regs.map((k) => k.slice(k.indexOf(' ') + 1)))].sort(),
      'overlordRoutes.ts and OVERLORD_OPERATOR_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...OVERLORD_OPERATOR_DOORS].sort());
    expect(regs.length, 'the Overlord doors file registers twenty routes (seven designation, four ladder, two restore, the witness exchange, the readiness read, the invariants read, the chat\'s two reads, the act journal\'s head read and the start consent)').toBe(20);
    expect(lanesIn(OVERLORD_SRC), 'a designation door consults the box token — they are the operator\'s').toEqual([]);
    for (const key of regs) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
    for (const door of OVERLORD_OPERATOR_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — it is the operator's door`).not.toContain(door);
    }
  });

  it('NAME_LIST_DOORS is exactly what the name list file registers, in both directions; none is a lane or EXEMPT (private names B)', () => {
    const keys = registrationsIn(NAME_LIST_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'nameListRoutes.ts and NAME_LIST_DOORS disagree — a door was registered, or a name listed, on one side only').toEqual([...NAME_LIST_DOORS].sort());
    expect(lanesIn(NAME_LIST_SRC), 'a name list door consults the box token — both are the operator\'s').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
  });

  it('QUIZ_SESSION_DOORS is exactly the rest of what the quiz file registers, in both directions; none is a lane or EXEMPT', () => {
    const rest = registrationsIn(QUIZ_SRC).map((r) => r.key).filter((k) => !QUIZ_LANES.includes(k));
    expect(rest.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'continuity/quizRoutes.ts and QUIZ_SESSION_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...QUIZ_SESSION_DOORS].sort());
    for (const key of rest) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
    expect(GATE_SRC, 'the record door is a box-token lane in EXEMPT').toContain(`  ['POST /api/continuity/quiz-runs',`);
  });

  it('MODELS_DOORS is exactly what the models routes file registers, in both directions; none is a lane or EXEMPT (model-class-advance R4)', () => {
    const keys = registrationsIn(MODELS_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'laneModelsRoutes.ts and MODELS_DOORS disagree — a door was registered, or a name listed, on one side only').toEqual([...MODELS_DOORS].sort());
    expect(keys, 'the Models sheet\'s write door is a POST, and only that').toEqual(['POST /api/models/:lane']);
    expect(lanesIn(MODELS_SRC), 'the models door consults the box token — it is the operator\'s').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
    for (const door of MODELS_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — it is the operator's door`).not.toContain(door);
    }
  });

  it('a box-token call planted in the models routes file is SEEN — the lane source is live (the control)', () => {
    const LINE = "app.post('/api/models/:lane', async (req, reply) => {";
    expect(MODELS_SRC, 'the registration line moved — re-point this control at it').toContain(LINE);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = MODELS_SRC.replace(LINE, `${LINE}\n    ${call}`);
      expect(lanesIn(planted), `a planted ${call} went unseen`).toEqual(['POST /api/models/:lane']);
    }
  });

  it('APPROVAL_CENSUS_DOORS is exactly what the census routes file registers, in both directions; none is a lane or EXEMPT (approvals PR 1)', () => {
    const keys = registrationsIn(APPROVAL_CENSUS_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'approvalCensusRoutes.ts and APPROVAL_CENSUS_DOORS disagree — a door was registered, or a name listed, on one side only').toEqual([...APPROVAL_CENSUS_DOORS].sort());
    expect(keys, 'the census read is a GET, and only that').toEqual(['GET /api/approvals/census']);
    expect(lanesIn(APPROVAL_CENSUS_SRC), 'the census read consults the box token — it is the operator\'s').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
    for (const door of APPROVAL_CENSUS_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — it is the operator's door`).not.toContain(door);
    }
  });

  it('ARTIFACT_DOORS is exactly what the artifact listener\'s file registers, in both directions, all GET; none is a lane or EXEMPT (X5 A1.3)', () => {
    const keys = registrationsIn(ARTIFACT_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'artifacts/routes.ts and ARTIFACT_DOORS disagree — a door was registered, or a name listed, on one side only').toEqual([...ARTIFACT_DOORS].sort());
    expect(keys.filter((k) => !k.startsWith('GET ')), 'the artifact listener serves reads only').toEqual([]);
    expect(lanesIn(ARTIFACT_SRC), 'an artifact door consults the box token — the capability in its path is the whole credential').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the artifact listener's instance is never the gated one`).not.toContain(`  ['${key}',`);
    for (const door of ARTIFACT_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — the artifact listener takes none`).not.toContain(door);
    }
  });

  it('a box-token call planted in the artifact listener\'s file is SEEN — the lane source is live (the control)', () => {
    const LINE = "app.get('/clear', clearPage);";
    expect(ARTIFACT_SRC, 'the registration line moved — re-point this control at it').toContain(LINE);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(null, undefined);']) {
      const planted = ARTIFACT_SRC.replace(LINE, `${LINE}\n  ${call}`);
      expect(lanesIn(planted), `a planted ${call} went unseen`).toEqual(['GET /clear']);
    }
  });

  it('DELEGATION_BACKFILL_DOORS is exactly what the one-time pass\'s file registers, in both directions; none is a lane or EXEMPT (D-8874)', () => {
    const keys = registrationsIn(DELEGATION_BACKFILL_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'delegationBackfillRoutes.ts and DELEGATION_BACKFILL_DOORS disagree — a door was registered, or a name listed, on one side only').toEqual([...DELEGATION_BACKFILL_DOORS].sort());
    expect([...keys].sort(), 'the dry run is a GET, the pass and the undo one POST').toEqual(['GET /api/coord/delegation-backfill', 'POST /api/coord/delegation-backfill']);
    expect(lanesIn(DELEGATION_BACKFILL_SRC), 'a door of the one-time pass consults the box token — it is the operator\'s').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
    for (const door of DELEGATION_BACKFILL_DOORS) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${door} consults the box token — it is the operator's door`).not.toContain(door);
    }
  });

  it('DECISION_MODEL_DOORS is exactly what the decision-model file registers, in both directions; none is a lane or EXEMPT (decision model B)', () => {
    const keys = registrationsIn(DECISION_MODEL_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'decisionModelRoutes.ts and DECISION_MODEL_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...DECISION_MODEL_DOORS].sort());
    expect(lanesIn(DECISION_MODEL_SRC), 'a decision-model door consults the box token — all are the operator\'s').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
  });

  it('LABEL_DOORS is exactly what the label card file registers, in both directions; none is a lane or EXEMPT (the label queue)', () => {
    const keys = registrationsIn(LABEL_SRC).map((r) => r.key);
    expect(keys.map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'labelCardRoutes.ts and LABEL_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...LABEL_DOORS].sort());
    expect(lanesIn(LABEL_SRC), 'a label card door consults the box token — both are the operator\'s').toEqual([]);
    for (const key of keys) expect(GATE_SRC, `${key} is EXEMPT — the operator's doors sit behind the auth gate`).not.toContain(`  ['${key}',`);
  });

  it('ACT_DOORS is exactly what the act routes file registers less its one lane, in both directions (act reads A)', () => {
    const keys = registrationsIn(ACT_SRC).map((r) => r.key);
    expect(keys.filter((k) => !ACT_LANES.includes(k)).map((k) => k.slice(k.indexOf(' ') + 1)).sort(),
      'overlordActRoutes.ts and ACT_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...ACT_DOORS].sort());
    for (const key of keys.filter((k) => !ACT_LANES.includes(k))) {
      expect(GATE_SRC, `${key} is EXEMPT — the operator's Seen door sits behind the auth gate`).not.toContain(`  ['${key}',`);
    }
    expect(keys.filter((k) => ACT_LANES.includes(k)), 'the act read is no longer the file\'s one lane').toEqual(['GET /api/acts']);
  });

  it('a route with NO box-token check is not counted as a lane', () => {
    // The direction the scan could not fail in on its own. `POST
    // /api/sessions/:id/kickoff` is a coordination WRITE registered in
    // `server.ts` that consults no token at all, and CLAUDE.md says so in prose
    // — so it is the natural probe for a scanner that had started matching
    // everything.
    expect(ALL_LANES).not.toContain('POST /api/sessions/:id/kickoff');
    expect(ALL_LANES).not.toContain(`POST ${ARCHIVE}`);
    expect(ALL_LANES).not.toContain(`POST ${DIGEST_CORRECT}`);
    expect(ALL_LANES).not.toContain(`POST ${PROMPT}`);
    for (const door of UNGATED_DOORS) expect(ALL_LANES).not.toContain(`POST ${door}`);
  });

  /** The EXEMPT entries whose stated reason is D-149's exempt-but-authenticated
   *  argument, derived from `gate.ts`'s own table (D-1234). Sliced entry by entry
   *  the same way `lanesIn` slices handlers, so a reason paragraph belongs to the
   *  key above it. */
  const EXEMPT_BUT_AUTHENTICATED = ((): string[] => {
    const starts = [...GATE_SRC.matchAll(/^ {2}\['(GET|POST) ([^']+)',/gm)]
      .map((m) => ({ path: m[2]!, at: m.index! }));
    expect(starts.length, "the EXEMPT table's entries are no longer readable")
      .toBeGreaterThan(10);
    return starts
      .filter(({ at }, i) =>
        GATE_SRC.slice(at, starts[i + 1]?.at ?? GATE_SRC.length)
          .includes('EXEMPT-BUT-AUTHENTICATED'))
      .map((e) => e.path);
  })();

  it('README names every exempt-but-authenticated GET, derived from the EXEMPT table', () => {
    // D-1234. D-1216's fix replaced a false sentence ("none of them has a cookie
    // jar") with a hand-typed list of five route names that nothing checked — a
    // third copy of a set that already exists twice, inside a passage this file
    // slices and reads only the number words of. Measured: deleting two of the
    // five left the paragraph false and the suite green, while the caps paragraph
    // thirty lines away reds when a door name goes missing. Same treatment.
    expect(EXEMPT_BUT_AUTHENTICATED.length, 'the derived set collapsed — this loop proves nothing')
      .toBeGreaterThan(3);
    const p = passage('README, the auth paragraph', README,
      'What is gated, and what is not:', 'Enrolling a passkey');
    for (const routePath of EXEMPT_BUT_AUTHENTICATED) {
      expect(p, `the auth paragraph does not name the exempt-but-authenticated ${routePath} — ` +
        'the class grew and the sentence did not').toContain(`\`${routePath}\``);
    }
  });

  it('README states the DERIVED lane counts', () => {
    const p = passage('README, the auth paragraph', README,
      'What is gated, and what is not:', 'Enrolling a passkey');
    // ORDER IS PART OF THE CLAIM: this paragraph says the TOTAL first ("the
    // nineteen machine lanes") and then breaks it down ("eighteen
    // box-token-consulting coordination routes plus `/api/notify`"). gate.ts
    // says the same two facts the other way round, and both spellings are
    // correct where they stand — which is why each site states its own sequence
    // rather than sharing one expectation.
    expectNumerals("README's auth paragraph", p,
      [word(ALL_LANES.length), word(COORD_LANES.length)]);
  });

  it('README names every gated run route, and the ungated doors AS exceptions', () => {
    const p = passage('README, the mail-bus paragraph', README,
      '`/api/mail` (and its ack route)', 'Minting the token file matters');
    // ANTI-VACUITY FOR BOTH LOOPS BELOW (D-1226). Each iterates a FILTERED
    // derivation, and a filter that stops matching turns its loop into a pass
    // over nothing — the failure mode this file's own header calls out and then
    // walked into twice.
    const runLanes = COORD_LANES.filter((k) => k.startsWith('POST /api/runs'));
    const runDoors = UNGATED_DOORS.filter((d) => d.startsWith('/api/runs'));
    expect(runLanes.length, 'no gated run routes found — this loop is over nothing')
      .toBeGreaterThan(3);
    expect(runDoors.length, 'no ungated run doors found — this loop is over nothing')
      .toBeGreaterThan(1);
    for (const key of runLanes) {
      // The paragraph names the sub-routes in the shorthand prose actually uses
      // (`/:id/dispatch`), so the needle is the key with the shared prefix
      // stripped. The BARE `POST /api/runs` has no suffix to strip, and the
      // degraded needle `/api/runs` would be satisfied by any of its own
      // siblings — a structurally vacuous check (self-review). It is matched on
      // its full backticked spelling instead, which nothing else can satisfy.
      const needle = key === 'POST /api/runs'
        ? '`POST /api/runs`'
        : key.replace('POST /api/runs', '');
      expect(needle.length, `no usable needle for ${key}`).toBeGreaterThan(2);
      expect(p, `the mail-bus paragraph omits the gated ${key}`).toContain(needle);
    }
    for (const door of runDoors) {
      expect(p, `the mail-bus paragraph does not name ${door} as an exception`).toContain(door);
    }
    // …and it states no COUNT at all any more: it enumerates instead, so there
    // is no second number to go stale beside the enumeration.
    expect(numeralsIn(p), 'the mail-bus paragraph grew a hand-kept count again').toEqual([]);
  });

  it('README\'s caps paragraph ENUMERATES the ungated doors instead of counting them', () => {
    // D-1216. This paragraph carried "unlike the four operator doors below" — a
    // hand-kept cardinal about `UNGATED.size`, in the one wave built to delete
    // that class, about the very number that has already gone two → three →
    // four and left `ccd/ccrc-api` stuck at "two". It sat outside both scanned
    // passages, which is the only reason it survived; its own neighbour thirty
    // lines up gets it right by naming the doors.
    //
    // So the paragraph is now scanned too, and it must state NO count at all —
    // and name every door, derived, so a fifth one reds this rather than
    // silently falsifying a sentence.
    const p = passage('README, the caps paragraph', README,
      '**Caps and pause.**', 'Pause is a');
    expect(numeralsIn(p), 'the caps paragraph grew a hand-kept count').toEqual([]);
    for (const door of UNGATED_DOORS) {
      expect(p, `the caps paragraph no longer names the ungated ${door}`).toContain(door);
    }
  });

  it('auth/gate.ts states the derived lane counts wherever it states one', () => {
    // Both passages name the box-token lanes FIRST and the total second — the
    // opposite order to README's, and the transposition the review measured as
    // green is precisely the swap of these two.
    for (const [name, from, to] of [
      ['gate.ts, EXEMPT reason 2', '  2. The ', '  3. `POST /api/auth/login`'],
      ['gate.ts, the CSRF/origin note', ' * EXEMPT ROUTES ARE SKIPPED', 'their real guard is'],
    ] as const) {
      const p = passage(name, GATE_SRC, from, to);
      expectNumerals(name, p, [word(MACHINE_LANES.length), word(ALL_LANES.length)]);
    }
  });

  it("auth-gate.test.ts's own census title states the derived count", () => {
    // The TITLE LINE alone, not the block around it. The comment beneath that
    // test is HISTORY — "EIGHTEEN since GET /api/runs/:id/items joined,
    // SEVENTEEN before that" — and a count claim about the tree NOW is a
    // different kind of sentence from a record of what the count used to be.
    // Scoping to one line is what keeps this scanner from demanding that the
    // history be falsified. (`coord-pause-route.test.ts` draws the same line
    // with its CAPS convention; this corpus has no CAPS to key on.)
    const t = line("auth-gate.test.ts's census title", AUTH_GATE_TEST, 'box-token lanes in EXEMPT');
    expectNumerals("auth-gate.test.ts's census title", t,
      [word(COORD_LANES.length), word(ALL_LANES.length)]);
  });

  it("CLAUDE.md's box-token bullet is TRUE, not merely present", () => {
    // THE PIN D-1156 ASKED FOR. Wave 5 corrected this bullet and measured that
    // nothing held it — the false sentence went back in and the suite stayed
    // green. Each claim is now checked against the source it describes.
    const raw = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **');
    // FLATTENED before matching, the same way `resume-reclaim-l0.test.ts`
    // flattens its corpus and for the same reason: this bullet is hard-wrapped
    // prose, so a backticked route name routinely spans a newline
    // (`\`POST\n  /api/claims\``) and a literal containment check would miss it
    // — a false RED, which is the failure mode that gets a scanner deleted.
    const bullet = raw.replace(/\s+/g, ' ');
    // THE UNDER-CLAIM PIN, DERIVED — not a hand-kept list of four names.
    //
    // The bullet's claim is precise and worth reading exactly: the two prefixes
    // `/api/mail*` and `/api/runs*` are "the bulk of the box-token surface, not
    // the whole of it", and it then NAMES the `requireMailToken` lanes that sit
    // outside both. So the property to hold is not "does it say the right
    // number" but "does it name every lane its own sentence promises to name" —
    // which is derivable, and stays derivable when a route is added.
    //
    // Scoped to `requireMailToken` because that is what the sentence says. The
    // dual-credential GETs also consult the token, but through an inline
    // `checkMailToken` as a cookie-OR-token fallback, and the bullet does not
    // claim them. There are SEVEN of them now — `/api/runs`, `/api/runs/:id/items`,
    // `/api/feed`, `/api/lifecycle`, `/api/peers`, `/api/claims` and `/api/asks`
    // (the ask pre-emption lane) — of which the first two are inside the
    // `/api/runs*` prefix and the last five sit outside it. This note named three, and had
    // named three since before either of the two additions; corrected by the
    // whole-branch review (M5 of that pass). It is a NOTE, not an assertion —
    // the loop below derives its own set, and this sentence only says which
    // lanes that set deliberately leaves out. What IS derived for this family
    // is `EXEMPT_BUT_AUTHENTICATED` above, and it is NOT a superset of these
    // seven: it is derived by filtering the EXEMPT table for the
    // `EXEMPT-BUT-AUTHENTICATED` marker, and `POST /api/runs` carries no such
    // marker — its EXEMPT reason reads "the coordinator opens a run — box-token
    // gated". So that route is exempt from the SESSION gate while hard-requiring
    // the box token, which is a different arrangement from the dual-credential
    // reads this set collects, and it is absent from the set rather than an
    // extra member of it. The README sentence the set feeds is where a route
    // added to the dual-credential class without a mention reds the build.
    const requireSites = ((): string[] => {
      const starts = [...COORD_SRC.matchAll(/app\.(get|post)\('([^']+)'/g)]
        .map((m) => ({ key: `${m[1]!.toUpperCase()} ${m[2]!}`, path: m[2]!, at: m.index! }));
      return starts
        .filter(({ at }, i) => /requireMailToken\(req/
          .test(COORD_SRC.slice(at, starts[i + 1]?.at ?? COORD_SRC.length)))
        .filter((r) => !r.path.startsWith('/api/mail') && !r.path.startsWith('/api/runs'))
        .map((r) => r.key);
    })();
    expect(requireSites.length, 'the outside-the-prefixes scan collapsed').toBeGreaterThan(2);
    // The programme doors written in files of their own (the call record's, D-8126; the remaining-work door's, Overlord W2)
    // are requireMailToken lanes outside both prefixes too, which the scan of `coord/routes.ts` above cannot see: each is named.
    // The coordinator's request doors (Overlord W2 coordinator doors) are the same kind, in `coord/requestRoutes.ts`, and so is
    // the flow outcome door (Flows wave 3b), in `flows/outcomeRoute.ts`.
    expect([...CALLS_LANES, ...REMAINING_LANES, ...REQUEST_LANES, ...FLOW_OUTCOME_LANES]).toEqual(['POST /api/coord/programmes/:slug/calls', 'POST /api/coord/programmes/:slug/remaining',
      'POST /api/requests/:id/ack', 'POST /api/requests/:id/decline', 'POST /api/requests/:id/blocked', 'POST /api/requests/:id/failed',
      'POST /api/coord/programmes/:slug/flow-outcome']);
    for (const key of [...CALLS_LANES, ...REMAINING_LANES, ...REQUEST_LANES, ...FLOW_OUTCOME_LANES]) {
      expect(bullet, `the bullet does not name ${key}, a requireMailToken lane in a file of its own`).toContain(`\`${key}\``);
    }
    // The credential gateway's two doors (Kit W4) are box-token lanes of a file of their own, which check the token inline in
    // their own `onRequest`: the bullet names each (review 4650 F1), so deleting its sentence reds here.
    expect(GATEWAY_LANES.length, 'the gateway scan collapsed').toBe(2);
    for (const key of GATEWAY_LANES) {
      expect(bullet, `the bullet does not name ${key}, a box-token lane of the credential gateway`).toContain(`\`${key}\``);
    }
    for (const key of requireSites) {
      // `toContain` on a bare key would let a LONGER sibling satisfy a shorter
      // one — `POST /api/claims` is a substring of `POST /api/claims/:id/release`
      // (self-review) — so the match is anchored on the backticked spelling the
      // bullet actually uses, which ends the path.
      expect(bullet,
        `the bullet promises to name every requireMailToken lane outside the two prefixes, ` +
        `and does not name ${key} — the surface grew and the sentence did not`)
        .toContain(`\`${key}\``);
    }
    // THE OVER-CLAIM DIRECTION, and it is a different assertion from the one
    // that used to stand here (D-1215). That one read
    // `expect(COORD_LANES).toContain(key)` over the DERIVED `requireSites`,
    // which is a subset of `COORD_LANES` by construction — a tautology whose
    // failure message promised a check it could not perform. (It meant
    // something in the draft, where the list it iterated was hand-written;
    // deriving the list is what emptied it.) Measured by the coordinator's
    // review: adding `POST /api/coord/caps` to the bullet as a requireMailToken
    // lane stayed green, while deleting `GET /api/ledger` reddened correctly —
    // one direction held, the other did not.
    //
    // So the check now runs over what the BULLET says rather than over what the
    // source says: every route it names must be a box-token lane, unless it is
    // one of the routes the bullet's own sentences declare NOT to be one — the
    // ungated doors (derived) and the kickoff route (named, and pinned as a
    // non-lane directly below).
    // THE ROUTES THE BULLET DECLARES NOT TO BE LANES, derived rather than typed
    // (D-1231). The first version hard-coded the kickoff route as the only
    // session-only write — one line below a comment calling the hand-kept
    // cardinal the thing this file exists to delete — and wave 6 had already
    // added a second, `POST /api/coord/caps`. The consequence was not a missed
    // check but an inverted one: correcting the bullet to name both reddened
    // this scan, with a message asserting the opposite of the truth.
    // SCOPED TO THE CLAUSE THAT MAKES THE CLAIM, not to the whole bullet. The
    // bullet holds TWO lists with opposite meanings — "these call
    // `requireMailToken`" and "these carry no box token at all" — and a single
    // bag of excused names lets a route excused by the second escape a false
    // claim in the first. Measured: with one `NOT_LANE_PATHS` over the whole
    // bullet, adding a verb-less `/api/coord/caps` to the requireMailToken list
    // stayed GREEN, because caps is a legitimate member of the other list.
    //
    // The four ungated doors ARE excused inside the lanes clause: that clause
    // names them as its own exceptions ("except FOUR deliberately ungated
    // operator doors").
    const split = bullet.indexOf('What does need saying here');
    expect(split, 'the bullet\'s two clauses can no longer be told apart — the anchor moved')
      .toBeGreaterThan(0);
    const lanesClause = bullet.slice(0, split);
    const NOT_LANE_PATHS = new Set(UNGATED_DOORS);

    // EVERY BACKTICKED ROUTE THE BULLET NAMES, verb or no verb (D-1232). The
    // first version required `\`VERB /path\`` inside one span, and the bullet's
    // own house style is mixed — it names `/api/mail*` and `/api/runs*` bare, and
    // README's neighbouring paragraph names all four doors bare. Measured: a
    // route added to the requireMailToken list WITHOUT its verb was invisible to
    // the whole check, and so was one hard-wrapped mid-path (the bullet is
    // flattened first, so `\`POST /api/coord/\n  caps\`` becomes a path with a
    // space in it). Both escaped green.
    //
    // So the shape is asserted FIRST: every backticked span naming an `/api/`
    // path must be in a form this scan can read. A span it cannot parse is a
    // failure, never a skip — "I did not understand it" and "it is fine" are the
    // two conditions a scanner must never collapse.
    const spans = [...lanesClause.matchAll(/`([^`]*\/api\/[^`]*)`/g)].map((m) => m[1]!);
    expect(spans.length, 'the bullet names no routes at all — this scan is over nothing')
      .toBeGreaterThan(6);
    const ROUTE_SPAN = /^(?:(GET|POST) )?(\/api\/[A-Za-z0-9/:_-]+\*?)$/;
    const named = spans.map((span) => {
      const m = ROUTE_SPAN.exec(span);
      expect(m, `the bullet names \`${span}\`, which this scan cannot read as a route — ` +
        'a name it cannot parse is a name it cannot check (hard-wrapped mid-path?)')
        .not.toBeNull();
      return { verb: m![1] ?? null, path: m![2]! };
    });

    // The two PREFIX globs are the bullet's own shorthand for the two families,
    // not routes; they are the one span shape that is deliberately not a route.
    const lanePaths = new Set(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)));
    for (const { verb, path: routePath } of named) {
      if (routePath.endsWith('*')) continue;
      if (NOT_LANE_PATHS.has(routePath)) continue;
      if (verb === null) {
        expect([...lanePaths],
          `the bullet names ${routePath} among the box-token lanes and it consults no ` +
          'box token — the sentence claims more than the source does').toContain(routePath);
      } else {
        expect(ALL_LANES,
          `the bullet names ${verb} ${routePath} as a box-token lane and it consults no ` +
          'box token — the sentence claims more than the source does')
          .toContain(`${verb} ${routePath}`);
      }
    }
    // …and the routes it names as carrying NO box token really carry none, and it
    // names EVERY one of them (D-1231, the under-claim direction — the half that
    // was missing, and the half that made correcting the prose a red).
    expect(SESSION_ONLY_ALL.length, 'the session-only set collapsed — this loop proves nothing')
      .toBeGreaterThan(1);
    for (const routePath of SESSION_ONLY_ALL) {
      expect(bullet,
        `the bullet promises to name the coordination writes that carry no box token, ` +
        `and does not name ${routePath} — the class grew and the sentence did not`)
        // A whole route, ended by its closing backtick: a path that is a prefix of another (`/api/items/:id` of
        // `/api/items/:id/tick`, `/api/sessions/:id/timers` of its cancel) is not named by the longer one (review 2052 F8).
        .toContain(`${routePath}\``);
      expect([...new Set(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)))],
        `${routePath} acquired a box-token gate — the bullet is now false`)
        .not.toContain(routePath);
    }
    // …and every door it lists as ungated really is one.
    for (const door of UNGATED_DOORS) {
      expect(bullet, `the bullet no longer names the ungated ${door}`).toContain(door);
    }
  });
});

// ── the update surface (update-management W2, design 2026-09-20 §12) ─────────
//
// `server/src/update/routes.ts` is the THIRD file that registers routes and the
// first whose routes neither harvest above can see. So the census is run over it
// by construction: which of its handlers consult the box token (exactly one, the
// projection read), which do not (the rest, and `UPDATE_DOORS` must name exactly
// them), whether a box-token call planted there would be SEEN (the control that
// makes the first two assertions mean something), and whether CLAUDE.md's bullet
// names every one of them.
describe('the update surface: one dual-credential read, every other route session-only (decision 15)', () => {
  const REGISTERED = registrationsIn(UPDATE_SRC).map((r) => r.key);

  it('update/routes.ts registers what the checks below reason over', () => {
    // Anti-vacuity: every loop below is over REGISTERED or a filter of it.
    expect(REGISTERED.length, 'the update scan collapsed — this describe is over nothing')
      .toBeGreaterThan(UPDATE_DOORS.length);
    expect(new Set(REGISTERED).size, 'a route is registered twice').toBe(REGISTERED.length);
  });

  it('exactly one handler there consults the box token — the projection read (§18 "no write route takes the box token")', () => {
    expect(UPDATE_LANES).toEqual(['GET /api/updates/intent/:nodeId']);
  });

  it('UPDATE_DOORS is exactly the rest of what the file registers, in both directions', () => {
    const rest = REGISTERED.filter((k) => !UPDATE_LANES.includes(k)).map((k) => k.slice(k.indexOf(' ') + 1));
    expect([...rest].sort(),
      'update/routes.ts and UPDATE_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...UPDATE_DOORS].sort());
  });

  it('a box-token call planted in update/routes.ts is SEEN — the lane source is live, not decorative', () => {
    // The control for the two cases above: they would pass just as green over a
    // scanner that could not see this file at all.
    const anchor = "app.post('/api/updates/ack', async (req, reply) => {";
    expect(UPDATE_SRC, 'the ack registration line moved — re-point this control at it').toContain(anchor);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = UPDATE_SRC.replace(anchor, `${anchor}\n    ${call}`);
      expect(lanesIn(planted), `a planted ${call} went unseen`).toContain('POST /api/updates/ack');
    }
    expect(lanesIn(UPDATE_SRC)).not.toContain('POST /api/updates/ack');
  });

  it('a box-token call planted in the apply handler is SEEN too — the first write route wave 5 adds', () => {
    // The same control over the newest registration: the one-tap is the route this census
    // exists to keep off the box token, so its slice is proved live on its own.
    const anchor = "app.post('/api/updates/apply', async (req, reply) => {";
    expect(UPDATE_SRC, 'the apply registration line moved — re-point this control at it').toContain(anchor);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = UPDATE_SRC.replace(anchor, `${anchor}\n    ${call}`);
      expect(lanesIn(planted), `a planted ${call} went unseen`).toContain('POST /api/updates/apply');
    }
    expect(lanesIn(UPDATE_SRC)).not.toContain('POST /api/updates/apply');
  });

  it('a route registered with a non-get/post verb, or through app.route(), is SEEN by REGISTERED (F14)', () => {
    // The control for "UPDATE_DOORS is exactly the rest": before this fix,
    // `REGISTERED`'s extraction matched only `get|post`, so a route added with
    // any other verb — or via `app.route({...})` — never appeared in
    // `REGISTERED` at all, and "the rest" stayed equal to `UPDATE_DOORS`
    // whether or not the new door was named. Measured (scratch copy): both
    // plants below were invisible pre-fix, so this describe's assertions
    // stayed green over an uncensused door.
    const anchor = "app.post('/api/updates/ack', async (req, reply) => {";
    expect(UPDATE_SRC, 'the ack registration line moved — re-point this control at it').toContain(anchor);

    const plantedDelete = UPDATE_SRC.replace(anchor,
      `app.delete('/api/updates/x', async (req, reply) => { reply.code(200).send({ ok: true }); });\n\n  ${anchor}`);
    expect(registrationsIn(plantedDelete).map((r) => r.key), 'a planted app.delete went unseen')
      .toContain('DELETE /api/updates/x');

    const plantedRoute = UPDATE_SRC.replace(anchor,
      `app.route({ method: 'PUT', url: '/api/updates/y', handler: async (req, reply) => { if (req) { reply.code(200).send({ ok: true }); } } });\n\n  ${anchor}`);
    expect(registrationsIn(plantedRoute).map((r) => r.key), 'a planted app.route({ method, url }) went unseen')
      .toContain('PUT /api/updates/y');

    expect(registrationsIn(UPDATE_SRC).map((r) => r.key)).not.toContain('DELETE /api/updates/x');
    expect(registrationsIn(UPDATE_SRC).map((r) => r.key)).not.toContain('PUT /api/updates/y');
  });

  // Fix round 1, dispatch E (F14, m1): three residual shapes review 134
  // measured staying 20/20 green — a double-quoted path, a backtick-quoted
  // path, and `app.route( {` with whitespace before the brace.
  it('a route registered with a double-quoted or backtick-quoted path, or app.route( { with whitespace, is SEEN (F14, m1)', () => {
    const anchor = "app.post('/api/updates/ack', async (req, reply) => {";
    expect(UPDATE_SRC, 'the ack registration line moved — re-point this control at it').toContain(anchor);

    const plantedDoubleQuoted = UPDATE_SRC.replace(anchor,
      `app.put("/api/updates/z", async (req, reply) => { reply.code(200).send({ ok: true }); });\n\n  ${anchor}`);
    expect(registrationsIn(plantedDoubleQuoted).map((r) => r.key), 'a planted double-quoted app.put went unseen')
      .toContain('PUT /api/updates/z');

    const plantedBacktick = UPDATE_SRC.replace(anchor,
      'app.put(`/api/updates/t`, async (req, reply) => { reply.code(200).send({ ok: true }); });\n\n  ' + anchor);
    expect(registrationsIn(plantedBacktick).map((r) => r.key), 'a planted backtick-quoted app.put went unseen')
      .toContain('PUT /api/updates/t');

    const plantedSpacedRoute = UPDATE_SRC.replace(anchor,
      `app.route( { method: 'PUT', url: '/api/updates/w', handler: async (req, reply) => { if (req) { reply.code(200).send({ ok: true }); } } });\n\n  ${anchor}`);
    expect(registrationsIn(plantedSpacedRoute).map((r) => r.key), 'a planted app.route( { …with whitespace went unseen')
      .toContain('PUT /api/updates/w');

    for (const key of ['PUT /api/updates/z', 'PUT /api/updates/t', 'PUT /api/updates/w']) {
      expect(registrationsIn(UPDATE_SRC).map((r) => r.key)).not.toContain(key);
    }
  });

  it('a formatter-wrapped verb call — the quote on its own line, indented — is SEEN by registrationsIn for EVERY verb (fix round 2, R14)', () => {
    const anchor = "app.post('/api/updates/ack', async (req, reply) => {";
    expect(UPDATE_SRC, 'the ack registration line moved — re-point this control at it').toContain(anchor);

    // CONTROL (R14's own shape): before this fix, `verbRe` required the
    // quote immediately after `(`, so this Prettier-style reflow — legal
    // JavaScript, and exactly what a formatter produces on a long argument
    // list — matched nothing at all.
    const plantedWrapped = UPDATE_SRC.replace(anchor,
      `app.put(\n    '/api/updates/x',\n    async (req, reply) => { reply.code(200).send({ ok: true }); },\n  );\n\n  ${anchor}`);
    expect(registrationsIn(plantedWrapped).map((r) => r.key), 'a formatter-wrapped app.put went unseen')
      .toContain('PUT /api/updates/x');

    // Every verb, not only put — `\s*` sits in the shared verb alternation, not a per-verb branch.
    for (const verb of ['get', 'post', 'delete', 'patch']) {
      const plantedVerb = UPDATE_SRC.replace(anchor,
        `app.${verb}(\n    '/api/updates/reflow-${verb}',\n    async (req, reply) => { reply.code(200).send({ ok: true }); },\n  );\n\n  ${anchor}`);
      expect(registrationsIn(plantedVerb).map((r) => r.key), `a formatter-wrapped app.${verb} went unseen`)
        .toContain(`${verb.toUpperCase()} /api/updates/reflow-${verb}`);
    }

    expect(registrationsIn(UPDATE_SRC).map((r) => r.key)).not.toContain('PUT /api/updates/x');
  });

  it("CLAUDE.md's box-token bullet names every update route by its backticked verb and path", () => {
    // Anchored on the backticked VERB + path, because a bare `/api/updates` is a
    // substring of every sibling and would be satisfied by any of them.
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **').replace(/\s+/g, ' ');
    for (const key of REGISTERED) {
      expect(bullet, `the bullet does not name \`${key}\` — the update surface grew and the sentence did not`)
        .toContain(`\`${key}\``);
    }
  });
});

// ── the token surface (box-token lifecycle, spec 4.6) ────────────────────────
//
// `server/src/token/routes.ts` is the FOURTH file that registers routes. Run over
// it by construction, as the update surface is: no handler there consults the
// box token, `CODE_DOORS` and `TOKEN_DOORS` together name exactly what it
// registers, a planted box-token call is SEEN (the control), and CLAUDE.md names
// both routes after its "What does need saying here" split, so the lanes clause
// never reads the claim door as a lane.
describe('the token surface: a code door and a session-only rotate, no box-token lane', () => {
  const REGISTERED = registrationsIn(TOKEN_SRC).map((r) => r.key);

  it('token/routes.ts registers what the checks below reason over', () => {
    expect(REGISTERED, 'the token scan collapsed — this describe is over nothing')
      .toHaveLength(CODE_DOORS.length + TOKEN_DOORS.length);
    expect(new Set(REGISTERED).size, 'a route is registered twice').toBe(REGISTERED.length);
  });

  it('no handler there consults the box token, so the lane count stays where it was', () => {
    expect(TOKEN_LANES).toEqual([]);
    for (const p of [...CODE_DOORS, ...TOKEN_DOORS]) {
      expect(ALL_LANES.map((k) => k.slice(k.indexOf(' ') + 1)), `${p} became a box-token lane`).not.toContain(p);
    }
  });

  it('CODE_DOORS and TOKEN_DOORS are exactly what the file registers, in both directions', () => {
    const paths = REGISTERED.map((k) => k.slice(k.indexOf(' ') + 1));
    expect([...paths].sort(),
      'token/routes.ts and CODE_DOORS/TOKEN_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...CODE_DOORS, ...TOKEN_DOORS].sort());
  });

  it('the code door is EXEMPT and the rotate route is not (gate.ts, read as text)', () => {
    for (const p of CODE_DOORS) expect(GATE_SRC, `${p} has no EXEMPT entry`).toContain(`  ['POST ${p}',`);
    for (const p of TOKEN_DOORS) expect(GATE_SRC, `${p} became EXEMPT`).not.toContain(`  ['POST ${p}',`);
  });

  it('a box-token call planted in token/routes.ts is SEEN — the lane source is live, not decorative', () => {
    const anchor = "app.post('/api/token/rotate', async (_req, reply) => {";
    expect(TOKEN_SRC, 'the rotate registration line moved — re-point this control at it').toContain(anchor);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = TOKEN_SRC.replace(anchor, `${anchor}\n    ${call}`);
      expect(lanesIn(planted), `a planted ${call} went unseen`).toContain('POST /api/token/rotate');
    }
    expect(lanesIn(TOKEN_SRC)).not.toContain('POST /api/token/rotate');
  });

  it("CLAUDE.md's box-token bullet names both routes, after its split, and never as a lane", () => {
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **').replace(/\s+/g, ' ');
    const split = bullet.indexOf('What does need saying here');
    expect(split, "the bullet's split anchor moved").toBeGreaterThan(0);
    for (const p of [...CODE_DOORS, ...TOKEN_DOORS]) {
      expect(bullet.slice(split), `the bullet does not name ${p} after its split`).toContain(`\`POST ${p}\``);
      expect(bullet.slice(0, split), `the bullet names ${p} inside its lanes clause`).not.toContain(p);
    }
  });
});

// Task 10 (account-pool-membership wave 1): the account side's freshness
// dependency, named in CLAUDE.md's Account-pools bullet per spec §8 ("named,
// not discovered") and pinned here against `_acct_pool_state`'s own body —
// copying this file's `passage()` mechanism onto a different corpus, per the
// task brief, rather than growing `pools-prose.test.ts`'s already-large
// CLAUDE.md describe block with a mechanism it did not need until now.
//
// BOTH DIRECTIONS, for the reason this file's own header gives for
// `EXEMPT_BUT_AUTHENTICATED` and `SESSION_ONLY_ALL` above: a prose pin that
// only checks presence agrees with itself while both lie. Under-claim: every
// word `_acct_pool_state` can actually answer must be named in the bullet.
// Over-claim: every pool-freshness state word the bullet names must be one
// `_acct_pool_state` can actually answer — checked against that reader's own
// REAL vocabulary, derived fresh each run, not a second hand-kept list next
// to the first.
describe("CLAUDE.md: the account-pool freshness dependency is named, not discovered (task 10)", () => {
  /** `_acct_pool_state`'s own body, comment-stripped, then every `echo`
   *  target it can reach — the same extraction `pools-prose.test.ts`'s
   *  `readerWords()` runs over `_project_pool_state`, copied here for the
   *  account-side sibling because that helper is unexported and file-local. */
  const ACCT_STATE_WORDS = (): string[] => {
    const body = passage('ccd, _acct_pool_state', CCD_SRC,
      '_acct_pool_state() {', '\n# THE RULE, spelled once in this language');
    const code = body.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const words = [...new Set([...code.matchAll(/\becho\s+"?([a-z]+)/g)].map((m) => m[1]!))];
    expect(words.length, 'the account-side reader vocabulary collapsed — this derivation is over nothing')
      .toBeGreaterThan(3);
    return words;
  };

  const bullet = (): string =>
    passage('CLAUDE.md, the account-pools bullet', CLAUDE_MD,
      '- **Account pools', '\n## Coordination (Build 7) invariants').replace(/\s+/g, ' ');

  it('_acct_pool_state answers the five-word vocabulary the checks below assume (a ratchet, not a follower)', () => {
    // If ccd grows or drops a word, THIS reds first, naming the drift, rather
    // than the under/over-claim checks below silently widening or narrowing
    // what they accept.
    expect(ACCT_STATE_WORDS().sort()).toEqual(['malformed', 'named', 'stale', 'unreadable', 'untagged']);
  });

  it('names every word _acct_pool_state can emit (under-claim direction)', () => {
    const b = bullet();
    for (const w of ACCT_STATE_WORDS()) {
      expect(b, `the bullet under-claims: _acct_pool_state can answer "${w}" and the bullet never says so`)
        .toMatch(new RegExp(`\\b${w}\\b`));
    }
  });

  it('names no pool-freshness state word _acct_pool_state cannot emit (over-claim direction)', () => {
    // The candidate list is a FIXED snapshot of the known pool-freshness
    // vocabulary (today identical to `ACCT_STATE_WORDS()`'s own answer,
    // deliberately not read FROM that derivation) — so a future edit that
    // narrows what `_acct_pool_state` can answer, while the bullet keeps
    // claiming the word it lost, reds here instead of the check quietly
    // comparing a live derivation against itself.
    const CANDIDATE_STATE_WORDS = ['malformed', 'named', 'stale', 'unreadable', 'untagged'];
    const legal = new Set(ACCT_STATE_WORDS());
    const b = bullet();
    for (const w of CANDIDATE_STATE_WORDS) {
      if (new RegExp(`\\b${w}\\b`).test(b)) {
        expect(legal.has(w),
          `the bullet states pool-freshness state word "${w}", which _acct_pool_state cannot emit`)
          .toBe(true);
      }
    }
  });

  it('names the freshness dependency itself, not merely its vocabulary', () => {
    const b = bullet();
    expect(b, 'the "freshness dependency" sentence is missing — spec §8 requires it named, not discovered')
      .toMatch(/freshness dependency/);
    expect(b, 'the bullet no longer says the absent-file meanings differ between the two readers')
      .toMatch(/have not synced/);
    expect(b, 'the bullet no longer says the server does not nudge convergence')
      .toMatch(/never nudges/);
    expect(b, 'the bullet no longer names the timer that pulls the projection')
      .toContain('ccd-pool-sync.timer');
    expect(b, 'the bullet no longer names the resolved-pool document')
      .toContain('/api/pools/epoch');
  });
});

// The capability read is a separate surface, not a box-token lane.
describe('the draft review read surface', () => {
  const REVIEW_SRC = read('server/src/review/routes.ts');
  // The capability door, then the page and its two refused spellings (R2.2), in registration order.
  const REVIEW_DOORS = ['POST /api/review/open', 'GET /review', 'GET /review.html', 'GET /review/'];
  // The plugin's instance is named scope; normalize that receiver for the shared slicer.
  const normalized = (src: string): string => src.replace(/\bscope\./g, 'app.');
  const registered = (src: string): string[] => registrationsIn(normalized(src)).map((r) => r.key);
  const anchor = "}, async (req, reply) => {";
  const neverRead = (src: string): string[] => {
    const start = src.indexOf("scope.post('/api/review/open'");
    expect(start, 'review registration missing').toBeGreaterThan(-1);
    const end = src.indexOf('\n    });', start);
    expect(end, 'review registration end missing').toBeGreaterThan(start);
    const body = src.slice(start, end);
    return NEVER.filter((term) => body.includes(term));
  };
  const NEVER = ['req.cookies', 'checkMailToken', 'requireMailToken', 'runCcd', 'ReviewTreeReader', 'docs.readers'];
  // The page routes sit after the open door in the same file: from the first of them to the end of the file.
  const pageAnchor = "app.get('/review'";
  const pageNeverRead = (src: string): string[] => {
    const start = src.indexOf(pageAnchor);
    expect(start, 'review page registration missing').toBeGreaterThan(-1);
    const body = src.slice(start);
    return NEVER.filter((term) => body.includes(term));
  };

  it('REVIEW_DOORS and registrations agree in both directions; the read door and the page are exempt, the 404s are not', () => {
    expect(registered(REVIEW_SRC)).toEqual(REVIEW_DOORS);
    expect(lanesIn(normalized(REVIEW_SRC))).toEqual([]);
    expect(GATE_SRC).toContain("  ['POST /api/review/open',");
    expect(GATE_SRC).toContain("  ['GET /review',");
    expect(GATE_SRC).toContain('reason 9');
    for (const key of ['GET /review.html', 'GET /review/']) expect(GATE_SRC, `${key} must stay gated`).not.toContain(`  ['${key}',`);
  });

  it('the open registration never reads session, token, or fleet dependencies', () => {
    expect(neverRead(REVIEW_SRC)).toEqual([]);
  });

  it('the page registrations never read session, token, or fleet dependencies', () => {
    expect(pageNeverRead(REVIEW_SRC)).toEqual([]);
  });

  it.each(NEVER)('sees a separately planted %s in the page handlers', (term) => {
    expect(pageNeverRead(`${REVIEW_SRC}\n${term};`)).toContain(term);
  });

  it('sees a box-token call planted in a page handler', () => {
    const planted = REVIEW_SRC.replace("app.get('/review.html', async (_req, reply) => {",
      "app.get('/review.html', async (req, reply) => {\n    requireMailToken(req, reply);");
    expect(planted).not.toEqual(REVIEW_SRC);
    expect(lanesIn(normalized(planted))).toEqual(['GET /review.html']);
  });

  it.each(['req.cookies', 'checkMailToken', 'requireMailToken', 'runCcd', 'ReviewTreeReader', 'docs.readers'])
  ('sees a separately planted %s in the open handler', (term) => {
    expect(REVIEW_SRC).toContain(anchor);
    expect(neverRead(REVIEW_SRC.replace(anchor, `${anchor}\n      ${term};`))).toContain(term);
  });

  it('sees a direct box-token call planted in the open handler', () => {
    expect(REVIEW_SRC).toContain(anchor);
    const planted = REVIEW_SRC.replace(anchor, `${anchor}\n      requireMailToken(req, reply);`);
    expect(lanesIn(normalized(planted))).toEqual(['POST /api/review/open']);
  });

  it('sees an added registration and a missing listed registration', () => {
    const added = `${REVIEW_SRC}\nscope.delete('/api/review/extra', async () => {});`;
    expect(registered(added)).toContain('DELETE /api/review/extra');
    expect(registered(added)).not.toEqual(REVIEW_DOORS);
    expect(registered(REVIEW_SRC.replace("scope.post('/api/review/open'", "scope.post('/api/review/other'")))
      .not.toEqual(REVIEW_DOORS);
  });
});

// ── the docs surface (the native Docs reader's W3, design 2026-10-01 §3.13) ───
//
// `server/src/docs/routes.ts` is the FIFTH file that registers routes. Its twenty-two are session-gated, NOT EXEMPT and
// consult no box token at all (§3.4: "No box token is used"), so the census here is the update surface's, minus the
// one lane: every registration it reads is a door in `DOCS_DOORS`, in both directions, and no docs file consults the
// token. EVERY file under `server/src/docs/` is read, not `routes.ts` alone: a box-token call in the plugin's own
// hooks would gate all twenty-two routes as surely as one in a handler. `DOCS_DOORS` joins neither `SESSION_ONLY_ALL` nor
// `ALL_LANES`: a docs read or refresh is not a coordination write, so CLAUDE.md's box-token bullet owes it no
// sentence and no number word moves. And the page grammar's prefix is never a SERVER route (§3.13's new scan): a
// `/docs/...` URL is the PWA's page, answered by the SPA shell, under every file in `server/src`.
describe('the docs surface: twenty-two session-gated doors, no box token, no /docs route (spec 2026-10-01 §3.13)', () => {
  const DOCS_SRC = read('server/src/docs/routes.ts');
  /** Every source file of the docs surface, by listing the directory, so a file added there is read without an edit
   *  here. */
  const DOCS_FILES = readdirSync(path.join(REPO, 'server', 'src', 'docs'))
    .filter((f) => f.endsWith('.ts')).sort().map((f) => `server/src/docs/${f}`);
  /** The twenty-two doors, by path (§3.4; the history door, rich-docs spec G4; the where door, W88 B4; the programme read, W96; the range door, X2 P1; the outside folders' seven, X2 P2; the settings pair, X2 P4.3; the artifact tier's five, X5 A2.3). Hand-kept for the NAMES only: the cases below derive the same set from the file
   *  and compare in both directions, so a route there cannot join or leave without this literal moving. */
  const DOCS_DOORS = ['/api/docs/projects', '/api/docs/:project/tree', '/api/docs/:project/file',
    '/api/docs/:project/history',
    '/api/docs/:project/where',
    '/api/docs/:project/programme',
    '/api/docs/:project/range',
    '/api/docs/:project/refresh',
    // The outside folders (X2 P2.3, spec 2026-11-18 §7): the labels read and Add share a path (GET and POST), the
    // `:label` door is Remove (DELETE), and the three folder reads; session-gated, no box token, like the six above.
    '/api/docs-folders', '/api/docs-folders', '/api/docs-folders/paths', '/api/docs-folders/:label',
    '/api/docs-folders/:label/tree', '/api/docs-folders/:label/file', '/api/docs-folders/:label/range',
    // The docs settings (X2 P4.3, spec 2026-11-18 §7): one path, GET and PUT; session-gated, no box token, like the thirteen above.
    '/api/docs/settings', '/api/docs/settings',
    // The artifact tier's console doors (X5 A2.3, spec 2026-11-19 §3.2): the list read and the mint share a path (GET and POST),
    // the scope read, Revoke and Revoke all; session-gated by the account gate or by the root gate, no box token, like the fifteen above.
    '/api/docs/artifacts', '/api/docs/artifacts', '/api/docs/artifacts/scope', '/api/docs/artifacts/:id/revoke',
    '/api/docs/artifacts/revoke-all'];
  const REGISTERED = registrationsIn(DOCS_SRC).map((r) => r.key);
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);
  /** The registration lines the planted-call controls anchor on (the plan's fixed registration text). */
  const TREE_LINE = "app.get('/api/docs/:project/tree', { exposeHeadRoute: false }, async (req, reply) => {";
  const REFRESH_LINE = "app.post('/api/docs/:project/refresh', async (req, reply) => {";
  /** Every `.ts` file under `server/src`, repo-relative. */
  const SERVER_FILES = (readdirSync(path.join(REPO, 'server', 'src'), { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts')).sort().map((f) => `server/src/${f.split(path.sep).join('/')}`);

  it('docs/routes.ts registers what the checks below reason over, and every docs file is read', () => {
    // Anti-vacuity: every loop below is over REGISTERED, DOCS_FILES or SERVER_FILES.
    expect(REGISTERED.length, 'the docs scan collapsed — this describe is over nothing').toBe(DOCS_DOORS.length);
    expect(new Set(REGISTERED).size, 'a docs route is registered twice').toBe(REGISTERED.length);
    expect(DOCS_FILES, 'the docs directory listing lost a file this census must read').toEqual(expect.arrayContaining([
      'server/src/docs/cache.ts', 'server/src/docs/hooks.ts', 'server/src/docs/lane.ts', 'server/src/docs/routes.ts',
    ]));
    expect(SERVER_FILES, 'the server/src listing is not recursive — the /docs scan would miss every subdirectory')
      .toEqual(expect.arrayContaining(['server/src/server.ts', 'server/src/docs/routes.ts', 'server/src/coord/routes.ts']));
  });

  it('DOCS_DOORS is exactly what docs/routes.ts registers, in both directions', () => {
    expect(REGISTERED.map(pathOf).sort(),
      'docs/routes.ts and DOCS_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...DOCS_DOORS].sort());
  });

  it('no docs file consults the box token, and no docs handler is a lane (§3.4: no box token is used)', () => {
    for (const rel of DOCS_FILES) {
      const src = read(rel);
      for (const re of GATE_PATTERNS) {
        expect(re.test(src), `${rel} consults the box token (${re.source}) — a docs route would be gated by it`)
          .toBe(false);
      }
    }
    expect(lanesIn(DOCS_SRC)).toEqual([]);
  });

  it('a box-token call planted after the tree GET or the refresh POST is SEEN — the lane source is live', () => {
    // The control for the two cases above: they would pass just as green over a scanner that could not see this file.
    for (const [anchor, k] of [[TREE_LINE, 'GET /api/docs/:project/tree'],
      [REFRESH_LINE, 'POST /api/docs/:project/refresh']] as const) {
      expect(DOCS_SRC, `the registration line of ${k} moved — re-point this control at it`).toContain(anchor);
      for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
        const planted = DOCS_SRC.replace(anchor, `${anchor}\n    ${call}`);
        expect(lanesIn(planted), `a planted ${call} in ${k} went unseen`).toEqual([k]);
        expect(GATE_PATTERNS.some((re) => re.test(planted)), `a planted ${call} went unseen by the file scan`)
          .toBe(true);
      }
    }
  });

  it('a route planted with another verb, or through app.route(), is SEEN and breaks the both-directions equality', () => {
    const plants = [
      ["app.delete('/api/docs/x', async (req, reply) => { reply.code(200).send({ ok: true }); });", 'DELETE /api/docs/x'],
      ["app.route({ method: 'PUT', url: '/api/docs/y', handler: async (req, reply) => { if (req) { reply.code(200).send({ ok: true }); } } });",
        'PUT /api/docs/y'],
    ] as const;
    for (const [text, k] of plants) {
      const planted = registrationsIn(`${DOCS_SRC}\n${text}\n`).map((r) => r.key);
      expect(planted, `a planted ${k} went unseen`).toContain(k);
      expect(planted.map(pathOf).sort(), `a planted ${k} left the door set unchanged`)
        .not.toEqual([...DOCS_DOORS].sort());
      expect(REGISTERED).not.toContain(k);
    }
  });

  it('DOCS_DOORS joins neither the session-only coordination writes nor the box-token lanes', () => {
    for (const door of DOCS_DOORS) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });

  /** Pages that remember (Docs interactive pages M1.4): the one other file admitted, and only for its own prefix. */
  const PAGE_MEMORY_FILE = 'server/src/coord/pageMemoryRoutes.ts';
  const PAGE_MEMORY_PREFIX = '/api/docs-page-memory';
  /** The `/api/docs` registrations in `files` that are neither the docs plugin's own nor page memory's, as `rel: key`. */
  const misplacedDocsRoutes = (files: ReadonlyArray<readonly [string, string]>): string[] => {
    const out: string[] = [];
    for (const [rel, text] of files) {
      for (const { key: k } of registrationsIn(text)) {
        const p = pathOf(k);
        if (!p.startsWith('/api/docs') || rel === 'server/src/docs/routes.ts') continue;
        if (rel === PAGE_MEMORY_FILE && (p === PAGE_MEMORY_PREFIX || p.startsWith(`${PAGE_MEMORY_PREFIX}/`))) continue;
        out.push(`${rel}: ${k}`);
      }
    }
    return out;
  };

  it('every /api/docs route lives in docs/routes.ts, and no file in server/src registers a /docs route', () => {
    // §3.13's new scan, over every file and through the quote-agnostic `registrationsIn`: a docs route registered
    // anywhere else would miss the docs plugin's provenance and response policy, and a `/docs` route would answer a
    // URL that is the PWA's page. One file is admitted beside docs/routes.ts, for one prefix only: page memory's eight
    // doors (Docs interactive pages M1.4) register from coord/pageMemoryRoutes.ts INSIDE the docs plugin's scope. This
    // scan cannot see a scope, so it is no proof that those doors carry the plugin's policies: what proves it is the
    // routes suite's "the docs wall, by behaviour", which asks every door without the marker, as a navigation and from
    // another site, dark and armed, and reads 403 `foreign-request` each time.
    const misplaced = misplacedDocsRoutes(SERVER_FILES.map((rel) => [rel, read(rel)] as const));
    const pageRoutes: string[] = [];
    for (const rel of SERVER_FILES) {
      for (const { key: k } of registrationsIn(read(rel))) {
        if (pathOf(k).startsWith(DOCS_PAGE_PREFIX)) pageRoutes.push(`${rel}: ${k}`);
      }
    }
    expect(misplaced, 'a docs route is registered outside the docs plugin').toEqual([]);
    expect(pageRoutes, 'a server route answers the Docs page prefix').toEqual([]);
  });

  it('the page memory admission is that file and that prefix only: two planted routes are SEEN', () => {
    const body = 'async (req, reply) => { reply.code(200).send({ ok: true }); }';
    // Another /api/docs path in the admitted file still reds.
    const inFile = `${read(PAGE_MEMORY_FILE)}\napp.get('/api/docs-other', ${body});\n`;
    expect(misplacedDocsRoutes([[PAGE_MEMORY_FILE, inFile]]), 'a planted /api/docs-other in the page memory file went unseen')
      .toEqual([`${PAGE_MEMORY_FILE}: GET /api/docs-other`]);
    // The admitted prefix in any other file still reds.
    const other = 'server/src/coord/routes.ts';
    const inOther = `${read(other)}\napp.get('${PAGE_MEMORY_PREFIX}', ${body});\n`;
    expect(misplacedDocsRoutes([[other, inOther]]), 'a planted page memory path in another file went unseen')
      .toEqual([`${other}: GET ${PAGE_MEMORY_PREFIX}`]);
  });

  it('a /docs route planted in each quote form, or through app.route(), is SEEN by that scan', () => {
    const body = 'async (req, reply) => { reply.code(200).send({ ok: true }); }';
    for (const text of [
      `app.get('${DOCS_PAGE_PREFIX}/x', ${body});`,
      `app.get("${DOCS_PAGE_PREFIX}/x", ${body});`,
      'app.get(\x60' + DOCS_PAGE_PREFIX + '/x\x60, ' + body + ');',
      `app.route({ method: 'GET', url: '${DOCS_PAGE_PREFIX}/x', handler: ${body} });`,
    ]) {
      const keys = registrationsIn(`${DOCS_SRC}\n${text}\n`).map((r) => r.key);
      expect(keys.filter((k) => pathOf(k).startsWith(DOCS_PAGE_PREFIX)), `${text} went unseen`)
        .toEqual([`GET ${DOCS_PAGE_PREFIX}/x`]);
    }
  });
});

// ── comments on a document section: the reader's doors (spec 2026-11-30-docs-section-comments-design.md §8, §10) ──────
//
// `server/src/coord/docCommentsRoutes.ts` registers the reader's doors: the destination read (SC1), the send and the
// console's list (SC2), and Notify (SC3). Each is session-gated
// behind the account gate, NOT EXEMPT, and consults no box token, so the census is the docs surface's: every registration
// the file holds is a door in `DOC_COMMENT_READER_DOORS`, in both directions, and the file is no lane source. Like the docs
// doors it joins neither `SESSION_ONLY_ALL` nor `ALL_LANES`, so no number word moves; the send (SC2) and Notify (SC3) write
// `coord.db` with no box token, and CLAUDE.md's box-token bullet names the reader's doors and the coordinator's by verb and
// path, which the last case below pins in both directions. The coordinator's doors (SC3) live in another file, as lanes
// (`DOC_COMMENT_COORD_LANES`).
describe('comments on a document section: the reader doors are session-gated, no box token (spec 2026-11-30 §10)', () => {
  const READER_SRC = read('server/src/coord/docCommentsRoutes.ts');
  /** Hand-kept for the NAMES only: the case below derives the same set from the file and compares in both directions. */
  const DOC_COMMENT_READER_DOORS = ['GET /api/doc-comments/destination', 'POST /api/doc-comments', 'GET /api/doc-comments',
    'POST /api/doc-comments/:id/renotify'];
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);

  it('DOC_COMMENT_READER_DOORS is exactly what the reader file registers, in both directions', () => {
    expect(registrationsIn(READER_SRC).map((r) => r.key).sort(),
      'docCommentsRoutes.ts and DOC_COMMENT_READER_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...DOC_COMMENT_READER_DOORS].sort());
  });

  it('no reader door consults the box token, none is EXEMPT, and none joins the coordination writes or the lanes', () => {
    for (const re of GATE_PATTERNS) expect(re.test(READER_SRC), `docCommentsRoutes.ts consults the box token (${re.source})`).toBe(false);
    expect(lanesIn(READER_SRC)).toEqual([]);
    for (const k of registrationsIn(READER_SRC).map((r) => r.key)) {
      expect(read('server/src/auth/gate.ts'), `${k} is EXEMPT — the reader's doors sit behind the auth gate`).not.toContain(`  ['${k}',`);
    }
    for (const door of DOC_COMMENT_READER_DOORS.map(pathOf)) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });

  it("CLAUDE.md's box-token bullet names every comment door by its backticked verb and path, in both directions", () => {
    // The update doors' pin, over the comment doors: the reader's four and the coordinator's three, found in the bullet by
    // their path (every route of the two files has `doc-comments` in it), and compared with what the two files register.
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **').replace(/\s+/g, ' ');
    const named = bullet.match(/`(?:GET|POST|PUT|PATCH|DELETE) [^` ]*\/doc-comments[^` ]*`/g) ?? [];
    expect([...new Set(named)].sort(), 'the bullet names a comment door that no file registers, or leaves one out')
      .toEqual([...DOC_COMMENT_READER_DOORS, ...DOC_COMMENT_COORD_LANES].map((k) => `\`${k}\``).sort());
    // The rule that protects people: a comment's words reach a coordinator only inside the read door's fenced envelope.
    expect(bullet, 'the bullet lost the sentence that keeps a comment\'s words out of logs, the feed, notices and pushes')
      .toContain("A comment's words reach a coordinator only inside the fenced envelope of the read door, and never a log line, a feed row, a notice or a push.");
  });

  it('a box-token call planted in the destination read is SEEN — the scan is live', () => {
    const anchor = "app.get('/api/doc-comments/destination', { exposeHeadRoute: false }, async (req, reply) => {";
    expect(READER_SRC, 'the registration line moved — re-point this control at it').toContain(anchor);
    const planted = READER_SRC.replace(anchor, `${anchor}\n    requireMailToken(req, reply);`);
    expect(lanesIn(planted)).toEqual(['GET /api/doc-comments/destination']);
  });
});

// ── pages that remember: page memory's eight doors (Docs interactive pages M1.4, spec 2026-12-04 §6.2) ─────────────────
//
// `server/src/coord/pageMemoryRoutes.ts` registers the eight doors inside the docs plugin's scope: the five project doors
// (the read, the save, the revision, the list and the clear) and the three folder twins. Each is session-gated by the
// dark-allowed form the rank door uses, NOT EXEMPT, and consults no box token, so the census is the comment reader
// doors': every registration the file holds is a door in `PAGE_MEMORY_DOORS`, in both directions, and the file is no lane
// source. They join neither `SESSION_ONLY_ALL` nor `ALL_LANES`, so no number word moves. CLAUDE.md's box-token bullet
// names the eight by verb and path (wave 106), which the last case below pins in both directions (wave 107).
describe('pages that remember: the eight doors are session-gated, no box token (spec 2026-12-04 §6.2)', () => {
  const PM_SRC = read('server/src/coord/pageMemoryRoutes.ts');
  /** Hand-kept for the NAMES only: the case below derives the same set from the file and compares in both directions. */
  const PAGE_MEMORY_DOORS = ['GET /api/docs-page-memory', 'GET /api/docs-page-memory/folder', 'PUT /api/docs-page-memory',
    'PUT /api/docs-page-memory/folder', 'GET /api/docs-page-memory/revision', 'GET /api/docs-page-memory/folder/revision',
    'GET /api/docs-page-memory/list', 'POST /api/docs-page-memory/clear'];
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);

  it('PAGE_MEMORY_DOORS is exactly what pageMemoryRoutes.ts registers, in both directions', () => {
    expect(registrationsIn(PM_SRC).map((r) => r.key).sort(),
      'pageMemoryRoutes.ts and PAGE_MEMORY_DOORS disagree — a door was registered, or a name listed, on one side only')
      .toEqual([...PAGE_MEMORY_DOORS].sort());
  });

  it('no door consults the box token, none is EXEMPT, and none joins the coordination writes or the lanes', () => {
    for (const re of GATE_PATTERNS) expect(re.test(PM_SRC), `pageMemoryRoutes.ts consults the box token (${re.source})`).toBe(false);
    expect(lanesIn(PM_SRC)).toEqual([]);
    const gate = read('server/src/auth/gate.ts');
    for (const k of PAGE_MEMORY_DOORS) {
      expect(gate, `${k} is EXEMPT — page memory's doors sit behind the auth gate`).not.toContain(`  ['${k}',`);
      expect(SESSION_ONLY_ALL, `${k} was counted as a coordination write`).not.toContain(pathOf(k));
      expect(ALL_LANES.map(pathOf), `${k} was counted as a box-token lane`).not.toContain(pathOf(k));
    }
  });

  it('a box-token call planted in the project read is SEEN — the scan is live', () => {
    const anchor = PM_SRC.split('\n').find((l) => /app\.get\(\s*'\/api\/docs-page-memory'\s*,/.test(l));
    expect(anchor, "the project read's registration line is not found — re-point this control at it").toBeDefined();
    const planted = PM_SRC.replace(anchor!, `${anchor!}\n    requireMailToken(req, reply);`);
    expect(lanesIn(planted)).toEqual(['GET /api/docs-page-memory']);
  });

  it("CLAUDE.md's box-token bullet names every page memory door by its backticked verb and path, in both directions", () => {
    // The comment doors' pin, over page memory's eight: found in the bullet by their path (every route of the file has
    // `docs-page-memory` in it), and compared with the hand-kept list, which the first case holds to the file.
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **').replace(/\s+/g, ' ');
    const named = bullet.match(/`(?:GET|POST|PUT|PATCH|DELETE) [^` ]*\/docs-page-memory[^` ]*`/g) ?? [];
    expect([...new Set(named)].sort(), 'the bullet names a page memory door that no file registers, or leaves one out')
      .toEqual(PAGE_MEMORY_DOORS.map((k) => `\`${k}\``).sort());
    // The rule that protects people: a page's values stay out of logs, the feed, notices and pushes.
    expect(bullet, "the bullet lost the sentence that keeps a page's values out of logs, the feed, notices and pushes")
      .toContain("A page's values never reach a log line, a feed row, a notice or a push.");
  });
});

// ── the accounts surface (accounts plan Task A14, D-7732; spec 2026-10-18 accounts-connect §13) ─────────────────────
//
// `server/src/accounts/routes.ts` is the SEVENTH file that registers routes: Check and the kill switch, and since A17
// (D-7739) the write routes and the revoke checklist's tick (N6, D-7738), and since A21 (D-7793) the sign-in's four,
// one of them a GET. Spec §13's rule
// for every account route is "session-only: not in EXEMPT, and never accepts a box token", so the census here is the
// docs surface's: every registration is a door in `ACCOUNT_DOORS`, in both directions; no file under
// `server/src/accounts/` consults the box token (a call in the gate or the port would refuse or admit every door as surely
// as one in a handler); none is EXEMPT; and a planted call is SEEN. The doors are session-only fleet acts, not
// coordination writes, so like the docs doors they join neither `SESSION_ONLY_ALL` nor `ALL_LANES`, and CLAUDE.md's
// box-token bullet owes them no sentence.
describe('the accounts surface: twelve session-only doors, no box token (spec 2026-10-18 §13)', () => {
  const ACCOUNTS_SRC = read('server/src/accounts/routes.ts');
  /** Every source file of the accounts context, by listing the directory, so a file added there is read without an
   *  edit here. */
  const ACCOUNTS_FILES = readdirSync(path.join(REPO, 'server', 'src', 'accounts'))
    .filter((f) => f.endsWith('.ts')).sort().map((f) => `server/src/accounts/${f}`);
  /** The doors, by method and path (spec §13.1). Hand-kept for the NAMES only: the cases below derive the same set from
   *  the file and compare in both directions. */
  const ACCOUNT_DOOR_KEYS = ['POST /api/accounts/:id/check', 'POST /api/accounts/:id/enable', 'POST /api/accounts/:id/disable',
    // The write routes (accounts plan Task A17, D-7739) and the revoke checklist's tick (N6, D-7738).
    'POST /api/accounts', 'POST /api/accounts/:id/credential', 'POST /api/accounts/:id/set', 'POST /api/accounts/:id/remove',
    'POST /api/accounts/revoke-ack',
    // The sign-in routes (accounts plan Task A21, D-7793): the status read is the one GET.
    'POST /api/accounts/:id/auth/start', 'GET /api/accounts/:id/auth', 'POST /api/accounts/:id/auth/code',
    'POST /api/accounts/:id/auth/cancel'];
  const ACCOUNT_DOORS = ACCOUNT_DOOR_KEYS.map((k) => k.slice(k.indexOf(' ') + 1));
  const REGISTERED = registrationsIn(ACCOUNTS_SRC).map((r) => r.key);
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);
  const CHECK_LINE = "app.post('/api/accounts/:id/check', act('check'));";

  it('accounts/routes.ts registers what the checks below reason over, and every accounts file is read', () => {
    expect(REGISTERED.length, 'the accounts scan collapsed — this describe is over nothing').toBe(ACCOUNT_DOOR_KEYS.length);
    expect(new Set(REGISTERED).size, 'an account route is registered twice').toBe(REGISTERED.length);
    expect(ACCOUNTS_FILES, 'the accounts directory listing lost a file this census must read').toEqual(expect.arrayContaining([
      'server/src/accounts/gate.ts', 'server/src/accounts/ops.ts', 'server/src/accounts/reconcile.ts', 'server/src/accounts/routes.ts',
    ]));
  });

  it('ACCOUNT_DOORS is exactly what accounts/routes.ts registers, method and path, in both directions', () => {
    expect([...REGISTERED].sort(), 'accounts/routes.ts and ACCOUNT_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...ACCOUNT_DOOR_KEYS].sort());
  });

  it('no accounts file consults the box token, and no account door is EXEMPT (gate.ts, read as text)', () => {
    for (const rel of ACCOUNTS_FILES) {
      const src = read(rel);
      for (const re of GATE_PATTERNS) {
        expect(re.test(src), `${rel} consults the box token (${re.source}) — an account route would be gated by it`).toBe(false);
      }
    }
    expect(lanesIn(ACCOUNTS_SRC)).toEqual([]);
    for (const k of ACCOUNT_DOOR_KEYS) expect(GATE_SRC, `${k} became EXEMPT`).not.toContain(`  ['${k}',`);
  });

  it('a box-token call planted after the check registration is SEEN — the lane source is live', () => {
    expect(ACCOUNTS_SRC, 'the check registration line moved — re-point this control at it').toContain(CHECK_LINE);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = ACCOUNTS_SRC.replace(CHECK_LINE, `${CHECK_LINE}\n    ${call}`);
      expect(GATE_PATTERNS.some((re) => re.test(planted)), `a planted ${call} went unseen by the file scan`).toBe(true);
    }
  });

  it('ACCOUNT_DOORS joins neither the session-only coordination writes nor the box-token lanes', () => {
    for (const door of ACCOUNT_DOORS) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });
});

// ── the test box connect surface (test box connect plan TC12, D-8166; spec §2.1, C14) ───────────────────────────────────
//
// `server/src/testboxAdmin.ts` registers two routes: the status read and the act. Like the accounts doors they are
// session-only fleet acts behind the account gate (never a box token), so the census is the accounts surface's: every
// registration is a door in `TESTBOX_ADMIN_DOOR_KEYS`, in both directions; neither file of the surface consults the box
// token; none is EXEMPT; a planted call is SEEN; and the doors join neither `SESSION_ONLY_ALL` nor `ALL_LANES`, so
// CLAUDE.md's box-token bullet owes them no sentence.
describe('the test box connect surface: two session-only doors, no box token (spec 2026-11-10 §2.1, D-8166)', () => {
  const ADMIN_SRC = read('server/src/testboxAdmin.ts');
  const ADMIN_FILES = ['server/src/testboxAdmin.ts', 'server/src/testboxAudit.ts'];
  const TESTBOX_ADMIN_DOOR_KEYS = ['GET /api/testbox/admin', 'POST /api/testbox/admin/:sub'];
  const REGISTERED = registrationsIn(ADMIN_SRC).map((r) => r.key);
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);

  it('testboxAdmin.ts registers exactly the two doors, once each', () => {
    expect(new Set(REGISTERED).size, 'a test box admin route is registered twice').toBe(REGISTERED.length);
    expect([...REGISTERED].sort(), 'testboxAdmin.ts and TESTBOX_ADMIN_DOOR_KEYS disagree — a route was added or removed on one side only')
      .toEqual([...TESTBOX_ADMIN_DOOR_KEYS].sort());
  });

  it('neither file consults the box token, and no door is EXEMPT (gate.ts, read as text)', () => {
    for (const rel of ADMIN_FILES) {
      const src = read(rel);
      for (const re of GATE_PATTERNS) {
        expect(re.test(src), `${rel} consults the box token (${re.source}) — a test box admin route would be gated by it`).toBe(false);
      }
    }
    expect(lanesIn(ADMIN_SRC)).toEqual([]);
    for (const k of TESTBOX_ADMIN_DOOR_KEYS) expect(GATE_SRC, `${k} became EXEMPT`).not.toContain(`  ['${k}',`);
  });

  it('a box-token call planted after a registration is SEEN — the lane source is live', () => {
    const LINE = "app.get('/api/testbox/admin', async";
    expect(ADMIN_SRC, 'the GET registration line moved — re-point this control at it').toContain(LINE);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = ADMIN_SRC.replace(LINE, `${call}\n  ${LINE}`);
      expect(GATE_PATTERNS.some((re) => re.test(planted)), `a planted ${call} went unseen by the file scan`).toBe(true);
    }
  });

  it('the doors join neither the session-only coordination writes nor the box-token lanes', () => {
    for (const door of TESTBOX_ADMIN_DOOR_KEYS.map(pathOf)) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });
});

// ── the Linear proxy surface (#1444, plan task LK9; spec 2026-10-31 §6.2) ──────────────────────────────────────────────
//
// `server/src/linear/proxyRoutes.ts` is the EIGHTH file that registers routes and the fifth lane source: thirteen routes (`link` since D-8141),
// one per `ccrc-api linear` verb, and every one a box-token lane (R2: the token is checked in each route's own
// `onRequest`, whatever `CCRC_AUTH` says, and no cookie stands in for it). So the census here is the update surface's
// with the sense reversed: every registration is a lane, in both directions with the door list; every one is EXEMPT;
// none is a session-only coordination write; and a registration planted without a token check is SEEN as no lane.
describe('the Linear proxy surface: thirteen box-token lanes, every one EXEMPT (spec 2026-10-31 §6.2)', () => {
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);
  /** The thirteen, by method and path (spec §5.1). Hand-kept for the NAMES only: the cases below derive the same set from
   *  the file and compare in both directions. */
  const LINEAR_PROXY_DOORS = [
    'GET /api/linear/proxy/workspaces', 'GET /api/linear/proxy/teams', 'GET /api/linear/proxy/issues/:id',
    'POST /api/linear/proxy/search', 'GET /api/linear/proxy/issues/:id/comments', 'GET /api/linear/proxy/statuses',
    'GET /api/linear/proxy/projects', 'GET /api/linear/proxy/labels', 'GET /api/linear/proxy/users',
    'POST /api/linear/proxy/issues', 'POST /api/linear/proxy/issues/:id', 'POST /api/linear/proxy/issues/:id/comments',
    'POST /api/linear/proxy/issues/:id/links',
  ];
  const REGISTERED = registrationsIn(LINEAR_PROXY_SRC).map((r) => r.key);

  it('linear/proxyRoutes.ts registers exactly the thirteen doors, each once', () => {
    expect(new Set(REGISTERED).size).toBe(REGISTERED.length);
    expect([...REGISTERED].sort()).toEqual([...LINEAR_PROXY_DOORS].sort());
  });

  it('every registration is a lane, and every lane is EXEMPT with a reason that says box-token gated', () => {
    expect([...LINEAR_PROXY_LANES].sort()).toEqual([...REGISTERED].sort());
    for (const k of LINEAR_PROXY_DOORS) {
      const at = GATE_SRC.indexOf(`  ['${k}',`);
      expect(at, `${k} is not EXEMPT`).toBeGreaterThan(-1);
      expect(GATE_SRC.slice(at, GATE_SRC.indexOf('],', at)), `${k}'s reason does not say how it is gated`).toContain('box-token gated');
    }
  });

  it('no door is a session-only coordination write, and none is dual-credential (no cookie arm)', () => {
    for (const k of LINEAR_PROXY_DOORS) {
      expect(SESSION_ONLY_ALL, `${k} was counted as a session-only write`).not.toContain(pathOf(k));
      const at = GATE_SRC.indexOf(`  ['${k}',`);
      expect(GATE_SRC.slice(at, GATE_SRC.indexOf('],', at)), `${k} claims the cookie-or-token class`).not.toContain('EXEMPT-BUT-AUTHENTICATED');
    }
  });

  it('a registration planted with no token check of its own is SEEN, and is no lane', () => {
    const planted = `${LINEAR_PROXY_SRC}\napp.get('/api/linear/proxy/planted', async (req, reply) => reply.send({ ok: true }));\n`;
    expect(registrationsIn(planted).map((r) => r.key)).toContain('GET /api/linear/proxy/planted');
    expect(lanesIn(planted)).not.toContain('GET /api/linear/proxy/planted');
  });
});

// ── the reader lab's door (the reader lab plan of 2026-11-03, Task 4) ─────────
//
// `server/src/readerLab/routes.ts` is the TENTH file that registers routes. Its three run routes are session-gated, NOT
// EXEMPT, and consult no box token; its probe pair is EXEMPT under gate.ts reason 8 and consults none either. So no lane,
// no door count and no CLAUDE.md sentence moves: the door is no coordination write, as the docs surface is not. EVERY
// file under `server/src/readerLab/` is read, as the docs surface's are: a token check in the counter would gate the
// probe as surely as one in a handler. README's auth paragraph names the probe among the exceptions.
describe('the reader lab door: three session-gated routes, an exempt probe pair, no box token (reader lab plan, Task 4)', () => {
  const LAB_SRC = read('server/src/readerLab/routes.ts');
  /** Every source file of the lab surface, by listing the directory, so a file added there is read without an edit here. */
  const LAB_FILES = readdirSync(path.join(REPO, 'server', 'src', 'readerLab'))
    .filter((f) => f.endsWith('.ts')).sort().map((f) => `server/src/readerLab/${f}`);
  /** The five doors. Hand-kept for the NAMES only: the first case derives the same set from the file, both directions. */
  const LAB_DOORS = ['POST /api/reader-lab/runs', 'GET /api/reader-lab/runs/:nonce', 'POST /api/reader-lab/runs/:nonce/close',
    'GET /api/reader-lab/probe/:nonce/:name', 'POST /api/reader-lab/probe/:nonce/:name'];
  const PROBE_PAIR = ['GET /api/reader-lab/probe/:nonce/:name', 'POST /api/reader-lab/probe/:nonce/:name'];
  const REGISTERED = registrationsIn(LAB_SRC).map((r) => r.key);
  /** The registration line the planted-call control anchors on (the plan's fixed registration text). */
  const OPEN_LINE = "app.post('/api/reader-lab/runs', async (req, reply) => {";

  it('readerLab/routes.ts registers exactly the five doors, each once, and every lab file is read', () => {
    expect(new Set(REGISTERED).size, 'a lab route is registered twice').toBe(REGISTERED.length);
    expect([...REGISTERED].sort(), 'readerLab/routes.ts and LAB_DOORS disagree').toEqual([...LAB_DOORS].sort());
    expect(LAB_FILES).toEqual(['server/src/readerLab/routes.ts', 'server/src/readerLab/runs.ts']);
  });

  it('no lab file consults the box token, and no lab handler is a lane', () => {
    for (const rel of LAB_FILES) {
      const src = read(rel);
      for (const re of GATE_PATTERNS) expect(re.test(src), `${rel} consults the box token (${re.source})`).toBe(false);
    }
    expect(lanesIn(LAB_SRC)).toEqual([]);
  });

  /** Code with comments blanked, so a sentence ABOUT fs or a log line is never counted. One pass, left to right: whichever
   *  opens first wins, a comment or a string, so a `/*` inside a line comment or inside a string opens nothing, and a string
   *  is kept whole. Blanking block comments first read a `/*` written in a line comment as a comment running to the next
   *  `*\/`, which once hid eight lines of routes.ts from this scan (rows RLB-T4-M3 and RLB-T4-M4, review 2480). A `//` right
   *  after a colon, a quote, a backtick or a backslash is not a comment, as before (a URL, a regex). */
  const LAB_LEXEMES = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\[\s\S]|[^`\\])*`|\/\*[\s\S]*?\*\/|(?<![:'"`\\])\/\/[^\n]*/g;
  const labCode = (s: string): string => s.replace(LAB_LEXEMES, (m) => (m.startsWith('/') ? '' : m));
  /** `fs` loaded by import, dynamic import, re-export or require, with or without `node:` and a `/promises` tail. */
  const FS_LOAD = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])(?:node:)?fs(?:\/[^'"\n]*)?\1/;
  const LOGS = /\bconsole\s*\.|\bprocess\s*\.\s*std(?:out|err)\b/;
  const labKeeps = (name: string, text: string): string[] => {
    const code = labCode(text);
    return [FS_LOAD.test(code) ? `${name} loads fs` : '', LOGS.test(code) ? `${name} writes a log line` : ''].filter(Boolean);
  };

  it('no lab file loads fs or writes a log line: the door keeps nothing on disk and logs nothing of its own (design 4.4)', () => {
    for (const rel of LAB_FILES) expect(labKeeps(rel, read(rel)), rel).toEqual([]);
    // CONTROL: every shape is seen, and a comment about one is not.
    for (const src of ["import { readFileSync } from 'node:fs';", "import fs from 'fs';", "import('node:fs/promises');",
      "const f = require('node:fs');", "export { x } from 'node:fs';"]) expect(labKeeps('x', src), src).toEqual(['x loads fs']);
    for (const src of ["console.warn('x');", 'console . log(1);', "process.stdout.write('x');", 'process.stderr.write(1);']) {
      expect(labKeeps('x', src), src).toEqual(['x writes a log line']);
    }
    for (const src of ['// import fs from "node:fs"; console.warn(1)', "/* require('fs') */ const a = 1;"]) {
      expect(labKeeps('x', src), src).toEqual([]);
    }
  });

  // CONTROL: each planted file holds a `/*`, then a guarded call, then a later `*/`, so a scan that blanked block comments
  // first, or that did not keep that kind of string whole, would read from the `/*` to the `*/` as one comment and miss
  // the call between. One case per shape, so each reports on its own: the line comment and the three kinds of string.
  it.each([
    ['a line comment', "// the route GET /* is named here\nconsole.warn('x');\n/* c */ const a = 1;", 'x writes a log line'],
    ['a double-quoted string', 'const key = "GET /*";\nimport fs from \'node:fs\';\n/* c */ const a = 1;', 'x loads fs'],
    ['a single-quoted string', "const key = 'GET /*';\nconst f = require('node:fs');\n/* c */ const a = 1;", 'x loads fs'],
    ['a template literal', "const key = `GET /*`;\nprocess.stdout.write('x');\n/* c */ const a = 1;", 'x writes a log line'],
  ])('a `/*` inside %s opens no comment: the code after it is still read', (_where, src, seen) => {
    expect(labKeeps('x', src), src).toEqual([seen]);
  });

  it('the probe pair is EXEMPT with reason 8, the run routes are not, and none claims a token or the cookie-or-token class', () => {
    for (const k of LAB_DOORS) {
      const at = GATE_SRC.indexOf(`  ['${k}',`);
      if (!PROBE_PAIR.includes(k)) {
        expect(at, `${k} became EXEMPT`).toBe(-1);
        continue;
      }
      expect(at, `${k} is not EXEMPT`).toBeGreaterThan(-1);
      const reason = GATE_SRC.slice(at, GATE_SRC.indexOf('],', at));
      expect(reason, k).toContain('reason 8');
      expect(reason, k).not.toContain('EXEMPT-BUT-AUTHENTICATED');
      expect(reason, k).not.toContain('box-token gated');
    }
  });

  it("README's auth paragraph names the probe among the exceptions", () => {
    const p = passage('README, the auth paragraph', README, 'What is gated, and what is not:', 'Enrolling a passkey');
    expect(p).toContain('`/api/reader-lab/probe/:nonce/:name`');
  });

  it('a box-token call planted after the open registration is SEEN: the lane source is live', () => {
    expect(LAB_SRC, 'the open registration line moved: re-point this control at it').toContain(OPEN_LINE);
    const planted = LAB_SRC.replace(OPEN_LINE, `${OPEN_LINE}\n    requireMailToken(req, reply);`);
    expect(lanesIn(planted)).toEqual(['POST /api/reader-lab/runs']);
  });
});

// Review 4069's F6 (the coordinator's ruling): the frames read is a box-token lane of its own, as `coord-token.test.ts` was
// widened to read it. Mutant W2b (the composed check replaced by `() => false`) reds the first case by name.
describe('the frames read: a helper-registered route whose box-token check is composed in coord/routes.ts', () => {
  it('its composed box-token check is credited to GET /api/testbox/frames, and the status read keeps its own', () => {
    expect(TESTBOX_FRAMES_LANES).toEqual(['GET /api/testbox/frames']);
    expect(COORD_LANES, 'the status read lost its own box-token check').toContain('GET /api/testbox');
    expect(COORD_LANES, 'a helper route was counted twice').not.toContain('GET /api/testbox/frames');
  });
  it('each helper row is held to its own file: the file registers exactly that route, and its handler asks the check it is given', () => {
    for (const { key, file } of Object.values(HELPER_ROUTES)) {
      const src = read(file);
      expect(registrationsIn(src).map((r) => r.key)).toEqual([key]);
      expect(handlerBody(src, key)).toMatch(/d\.boxToken\(req\)/);
    }
    expect(COORD_SRC.match(/\bregisterTestboxFramesRoute\(app\b/g), 'the helper is called once in coord/routes.ts').toHaveLength(1);
  });
});

// ── the kit surface (Kit W1 Task A8, the kit's six operator doors; Kit W3 PR B, the hand run's read) ─────────────────────
//
// `server/src/kit/routes.ts` registers seven doors. Six are the operator's and session-only: three reads under the session
// gate, and three writes behind the account gate (a step-up for the seed, a widening layer and a trusted source), never a box
// token, like the accounts doors. The seventh, `GET /api/kit/route` (Kit W3 PR B), is the sole box-token door and EXEMPT: its one
// caller is `ccrc run`, the operator's own shell on the fleet box, which holds the token and no cookie. None changes coordination
// state a coordinator reads, so the census is the accounts surface's: every registration is a door in `KIT_DOOR_KEYS`, in both
// directions; no kit file but `routes.ts` consults the box token, and there only in the hand run's lane, the one EXEMPT kit door;
// a planted call is SEEN; and the doors join neither `SESSION_ONLY_ALL` nor `ALL_LANES`. CLAUDE.md's box-token bullet names them
// separately, without changing the coordination-write counts.
describe('the kit surface: six session-only doors and one box-token read (Kit W1 A8, Kit W3 PR B)', () => {
  const KIT_SRC = read('server/src/kit/routes.ts');
  /** Every source file of the kit context, by listing the directory, so a file added there is read without an edit here. */
  const KIT_FILES = readdirSync(path.join(REPO, 'server', 'src', 'kit'))
    .filter((f) => f.endsWith('.ts')).sort().map((f) => `server/src/kit/${f}`);
  /** The doors, by method and path. Hand-kept for the NAMES only: the cases below derive the same set from the file. */
  const KIT_DOOR_KEYS = ['GET /api/kit', 'GET /api/kit/drift', 'GET /api/kit/seed', 'POST /api/kit/seed',
    'PUT /api/kit/layers/:scope/:key', 'PUT /api/kit/sources/:name', 'GET /api/kit/route'];
  /** The one kit door that takes the box token (Kit W3 PR B). */
  const KIT_TOKEN_DOOR = 'GET /api/kit/route';
  const KIT_DOORS = KIT_DOOR_KEYS.map((k) => k.slice(k.indexOf(' ') + 1));
  const REGISTERED = registrationsIn(KIT_SRC).map((r) => r.key);
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);
  const SOURCES_LINE = "app.put('/api/kit/sources/:name', async (req, reply) => {";

  it('kit/routes.ts registers what the checks below reason over, each once, and every kit file is read', () => {
    expect(REGISTERED.length, 'the kit scan collapsed — this describe is over nothing').toBe(KIT_DOOR_KEYS.length);
    expect(new Set(REGISTERED).size, 'a kit route is registered twice').toBe(REGISTERED.length);
    expect(KIT_FILES, 'the kit directory listing lost a file this census must read').toEqual(expect.arrayContaining([
      'server/src/kit/decideKit.ts', 'server/src/kit/kitStore.ts', 'server/src/kit/routes.ts',
    ]));
  });

  it('KIT_DOOR_KEYS is exactly what kit/routes.ts registers, method and path, in both directions', () => {
    expect([...REGISTERED].sort(), 'kit/routes.ts and KIT_DOOR_KEYS disagree — a route was added or removed on one side only')
      .toEqual([...KIT_DOOR_KEYS].sort());
  });

  it("CLAUDE.md's box-token bullet names every Kit door by method and path", () => {
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **');
    // The console sign-in doors (Kit W5) share the `/api/kit` prefix and are named in the same bullet: their own describe
    // below holds `KIT_OAUTH_DOORS` to `kit/oauthRoutes.ts`, so the union here is of two sets each checked against its file.
    const oauthDoors = registrationsIn(KIT_OAUTH_SRC).map((r) => r.key);
    expect(bullet.match(/`(?:GET|POST|PUT|PATCH|DELETE) \/api\/kit(?:[\/][^`]+)?`/g)?.sort())
      .toEqual([...REGISTERED, ...oauthDoors].map((key) => `\`${key}\``).sort());
  });
  /** The other kit file that consults the box token by design: the credential gateway's two doors (Kit W4), box-token lanes
   *  counted in `GATEWAY_LANES` above, not operator Kit doors. It may hold those two lanes and nothing else. */
  const GATEWAY_FILE = 'server/src/kit/gatewayRoutes.ts';

  it('the gateway holds its two box-token lanes alone, beside the kit routes\' hand-run read', () => {
    expect(KIT_FILES, 'the gateway moved: re-point GATEWAY_FILE').toContain(GATEWAY_FILE);
    expect(lanesIn(read(GATEWAY_FILE))).toEqual(['POST /api/gateway/tools', 'POST /api/gateway/call']);
    expect(registrationsIn(read(GATEWAY_FILE)).map((r) => r.key)).toEqual(['POST /api/gateway/tools', 'POST /api/gateway/call']);
  });

  it('only the hand run\'s read consults the box token, in its own lane, and only it is EXEMPT (gate.ts, read as text)', () => {
    for (const rel of KIT_FILES.filter((f) => f !== 'server/src/kit/routes.ts' && f !== GATEWAY_FILE)) {
      const src = read(rel);
      for (const re of GATE_PATTERNS) {
        expect(re.test(src), `${rel} consults the box token (${re.source}) — a kit door would be gated by it`).toBe(false);
      }
    }
    expect(lanesIn(KIT_SRC)).toEqual([KIT_TOKEN_DOOR]);
    for (const k of KIT_DOOR_KEYS.filter((d) => d !== KIT_TOKEN_DOOR)) expect(GATE_SRC, `${k} became EXEMPT`).not.toContain(`  ['${k}',`);
    expect(GATE_SRC, `${KIT_TOKEN_DOOR} is not EXEMPT: its caller has no session`).toContain(`  ['${KIT_TOKEN_DOOR}',`);
  });

  it('a box-token call planted after the sources registration is SEEN — the lane source is live', () => {
    expect(KIT_SRC, 'the sources registration line moved — re-point this control at it').toContain(SOURCES_LINE);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = KIT_SRC.replace(SOURCES_LINE, `${SOURCES_LINE}\n    ${call}`);
      expect(GATE_PATTERNS.some((re) => re.test(planted)), `a planted ${call} went unseen by the file scan`).toBe(true);
    }
    expect(lanesIn(KIT_SRC.replace(SOURCES_LINE, `${SOURCES_LINE}\n    requireMailToken(req, reply);`)), 'a planted lane went unseen by the lane slicer')
      .toEqual(['PUT /api/kit/sources/:name', KIT_TOKEN_DOOR]);
  });

  it('KIT_DOORS joins neither the session-only coordination writes nor the box-token lanes', () => {
    // The hand run's read is a box-token READ of the kit context, not a coordination lane, so it is counted in neither.
    for (const door of KIT_DOORS) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });
});

// ── the console sign-in doors (Kit W5, Task 6) ──────────────────────────────────────────────────────────────────────────
//
// `server/src/kit/oauthRoutes.ts` registers six doors: the operator's sign-in to a remote OAuth MCP service, from the Kit page.
// Every one asks the account gate (the sign-in with a step-up), none consults the box token and none is EXEMPT: the callback is
// a top-level navigation that carries the console's cookie. None changes coordination state a coordinator reads, so the census
// is the kit surface's: the file registers exactly `KIT_OAUTH_DOORS`, in both directions; it holds no box-token lane; a planted
// call is SEEN; none is EXEMPT; and the doors join neither `SESSION_ONLY_ALL` nor `ALL_LANES`. CLAUDE.md's box-token bullet
// names them beside the kit doors (the kit surface's bullet case above reads both files).
describe('the console sign-in doors: six session-only doors, no box token (Kit W5)', () => {
  const KIT_OAUTH_DOORS = ['GET /api/kit/services', 'POST /api/kit/services/:service/sign-in', 'GET /api/kit/oauth/callback',
    'POST /api/kit/services/:service/sign-in/code', 'POST /api/kit/services/:service/check', 'POST /api/kit/services/:service/sign-out'];
  const REGISTERED = registrationsIn(KIT_OAUTH_SRC).map((r) => r.key);
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);
  const CHECK_LINE = "app.post('/api/kit/services/:service/check', async (req, reply) => {";

  it('kit/oauthRoutes.ts registers exactly KIT_OAUTH_DOORS, once each, in both directions', () => {
    expect(REGISTERED.length, 'the sign-in scan collapsed — this describe is over nothing').toBe(KIT_OAUTH_DOORS.length);
    expect(new Set(REGISTERED).size, 'a sign-in route is registered twice').toBe(REGISTERED.length);
    expect([...REGISTERED].sort(), 'kit/oauthRoutes.ts and KIT_OAUTH_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...KIT_OAUTH_DOORS].sort());
  });

  it('no door consults the box token, and none is EXEMPT (gate.ts, read as text)', () => {
    for (const re of GATE_PATTERNS) expect(re.test(KIT_OAUTH_SRC), `kit/oauthRoutes.ts consults the box token (${re.source})`).toBe(false);
    expect(lanesIn(KIT_OAUTH_SRC)).toEqual([]);
    for (const k of KIT_OAUTH_DOORS) expect(GATE_SRC, `${k} became EXEMPT`).not.toContain(`  ['${k}',`);
  });

  it('a box-token call planted after the check registration is SEEN — the lane source is live', () => {
    expect(KIT_OAUTH_SRC, 'the check registration line moved — re-point this control at it').toContain(CHECK_LINE);
    expect(lanesIn(KIT_OAUTH_SRC.replace(CHECK_LINE, `${CHECK_LINE}\n    requireMailToken(req, reply);`)), 'a planted lane went unseen by the lane slicer')
      .toEqual(['POST /api/kit/services/:service/check']);
  });

  it('KIT_OAUTH_DOORS joins neither the session-only coordination writes nor the box-token lanes', () => {
    for (const door of KIT_OAUTH_DOORS.map(pathOf)) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });

  it("CLAUDE.md's box-token bullet names every sign-in door by method and path, and the file and the census by name", () => {
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **');
    for (const k of KIT_OAUTH_DOORS) expect(bullet, k).toContain(`\`${k}\``);
    expect(bullet).toContain('`server/src/kit/oauthRoutes.ts`');
    expect(bullet).toContain('`KIT_OAUTH_DOORS`');
  });
});

// ── the Flows doors (flows design 2026-11-19 §8, waves 1, 2 and 3a) ──────────────────────────────────────────────────
//
// `server/src/flows/routes.ts` registers nine routes: the operator's flow definitions, read and edited from the console.
// They are session-only and never a box token: a session never writes a flow (spec §8), and the engine waves read flows in
// process, not over a door. So the census is the kit surface's: every registration is a door in `FLOW_DOORS`, in both
// directions; no file under `server/src/flows/` consults the box token but wave 3b's outcome door (`outcomeRoute.ts`, a
// coordinator's machine lane, counted with the box-token lanes, never one of these doors); none is EXEMPT; a planted call is SEEN; the doors
// join neither `SESSION_ONLY_ALL` nor `ALL_LANES`; and CLAUDE.md's box-token bullet names each door by method and path, in
// both directions, without changing the coordination-write counts (Kit's precedent, brought up to on landing). Wave 2 adds
// the eighth, `PUT /api/flows/default` (the flow new programmes pin); wave 3a the ninth, `GET /api/flows/:id/programmes`
// (the programmes on a flow and where each one is, a read). Kit wave 15 PR A puts the five writes behind the account gate
// (publish and a default that names a flow with the step-up): the same nine doors, the same counts, and CLAUDE.md's
// sentence says so, held below against the source's gate calls.
describe('the Flows doors: nine session-only doors, no box token (flows design 2026-11-19 §8, waves 2 and 3a)', () => {
  const FLOWS_SRC = read('server/src/flows/routes.ts');
  /** Every source file of the flows directory, by listing it, so a file added there is read without an edit here. */
  const FLOWS_FILES = readdirSync(path.join(REPO, 'server', 'src', 'flows'))
    .filter((f) => f.endsWith('.ts')).sort().map((f) => `server/src/flows/${f}`);
  const FLOW_DOORS = ['GET /api/flows', 'GET /api/flows/:id', 'GET /api/flows/:id/versions/:version', 'POST /api/flows',
    'PUT /api/flows/:id/draft', 'POST /api/flows/:id/publish', 'DELETE /api/flows/:id', 'PUT /api/flows/default',
    'GET /api/flows/:id/programmes'];
  const REGISTERED = registrationsIn(FLOWS_SRC).map((r) => r.key);
  const pathOf = (k: string): string => k.slice(k.indexOf(' ') + 1);

  it('flows/routes.ts registers exactly FLOW_DOORS, once each, in both directions', () => {
    expect(REGISTERED.length, 'the Flows scan collapsed — this describe is over nothing').toBe(FLOW_DOORS.length);
    expect(new Set(REGISTERED).size, 'a Flows route is registered twice').toBe(REGISTERED.length);
    expect([...REGISTERED].sort(), 'flows/routes.ts and FLOW_DOORS disagree — a route was added or removed on one side only')
      .toEqual([...FLOW_DOORS].sort());
    expect(FLOWS_FILES, 'the flows directory listing lost a file this census must read').toEqual(expect.arrayContaining([
      'server/src/flows/doors.ts', 'server/src/flows/flowsStore.ts', 'server/src/flows/routes.ts',
    ]));
  });

  it("CLAUDE.md's box-token bullet names every Flows door by method and path, in both directions", () => {
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **');
    expect(bullet.match(/`(?:GET|POST|PUT|PATCH|DELETE) \/api\/flows(?:[\/][^`]+)?`/g)?.sort())
      .toEqual(REGISTERED.map((key) => `\`${key}\``).sort());
  });

  // Kit wave 15 PR A: red when CLAUDE.md still says the writes ask no account gate, or when the source's gate calls change
  // without the sentence (a write that loses its ask, or a step-up added or dropped).
  it("CLAUDE.md's Flows sentence says the writes ask the account gate, as the source does (Kit wave 15 PR A)", () => {
    const bullet = passage('CLAUDE.md, the box-token bullet', CLAUDE_MD,
      '- **Box token gates every coordination WRITE**', '\n- **');
    const at = bullet.indexOf('The Flows doors (flows design 2026-11-19 §8)');
    expect(at, 'the Flows sentence moved out of the box-token bullet').toBeGreaterThan(-1);
    const flows = bullet.slice(at, bullet.indexOf('All nine register from', at)).replace(/\s+/g, ' ');
    expect(flows).not.toContain('ask no account gate yet');
    expect(flows).toContain('each of the five writes asks it first');
    expect(flows).toContain('Publish and setting the default to a flow take the step-up');
    // The source: six asks, one per write and the default's second, two of them with the step-up (publish, a named default).
    const asks = FLOWS_SRC.match(/opts\.gate\(req, reply, \{ cap: null, stepUp: (?:true|false) \}\)/g) ?? [];
    expect(asks.length, 'a Flows write lost or gained an account-gate ask').toBe(6);
    expect(asks.filter((a) => a.includes('stepUp: true')).length, 'a Flows step-up was added or dropped').toBe(2);
  });

  /** The one flows file that consults the box token by design: the flow outcome door (Flows wave 3b, the coordinator's call
   *  2574), a coordinator's machine lane counted in `FLOW_OUTCOME_LANES` above, not an operator's Flows door. It may hold that
   *  one lane and nothing else. */
  const OUTCOME_FILE = 'server/src/flows/outcomeRoute.ts';

  it('the outcome door is the only flows file that consults the box token, and it holds that one lane alone', () => {
    expect(FLOWS_FILES, 'the outcome door moved: re-point OUTCOME_FILE').toContain(OUTCOME_FILE);
    expect(lanesIn(read(OUTCOME_FILE))).toEqual(['POST /api/coord/programmes/:slug/flow-outcome']);
    expect(registrationsIn(read(OUTCOME_FILE)).map((r) => r.key)).toEqual(['POST /api/coord/programmes/:slug/flow-outcome']);
  });

  it('no other flows file consults the box token, and no door is EXEMPT (gate.ts, read as text)', () => {
    for (const rel of FLOWS_FILES.filter((f) => f !== OUTCOME_FILE)) {
      const src = read(rel);
      for (const re of GATE_PATTERNS) {
        expect(re.test(src), `${rel} consults the box token (${re.source}) — a Flows door would be gated by it`).toBe(false);
      }
    }
    expect(lanesIn(FLOWS_SRC)).toEqual([]);
    for (const k of FLOW_DOORS) expect(GATE_SRC, `${k} became EXEMPT`).not.toContain(`  ['${k}',`);
  });

  it('a box-token call planted after a registration is SEEN — the lane source is live (the control)', () => {
    const LINE = "app.post('/api/flows/:id/publish', async (req, reply) => {";
    expect(FLOWS_SRC, 'the publish registration line moved — re-point this control at it').toContain(LINE);
    for (const call of ['requireMailToken(req, reply);', 'checkMailToken(deps.mailToken ?? null, undefined);']) {
      const planted = FLOWS_SRC.replace(LINE, `${LINE}\n    ${call}`);
      expect(lanesIn(planted), `a planted ${call} went unseen`).toEqual(['POST /api/flows/:id/publish']);
    }
  });

  it('the doors join neither the session-only coordination writes nor the box-token lanes', () => {
    for (const door of FLOW_DOORS.map(pathOf)) {
      expect(SESSION_ONLY_ALL, `${door} was counted as a coordination write`).not.toContain(door);
      expect(ALL_LANES.map(pathOf), `${door} was counted as a box-token lane`).not.toContain(door);
    }
  });
});
