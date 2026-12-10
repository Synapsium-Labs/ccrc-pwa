// Typed REST client for ccrc-server. All server state arrives over the two
// WebSocket streams; every WRITE goes through here. Each function throws
// ApiError { status, body } on non-2xx — callers branch on status/body
// (e.g. 409 { error: 'draft-present', draft } from prompt).
import type { FlowAnswer, FlowDoc, FlowParse, FlowProblem, FlowProgrammeRow, FlowsListAnswer } from '../../../shared/flows';
import type { AccountAuthCancelBody, AccountAuthCodeBody, AccountAuthStartAnswer, AccountAuthStartBody, AccountAuthStatusAnswer, AccountSetBody, AccountSignOutAnswer } from '../../../shared/api';
import type { AccountAddAnswer, AccountAddBody, AccountCheckAnswer, AccountCredentialAnswer, AccountCredentialBody, AccountRemoveAnswer, AccountRemoveBody, AccountRemoveCheckAnswer, AccountRevokeAckBody, AccountsResponse, AccountSwitchAnswer, AckAnswer, ApplyUpdateBody, CatalogueState, CatchUp, ClaimSummary, ClaimsListAnswer, CollectLaneRequest, CollectLaneView, CoordCapsView, FleetHealth, FleetSession, IntentWriteAnswer, LifecycleQueryResult, LoginRequest, MoveRequestAnswer, NotifyEvent, PaneHistoryReply, PasskeyAssertFinish, PasskeyAssertStart, PasskeyListResponse, PasskeyRegisterFinish, PasskeyRegisterStart, ProjectPoolWire, ProjectRow, PrView, ProgrammesAnswer, ReapResult, ReviewCapLiftAnswer, ReviewCapView, RollbackUpdateBody, RouteField, RunFindAnswer, RunFindQuery, RunRecordAnswer, RunSignals, RunSpend, RunSummary, SlashCommand, StagedClip, StallWatchRequest, StallWatchView, StepUpAnswer, StepUpStart, UpdatesView, WorkItemState, WsAudit } from '../../../shared/api';
import type { CoordCapsWrite } from '../../../shared/runCap';
import type { FacePool } from '../../../shared/namePool';
import type { LandingPauseAnswer, LandingWithdrawAnswer } from '../../../shared/landingLine';
import type { ArchiveAnswer, CallView, StopAnswer, StopBody, DialogAnswered, DialogTabRequest, DigestAnswer, DigestCorrectAnswer, DigestCorrectBody, InterruptRouteSource, QuestionAnswerBody } from '../../../shared/api';
import type { GoalsVersion, GoalsView, ItemActBody, ItemView, WaitingView } from '../../../shared/ledgers';
import type { ProgrammeStateEdge } from '../../../shared/programmeLifecycle';
import type { AnswerMarkKind, AnswerMarkName, AnswerMarkView } from '../../../shared/answerMarks';
import type { LinearConnectionView } from '../../../shared/linear';
import type { DispatchAbandonRequest, DispatchAbandonView } from '../../../shared/dispatch-abandon';
import type { LaneArmRequest, LaneArmView } from '../../../shared/lane-arm';
import type { OverridesView } from '../../../shared/overrides';
import type { ApprovalCensusWire } from '../../../shared/approval-census';
import type { RunCloseRequest, RunCloseView } from '../../../shared/run-close';
import type { ScopeSweepBusyRequest, ScopeSweepView } from '../../../shared/scope-sweep';
import type { DelegationAdoptRequest, DelegationAdoptView } from '../../../shared/delegation-adopt';
import type { RotateAnswer } from '../../../shared/box-token';
import type { RosterFactsChange } from '../../../shared/rosterFacts';
import type { DecisionHostKind, DecisionRowId, DecisionRowSide } from '../../../shared/decisionModel';
import type { KitLayerScope, SeedExpectation } from '../../../shared/kit';
import { KIT_NO_ANSWER, readKitDrift, readKitSeed, readKitServices, readKitStore } from '../kit/kitWords';
import type { NameListUpload } from '../../../shared/privateNames';
import type { ResolveRead } from '../fleet/workspaceNameWords';
import type { PaneScopeStopState } from '../fleet/paneScopeStopWords';
import type { WitnessTuple } from '../../../shared/authorityWitness';
import { raiseAuthLostFrom } from './auth';
import { ApiError } from './apiError';
import type { Character as CharacterName, FaceNames } from '../../../shared/face';
import { LONG_READ_MS, READ_TIMEOUT_MS, SETUP_READ_MS, limitedFetch, type ReadOpts } from './readLimit';
import type { PageMemoryBatch, PageMemoryClear } from '../../../shared/pageMemory';
import type { PageMemoryTarget } from '../docs/mockup/memoryWire';
import { questionAnswerRequest } from '../session/answerLifecycle';
import { ANSWERED, readDoorAnswer, readDoorRefusal, type DoorAnswer, answered, linearViewOf, linearWorkspacesOf, linearWorkspacesNotConnectedOf, rotateRefusalOf, readRotateStarted, linearNotConnectedOf, readResolve, readProjectAdd, readWorkspaceAdd, readWorkspaceTitle, archiveBody, workspaceAddBody, type ArchiveOptions, type UpdateIntentRequest, type WorkspaceAddAnswer, type WorkspaceAddOptions, type WorkspaceTitleAnswer, type WorkspaceTitleChange, type LinearWorkspacesRead } from './wireReaders';
import { TOKEN_ROTATE_PATH } from '../../../shared/box-token';
import { READER_LAB_RUNS_PATH, readerLabClosePath, readerLabProbePath, readerLabRunPath } from '../../../shared/readerLab';
import {
  DOCS_REQUEST_HEADER, DOCS_REQUEST_HEADER_VALUE, contentClass, docsApi, type DocsFileResponse, type DocsProjectsResponse,
  type DocsHistoryResponse, type DocsRefreshResponse, type DocsTreeResponse, type DocPin, type DocsWhereResponse,
  type DocsProgrammeResponse,
} from '../../../shared/docs';
import type { DocCommentSendAsk } from '../../../shared/docComments';
import { UNREACHABLE, destinationQuery, listQuery, readDestination, readList, readNotify, readReceipt } from '../docs/comments/commentWire';
import {
  declaredRaster, docsAnswerFromError, readDocsEnvelope, readDocsRaster, type DocsAnswer, type DocsLoaders,
  type DocsHistoryLoader, type DocsProgrammeLoader, type DocsWhereLoader,
} from '../docs/failures';
import type {
  DocsFolderAddResponse, DocsFolderFileResponse, DocsFolderRemoveResponse, DocsFolderTreeResponse, DocsFoldersLabelsResponse,
  DocsFoldersPathsResponse, DocsRangeFrameResponse, DocsRangePrepareResponse,
} from '../../../shared/docs';
import type { DocsSettings, DocsSettingsResponse } from '../../../shared/docsTracker';
import type { DocsFolderLoaders } from '../docs/folderPage';
import type { RangeLoader } from '../docs/range/readRange';
import { artifactRefusalOf, type ArtifactAnswer, type ArtifactDoors } from '../docs/artifact/tier';
import type { ArtifactListOk, ArtifactMintOk, ArtifactRevokeOk, ArtifactScopeOk } from '../../../shared/artifacts';
import type { ClaudeRollTargets } from '../../../shared/claudeVersion';
import type { PlainAutoMemoryChoice, PlainAutoMemoryView } from '../../../shared/plainAutoMemory';
import type { CoordinatorAdvisorSetting, CoordinatorAdvisorView } from '../../../shared/coordinatorAdvisor';
import type { RenewalMode, RenewalModeView } from '../../../shared/continuity';
import type { TestboxAdminFields, TestboxAdminSub } from '../../../shared/testbox-admin';
import type { ProjectAddAnswer, ProjectAddBody } from '../../../shared/projectAdd';
import type { LinkingWriteBody, ProjectLinkingWire } from '../../../shared/linking';
import type { DesignateBody, DesignationView, OverlordModelClass, RebindSaw } from '../../../shared/overlord-designation';
import type { ConsentAnswer, ConsentDoorBody, StartNowConsent } from '../../../shared/overlord-consent';
import type { PoolSet } from '../../../shared/poolset';
import type { LadderWire, NarrowingState, Rung } from '../../../shared/overlord-ladder';
import type { ActView, RunRecordOverlordCalls } from '../../../shared/overlordActs';
import type { ReadinessWire } from '../../../shared/overlord-readiness';
import type { ActHeadReadWire } from '../../../shared/actJournalHead';
import {
  chatThreadPath, readChatEarlierAnswer, readChatSendAnswer, readChatThreadAnswer, type ChatEarlierAnswer, type ChatOlder, type ChatSendAnswer,
  type ChatThreadAnswer, type GenerationKey,
} from '../../../shared/overlordChat';
import type { PortfolioView, RankWrite } from '../../../shared/portfolio';
import type { LabelAnswer } from '../../../shared/labelQueue';
import { readLabelRead, readLabelSend, type LabelRead, type LabelSend } from '../labels/labelWords';
import type { PoolRunwayWire } from '../../../shared/loadLines';
import type { AutoTicketChoice, AutoTicketOverride, EpicView, HierarchyAnswer, HierarchyProjectRow, MigrationView, PlanView, RolloutChoice, TicketDoneMode, WorkAnswer } from '../../../shared/plan';
import type { ReceiptIn, ResponseRetentionView, ResponseRowBrief } from '../../../shared/responses';
import type { LinearItemAct, SecretRemoveAnswer, SecretSaveAnswer, StoredSecretsAnswer } from '../../../shared/ledgers';

/** `GET /api/projects/:project/upkeep`'s answer (`hierarchyRoutes.ts`): the Upkeep epic (null before first use) and the inbound closes Linear refused (`at` is the server's `actedAt`, which may be null). */
export interface UpkeepClose { readonly identifier: string; readonly teamKey: string; readonly word: string; readonly at: number | null }
export interface UpkeepAnswer { readonly ok: true; readonly epic: EpicView | null; readonly notClosed: readonly UpkeepClose[] }

/** The operator's ruling on one pending replay quiz run (`POST /api/continuity/quiz-runs/:id/rule`'s body word). */
export type QuizRuleAction = 'confirm' | 'discard';
/** That door's 200: the run's new state and whether it became the baseline (a ruling that is refused rejects instead). */
export interface QuizRuleAnswer { readonly ok: true; readonly id: number; readonly state: string; readonly baseline: boolean }
/** `GET`/`POST /api/face`'s answer. */
export interface FaceAnswer {
  readonly character: CharacterName;
  readonly updatedAt: number;
  /** The saved names, one key per named character (delegated rulings PR 1). Absent from an older server, which the console
   *  reads as "names not supported" and draws no name field; its one reader is `lib/character.ts`. */
  readonly names?: FaceNames;
  /** Whether the one-time "Meet your Overlord" card has ended. Absent with `names`. */
  readonly nameCardEnded?: boolean;
  /** The name pool (delegated rulings PR 13): each character's unused pool names with their ids, and whether its pool is empty.
   *  Absent from an older server, and when the server could not read the pool; `lib/character.ts` reads both as an empty pool. */
  readonly pool?: FacePool;
}

/** `GET`/`POST /api/coord/roll-idle`'s answer (D-7453). */
export interface RollIdleView {
  readonly ok: true;
  readonly targets: ClaudeRollTargets | null;
  readonly default: ClaudeRollTargets;
  readonly choices: readonly ClaudeRollTargets[];
}


// `ApiError` lives in `./apiError` (D-5897, ARCH-05), a leaf that imports nothing, so a pure word module can name
// it without loading this fetch adapter. Re-exported: every existing import, and every screen, keeps its line.
/** `GET /api/runs/:id/items`' answer: the wave's declared ledger, one row per item. */
export interface RunItemsAnswer {
  readonly ok: true;
  readonly items: readonly { readonly id: number; readonly title: string; readonly state: WorkItemState; readonly claimedBy: string | null }[];
}

/** `GET /api/runs/:id/signals`' answer. */
export interface RunSignalsAnswer { readonly ok: true; readonly signals: RunSignals }

export { ApiError };
// The read time limit (console speed, task C1) lives in `./readLimit`, this file being one the growth check holds.
export { ApiTimeout, LONG_READ_MS, READ_TIMEOUT_MS, type ReadOpts } from './readLimit';
/** What a page memory call answers: the status and body of the server's answer, both null when none arrived. */
type PageMemoryCall = { readonly status: number | null; readonly body: unknown };
// The refusal tables and the readers left this file (ARCH-13b): re-exported, so no importer changes a line.
export * from './refusalWords';
export * from './wireReaders';


/** Origin-qualified on purpose: MessageBubble's `absolute()` turns a bare
 *  `/api/...` into `https:///api/...` (empty host), so a root-relative href
 *  would make every thumbnail tap dead. `/api/` is in navigateFallbackDenylist,
 *  so the SPA shell does not hijack it. */
export const clipUrl = (id: string, name: string): string =>
  new URL(`/api/sessions/${encodeURIComponent(id)}/clip/${encodeURIComponent(name)}`,
    location.origin).href;

/** The resolution of a close, as `closeAnswerOf` reads it. */
type CloseAnswer = { released: boolean; childReclaim?: 'queued' | 'not-queued'; alreadyClosed?: true };

/** What a close route answers (`abandonRun`, `actItem`): `released` as before, and the child reclaim's two facts when the server
 *  sent them (F24); an older server sends neither, and an absent `released` reads TRUE. */
async function closeAnswerOf(res: Response): Promise<CloseAnswer> {
  const body = (await res.json().catch(() => ({}))) as { released?: unknown; childReclaim?: unknown; alreadyClosed?: unknown };
  return {
    released: body.released !== false,
    ...(body.alreadyClosed === true ? { alreadyClosed: true as const } : {}),
    ...(body.childReclaim === 'queued' || body.childReclaim === 'not-queued' ? { childReclaim: body.childReclaim } : {}),
  };
}

/** Injectable for tests; defaults to the real global fetch. */
export function createApi(fetchImpl: typeof fetch = (...args) => fetch(...args)) {
  const request = async (path: string, init?: RequestInit, opts?: ReadOpts): Promise<Response> => {
    const res = await limitedFetch(fetchImpl, path, init, opts);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let body: unknown = text;
      try {
        body = JSON.parse(text);
      } catch {
        /* non-JSON error body stays raw text */
      }
      // THE 401 BRANCH (Stage 3a, Task 7). One line, at the one funnel every
      // call in this file goes through, and it SIGNALS rather than decorating
      // the throw: `lib/auth.ts` explains why a rejection each caller must
      // separately catch could never raise exactly one login screen.
      //
      // The rejection below is UNCHANGED — same `ApiError`, same status, same
      // body. Callers await these promises to stop spinners, roll back
      // optimistic edits and release queues; swallowing the rejection (or
      // returning a promise that never settles) would leave the app half
      // committed behind the login screen. What is suppressed is the NOISE, not
      // the failure: `toast()` drops anything fired while the screen is up.
      if (res.status === 401) raiseAuthLostFrom(body);
      throw new ApiError(res.status, body, res.headers.get('content-type'));
    }
    return res;
  };

  const getJson = async <T>(path: string, opts?: ReadOpts): Promise<T> =>
    (await request(path, undefined, opts)).json() as Promise<T>;

  // Page memory's calls (interactive pages M2a.2, M2b.4, M2b.5; design §6.2, §6.3): each with the docs marker, through
  // `request`, so a 401 raises the one sign-in screen, and never rejecting: every answer is `{status, body}` and no answer is
  // `{status: null, body: null}`. `pageMemoryPath` names one page's door (`''`) or its revision door (`'/revision'`).
  const pageMemoryPath = (target: PageMemoryTarget, door: '' | '/revision'): string => {
    const query = new URLSearchParams(target.kind === 'project'
      ? { project: target.project, view: target.view, section: target.section, path: target.path }
      : { label: target.label, section: target.section, path: target.path });
    return `${target.kind === 'project' ? '/api/docs-page-memory' : '/api/docs-page-memory/folder'}${door}?${query}`;
  };
  const pageMemory = async (path: string, init: RequestInit, opts?: ReadOpts): Promise<PageMemoryCall> => {
    const headers = { ...init.headers, [DOCS_REQUEST_HEADER]: DOCS_REQUEST_HEADER_VALUE };
    try {
      const res = await request(path, { ...init, headers }, opts);
      return { status: res.status, body: await res.json().catch(() => null) };
    } catch (err) {
      return err instanceof ApiError ? { status: err.status, body: err.body } : { status: null, body: null };
    }
  };

  /** `getJson`, with a 404 from the read's own path answered as `{ absent: true }`: only an older server, which has no such
   *  read, sends one (Overlord W1 home, plan question 3). Every other failure throws exactly as `getJson` does. */
  const getJsonOrAbsent = async <T>(path: string, opts?: ReadOpts): Promise<T | { readonly absent: true }> =>
    getJson<T>(path, opts).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 404) return { absent: true } as const;
      throw err;
    });

  const postInit = (body?: unknown): RequestInit =>
    body === undefined
      ? { method: 'POST' }
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        };

  const post = async (path: string, body?: unknown): Promise<void> => {
    await request(path, postInit(body));
  };

  /** `post`'s request, byte for byte, with its 2xx answer READ — for a door whose success carries a second outcome
   *  (the archive door's `archived:false`, workspace lifecycle §5.2). An answer that cannot be read resolves to
   *  `unreadable`, `postJsonOr`'s reasoning below: the exchange completed and answered 2xx. */
  const postRead = async <T>(path: string, unreadable: T, body?: unknown): Promise<T> =>
    (await (await request(path, postInit(body))).json().catch(() => unreadable)) as T;

  /** The init a JSON-answering POST sends, spelled ONCE for the two helpers
   *  below. `accept: application/json` on both arms, and no `content-type` at
   *  all when there is nothing to send — the byte-identical request every
   *  `postJson` caller has always made (`reclaimRun`'s own header pin measures
   *  exactly this pair, so a second copy of this shape would be a second thing
   *  to keep in step with it). */
  const jsonInit = (body?: unknown): RequestInit =>
    body === undefined
      ? { method: 'POST', headers: { accept: 'application/json' } }
      : {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(body),
        };

  /** A POST whose RESPONSE is JSON — the passkey ceremonies' shape, where `post`
   *  (which resolves to `void`) would throw the answer away. Same funnel, so a
   *  401 still raises the one login screen. */
  const postJson = async <T>(path: string, body?: unknown): Promise<T> =>
    (await request(path, jsonInit(body))).json() as Promise<T>;

  /** `postJson`'s DEGRADING twin (wave-5 review, MINOR 7, D-1150): the same
   *  send, the same funnel, but an answer that cannot be READ resolves to
   *  `unreadable` instead of rejecting.
   *
   *  THE RESPONSE IS IN HAND BEFORE THE PARSE, and that ordering is the whole
   *  design rather than an accident of expression. By the time `.json()` is
   *  attempted, `request` has already established that the exchange completed
   *  and answered 2xx — so "the answer came back unreadable" is a measured,
   *  separate condition from "the request never happened". A `.catch` wrapped
   *  around `postJson` instead cannot separate them: a connection dropped
   *  before the request left, and a payload truncated after a 200, both arrive
   *  as a TypeError, and folding those together would tell a caller its write
   *  landed when nothing was ever sent. Non-2xx still rejects through the same
   *  funnel, 401 included, so the one login screen still rises.
   *
   *  NOT a default on `postJson` itself, and not an optional argument to it:
   *  the passkey ceremonies and `reclaimRun` all read fields off their answers,
   *  where a silent `{}` is an overloaded null at the seam. Only a caller that
   *  can state a SAFE reading of "no answer" may have this, and it states that
   *  reading in the call. */
  const postJsonOr = async <T>(path: string, unreadable: T, body?: unknown): Promise<T> =>
    (await (await request(path, jsonInit(body))).json().catch(() => unreadable)) as T;

  const sid = (id: string): string => `/api/sessions/${encodeURIComponent(id)}`;

  /** A call whose every answer is read (the Overlord chat's three): a 2xx and a refusal each go to `read` with its status and body,
   *  through the one funnel (a 401 still raises the login screen); only a request with no answer is `none`. */
  const readAnswer = async <T>(path: string, init: RequestInit | undefined, read: (status: number, body: unknown) => T, none: T): Promise<T> => {
    try { const res = await request(path, init); return read(res.status, await res.json().catch(() => null)); } catch (err) { return err instanceof ApiError ? read(err.status, err.body) : none; }
  };

  /** A worktree door's POST (delegation broker wave 5, PR10). A 2xx is read by `readDoorAnswer` (`postJsonOr`: a body that
   *  is not JSON reads `unreadable`, never a thrown parse). A failed request is a door's ANSWER (`readDoorRefusal`, review
   *  1623 F2) in four parts: (1) a door word only at its own status; (2) a word the route vocabulary names that is no door
   *  word never (a 401 `unauthenticated`, which the funnel has already raised, a 403, a 429, a 501 `not-configured`);
   *  (3) a word in neither, which only a newer server sends, only at a door's status, said as a plain refusal; (4) a body
   *  without `ok: false` and a string `error` never. Every other failure rejects with its `ApiError`. */
  const doorPost = async (path: string, body: object): Promise<DoorAnswer> => {
    try {
      return readDoorAnswer(await postJsonOr<unknown>(path, 'unreadable', body));
    } catch (err) {
      const refusal = err instanceof ApiError ? readDoorRefusal(err.status, err.body) : null;
      if (refusal === null) throw err;
      return refusal;
    }
  };

  return {
    /**
     * `POST /api/auth/login` — the ONE write that is made while the gate is
     * refusing everything else (`server/src/auth/gate.ts`'s EXEMPT table).
     *
     * Success is `204 No Content` plus `Set-Cookie`, and `shared/api.ts`
     * declares no `LoginResponse` to go with it: the cookie IS the response, so
     * this resolves to `void` and reads no body. NO SEND-SIDE CHANGE IS NEEDED
     * ANYWHERE — the cookie is same-origin and rides every later request (and
     * every websocket upgrade) automatically; it is `HttpOnly`, so this client
     * never sees it and could not attach it by hand if it wanted to.
     *
     * Takes the whole `LoginRequest` rather than a bare string so the wire shape
     * is checked at the seam by the type its producer declares. The passphrase
     * travels in the BODY and nowhere else — never a query string, never a
     * header, both of which proxies routinely log.
     *
     * Its refusals reach the caller as ordinary `ApiError`s: 401 `wrong`/
     * `unconfigured`, and — note — 429 `locked-out`, which is NOT a 401 and so
     * never touches the funnel's signal at all. `LoginScreen` reads both off the
     * body it catches.
     */
    login: (req: LoginRequest): Promise<void> => post('/api/auth/login', req),

    /**
     * `POST /api/auth/logout` — end THIS session (D-145).
     *
     * It shipped with the server in Task 5 and had NO CALLER until now, which
     * made "sign out" a thing the box could do and the operator could not ask
     * for: the only routes back to a login screen were an empty cookie jar, a
     * `ccrc passwd` rotation, or waiting out a 30-day TTL. `api.ts` deliberately
     * shipped no `logout` at the time because nothing used it, and the gap was
     * only visible from the outside — writing the runbook is what found it.
     *
     * GATED, unlike `login`: only a logged-in caller may end a session, so an
     * already-dead session answers 401 and the funnel above raises the login
     * screen anyway. Both outcomes put the operator in the same place, which is
     * why the caller does not have to distinguish them.
     *
     * Resolves on 204. The `Set-Cookie` that expires the jar is the response —
     * there is no body, and this client could not clear an `HttpOnly` cookie by
     * hand if it wanted to. The LOCAL half (raising the signal so the login
     * screen mounts and both socket ladders park) belongs to the caller:
     * `lib/auth.ts`'s signal is a UI concern and this module is a wire client.
     */
    logout: (): Promise<void> => post('/api/auth/logout'),

    /**
     * THE FOUR PASSKEY CEREMONIES (Task 8). Wire shapes only — the WebAuthn
     * ceremony itself lives in `lib/passkey.ts`, which is the one module that
     * touches `navigator.credentials`; base64url is spoken in `lib/base64url.ts`.
     *
     * The REGISTER pair requires a live session (the server gates it: enrolling
     * a key is something only someone already signed in may do). The ASSERT pair
     * does not, and cannot — it IS the login.
     *
     * `assertFinish` resolves on `204 + Set-Cookie`, exactly like `login`: the
     * cookie is the response, so there is no body to read and nothing for this
     * client to attach by hand (it is `HttpOnly`).
     */
    passkeyRegisterStart: (): Promise<PasskeyRegisterStart> =>
      postJson<PasskeyRegisterStart>('/api/auth/passkey/register/start'),
    passkeyRegisterFinish: (b: PasskeyRegisterFinish): Promise<void> =>
      post('/api/auth/passkey/register/finish', b),
    passkeyAssertStart: (): Promise<PasskeyAssertStart> =>
      postJson<PasskeyAssertStart>('/api/auth/passkey/assert/start'),
    passkeyAssertFinish: (b: PasskeyAssertFinish): Promise<void> =>
      post('/api/auth/passkey/assert/finish', b),

    /**
     * STEP-UP THAT KEEPS THE SESSION (D-5512, spec §3.2; accounts plan Tasks A5, A6). Wire shapes only: the
     * ceremony's browser half is `lib/passkey.ts`'s `assertStepUp`, and the step's state is `accounts/useStepUp.ts`.
     *
     * Unlike the login doors these mint nothing: no cookie, no new session, the same `generation`. Each 200 is the
     * requesting session's new `stepUpFreshUntil`. A refusal reaches the caller as an ordinary `ApiError` whose body
     * names the word (`step-up-required`, with `verdict: 'wrong'` on a failed proof, at 403 and never 401, so the
     * funnel above raises no login screen over a live session; `step-up-locked`; `passkey-enrolled`; `auth-off`).
     * The passphrase travels in the BODY only, as `login`'s does.
     */
    stepUpStart: (): Promise<StepUpStart> => postJson<StepUpStart>('/api/auth/step-up/start'),
    stepUpFinish: (b: PasskeyAssertFinish): Promise<StepUpAnswer> =>
      postJson<StepUpAnswer>('/api/auth/step-up/finish', b),
    stepUpPassphrase: (passphrase: string): Promise<StepUpAnswer> =>
      postJson<StepUpAnswer>('/api/auth/step-up/passphrase', { passphrase }),

    /**
     * The enrolment screen's two gated calls (Task 8 review, MF-2).
     *
     * `revokePasskey` is the control that was missing entirely: without it a lost
     * authenticator could not be un-enrolled, and the obvious workaround —
     * deleting `~/.ccrc/passkeys.json` — does NOT work on a running server,
     * because the store loads once at boot and the next accepted assertion
     * rewrites the file from memory, resurrecting the row.
     *
     * The id goes in the PATH, so it is `encodeURIComponent`'d: it is base64url,
     * whose alphabet (`A-Za-z0-9-_`) percent-encoding leaves untouched, so this
     * is the identity today — and it is written anyway, because "today's values
     * happen not to need escaping" is how a path-injection ships the day the id
     * format changes.
     */
    passkeys: (opts?: ReadOpts): Promise<PasskeyListResponse> => getJson<PasskeyListResponse>('/api/auth/passkeys', opts),
    revokePasskey: async (credentialIdB64url: string): Promise<void> => {
      await request(`/api/auth/passkey/${encodeURIComponent(credentialIdB64url)}`, { method: 'DELETE' });
    },

    fleet: () => getJson<{ sessions: FleetSession[]; stale?: boolean; downSince?: number | null }>('/api/fleet'),
    fleetHealth: () => getJson<FleetHealth>('/api/fleet/health'),
    /** The first-run steps (effortless install wave 10, spec §2.7), read by the first-run panel alone; `absent` (404) is an older
     *  server, which has no such read, or a current server in remote fleet mode, which registers none. */
    setup: (opts?: ReadOpts) => getJsonOrAbsent<unknown>('/api/setup', { timeoutMs: SETUP_READ_MS, ...opts }),
    /** The Overlord's reads (Overlord W1 home, Task 2), each read only by `stores/overlord.ts`: the designation row, the ladder,
     *  and `GET /health`'s capability words (an older server's body has no `caps`). */
    /** `consent` (auto-start PR 4, D-9424) is additive: an older server sends none, and the store reads that as "not served". */
    overlordDesignation: (opts?: ReadOpts) => getJsonOrAbsent<{ readonly designation: DesignationView | null; readonly consent?: ConsentAnswer }>('/api/overlord/designation', opts),
    overlordLadder: (opts?: ReadOpts) => getJsonOrAbsent<LadderWire>('/api/overlord/ladder', opts),
    serverCaps: (opts?: ReadOpts) => getJson<{ readonly caps?: readonly string[] }>('/health', opts),
    /** The readiness word (Overlord W1 home B, Task 4), read only by `stores/overlord.ts`: `ReadinessWire` as served, `absent` on
     *  an older server's 404; a 503 `unavailable` throws, which the store reads as unmeasured. */
    overlordReadiness: (opts?: ReadOpts) => getJsonOrAbsent<ReadinessWire>('/api/overlord/readiness', opts),
    /** The act journal's signed head (Overlord W2, act journal A), read only by `overlord/useActHead.ts`: the newest head, the key's
     *  public half, and the digest at `at` (the head this device kept); `absent` on an older server's 404. */
    overlordActHead: (at: number | null, opts?: ReadOpts) =>
      getJsonOrAbsent<ActHeadReadWire>(at === null ? '/api/overlord/act-head' : `/api/overlord/act-head?at=${at}`, opts),
    /** The ladder's operator doors (home B, Task 4). A lowering answers `narrowing` (the "taking effect" line keys on it, never on
     *  `changed`); a raise above `chat` refuses `capability-missing`, and the server asks the step-up for every raise. */
    overlordRung: (rung: Rung) => postJson<{ readonly changed: boolean; readonly rung: Rung; readonly narrowing?: NarrowingState | null }>('/api/overlord/rung', { rung }),
    overlordPause: () => postJson<{ readonly changed: boolean; readonly rung: Rung; readonly narrowing?: NarrowingState | null }>('/api/overlord/pause'),
    /** A latch's Clear is a raise: the step-up, and no `narrowing` in its answer. */
    clearLatch: (cause: string) => postJson<{ readonly changed: boolean }>(`/api/overlord/latches/${encodeURIComponent(cause)}/clear`),
    /** Start, Rebind and Restart (home B, Task 5). Designate and Rebind ask the step-up; Restart does not. */
    overlordDesignate: (body: DesignateBody) =>
      postJson<{
        readonly sessionId: string; readonly deadlineAt: number; readonly warnings: readonly { readonly warning: string; readonly pool?: string }[];
        readonly consent?: StartNowConsent;
      }>('/api/overlord/designate', body),
    overlordRebind: (force: boolean, saw?: RebindSaw) => postJson<{ readonly sessionId: string; readonly deadlineAt: number }>('/api/overlord/rebind', { force, ...saw }),
    overlordRestart: () => postJson<{ readonly sessionId: string }>('/api/overlord/restart'),
    /** Settings › Overlord (home C): Retire, the model class and the account set (each door asks its own step-up), the backstop
     *  and the account holds. Each answer is `unknown`: `overlordSettingsWords.ts` is its one reader. */
    overlordRetire: async () => (await request('/api/overlord/designate', { method: 'DELETE' })).json() as Promise<unknown>,
    overlordModel: (model: OverlordModelClass) => postJson<unknown>('/api/overlord/model', { model }),
    overlordAccountSet: (accountPools: PoolSet) => postJson<unknown>('/api/overlord/account-set', { accountPools }),
    /** The start consent's door (auto-start PR 4): `on` with its values (the door asks the step-up), `off`, or Try again (neither
     *  asks one). A refusal rejects with its `ApiError`; the answer is `unknown`, read by `overlord/consentWords.ts`. */
    overlordAutoStart: (body: ConsentDoorBody) => postJson<unknown>('/api/overlord/auto-start', body),
    renewalBackstop: () => getJsonOrAbsent<unknown>('/api/continuity/renewal-backstop'),
    setRenewalBackstop: (body: { readonly hour: number; readonly zone: string }) => postJson<unknown>('/api/continuity/renewal-backstop', body),
    accountHolds: () => getJsonOrAbsent<unknown>('/api/continuity/account-holds'),
    clearAccountHold: (lane: string) => postJson<unknown>(`/api/continuity/account-holds/${encodeURIComponent(lane)}/clear`),
    /** The Overlord chat's three calls (W1 chat), the port `overlord/useOverlordChat.ts` declares: the thread, an earlier
     *  generation's page and a send to the prompt route. Each is read by its L0 reader, none throws on a refusal, and a request
     *  with no answer is `no-answer`, so a send's draft and key are kept. */
    overlordChat: (older: ChatOlder | null = null) => readAnswer<ChatThreadAnswer>(chatThreadPath(older), undefined, readChatThreadAnswer, { kind: 'no-answer' }),
    overlordChatEarlier: (gen: GenerationKey, around: string | null) => readAnswer<ChatEarlierAnswer | 'off-shape' | 'no-answer'>(`/api/overlord/chat/earlier?term=${gen.term}&n=${gen.n}`
      + (around === null ? '' : `&around=${encodeURIComponent(around)}`), undefined, (_status, body) => readChatEarlierAnswer(body), 'no-answer'),
    overlordSend: (id: string, text: string, o: { readonly offRecord: boolean; readonly sendKey: string; readonly overlordTerm: number }) =>
      readAnswer<ChatSendAnswer>(`${sid(id)}/prompt`, jsonInit({ text, offRecord: o.offRecord, sendKey: o.sendKey, overlordTerm: o.overlordTerm }), readChatSendAnswer, { kind: 'no-answer' }),
    /** The portfolio strip and the capacity line (home B, Task 6): `absent` on a server without the read. */
    portfolio: () => getJsonOrAbsent<{ readonly portfolio: PortfolioView }>('/api/portfolio'),
    rankPortfolio: (body: RankWrite) => postJson<{ readonly revision: number; readonly portfolio: PortfolioView }>('/api/portfolio/rank', body),
    poolRunway: () => getJsonOrAbsent<PoolRunwayWire>('/api/pools/runway'),
    /** Settings › Overlord (W2 Settings): the decision model's read and its five writes (each door asks its own step-up), and the
     *  private-name list's status and upload. Each answer is `unknown`, and a 2xx whose body is not JSON is `'unreadable'`, never a
     *  refusal: `decisionModelWords.ts` and `nameListWords.ts` read them. */
    decisionModel: () => getJsonOrAbsent<unknown>('/api/decision-model'),
    armDecisionRow: (id: DecisionRowId, body: { readonly mode: 'shadow' | 'armed'; readonly line?: number; readonly expected: DecisionRowSide }) =>
      postJsonOr<unknown>(`/api/decision-model/rows/${encodeURIComponent(id)}/arm`, 'unreadable', body),
    offDecisionRow: (id: DecisionRowId, body: { readonly expected: DecisionRowSide }) =>
      postJsonOr<unknown>(`/api/decision-model/rows/${encodeURIComponent(id)}/off`, 'unreadable', body),
    setDecisionCeiling: (id: DecisionRowId, body: { readonly ceiling: number; readonly expected: DecisionRowSide }) =>
      postJsonOr<unknown>(`/api/decision-model/rows/${encodeURIComponent(id)}/ceiling`, 'unreadable', body),
    setDecisionKey: async (body: { readonly kind: DecisionHostKind; readonly endpoint: string; readonly modelId: string; readonly key?: string }) =>
      (await request('/api/decision-model/key', { ...jsonInit(body), method: 'PUT' })).json().catch(() => 'unreadable') as Promise<unknown>,
    removeDecisionKey: async () => (await request('/api/decision-model/key', { method: 'DELETE' })).json().catch(() => 'unreadable') as Promise<unknown>,
    /** The Kit place's six doors (Kit W1 B1; `server/src/kit/routes.ts`): three reads, each answering `kit/kitWords.ts`' `KitRead` (the
     *  view, or `absent` on a 404, a `refused` word, `unreadable`, or `no-answer`): none throws on a refusal, so the screen can say
     *  which part failed and why. Three writes, each behind the account gate (sign-in dark, and the step-up a widening asks), answer
     *  `unknown`, a 2xx whose body is not JSON is `'unreadable'`, and a refusal rejects with its `ApiError`, which `kitRefusalText`
     *  reads. A drift or preview read runs a census on the fleet box, so the screen asks for each once. */
    kitStore: () => readAnswer('/api/kit', undefined, readKitStore, KIT_NO_ANSWER),
    kitDrift: () => readAnswer('/api/kit/drift', undefined, readKitDrift, KIT_NO_ANSWER),
    kitSeedPreview: () => readAnswer('/api/kit/seed', undefined, readKitSeed, KIT_NO_ANSWER),
    applyKitSeed: (expect: SeedExpectation) => postJsonOr<unknown>('/api/kit/seed', 'unreadable', { expect }),
    setKitLayer: async (scope: KitLayerScope, key: string, packages: readonly string[]) =>
      (await request(`/api/kit/layers/${encodeURIComponent(scope)}/${encodeURIComponent(key)}`, { ...jsonInit({ packages }), method: 'PUT' })).json().catch(() => 'unreadable') as Promise<unknown>,
    setKitSourceTrust: async (name: string, trusted: boolean) =>
      (await request(`/api/kit/sources/${encodeURIComponent(name)}`, { ...jsonInit({ trusted }), method: 'PUT' })).json().catch(() => 'unreadable') as Promise<unknown>,
    /** The Kit place's services doors (Kit W5; `server/src/kit/oauthRoutes.ts`): one read, answered as the other kit reads (a refusal
     *  is an answer, read by word, so a network failure, a refusal and a view stay three cases); four writes, each answering
     *  `unknown` (a 2xx whose body is not JSON is `'unreadable'`) and rejecting with its `ApiError` on a refusal, which
     *  `kit/kitWords.ts`' `signInRefusalOf` reads. Only the sign-in takes the step-up. The paste door's body is the pasted address,
     *  which carries the code: it is sent once, and nothing here keeps, logs or echoes it. */
    kitServices: () => readAnswer('/api/kit/services', undefined, readKitServices, KIT_NO_ANSWER),
    kitSignIn: (service: string, mode: 'callback' | 'paste') =>
      postJsonOr<unknown>(`/api/kit/services/${encodeURIComponent(service)}/sign-in`, 'unreadable', { mode }),
    kitSignInCode: (service: string, url: string) =>
      postJsonOr<unknown>(`/api/kit/services/${encodeURIComponent(service)}/sign-in/code`, 'unreadable', { url }),
    kitServiceCheck: (service: string) => postJsonOr<unknown>(`/api/kit/services/${encodeURIComponent(service)}/check`, 'unreadable'),
    kitServiceSignOut: (service: string) => postJsonOr<unknown>(`/api/kit/services/${encodeURIComponent(service)}/sign-out`, 'unreadable'),
    privateNameList: () => getJsonOrAbsent<unknown>('/api/overlord/private-names'),
    uploadPrivateNames: async (body: NameListUpload) =>
      (await request('/api/overlord/private-names', { ...jsonInit(body), method: 'PUT' })).json().catch(() => 'unreadable') as Promise<unknown>,
    /** The label cards' two doors (Overlord W2, the label queue): every answer, a refusal and a 404 included, read by
     *  `labels/labelWords.ts`; only a request with no answer is `no-answer`. */
    fetchLabelCards: () => readAnswer<LabelRead>('/api/labels', undefined, readLabelRead, { kind: 'no-answer' }),
    sendLabelAnswer: (id: number, answer: LabelAnswer) =>
      readAnswer<LabelSend>(`/api/labels/${id}`, jsonInit({ answer }), readLabelSend, { kind: 'no-answer' }),
    /** The section comments' four doors (spec 2026-11-30): every answer read by `docs/comments/commentWire.ts`; only no answer is `UNREACHABLE`. */
    docCommentDestination: (project: string, pin: DocPin) =>
      readAnswer(`/api/doc-comments/destination?${destinationQuery(project, pin)}`, undefined, readDestination, UNREACHABLE),
    sendDocComment: (ask: DocCommentSendAsk) => readAnswer('/api/doc-comments', jsonInit(ask), readReceipt, UNREACHABLE),
    docComments: (project: string, section: string, path: string) =>
      readAnswer(`/api/doc-comments?${listQuery(project, section, path)}`, undefined, readList, UNREACHABLE),
    renotifyDocComment: (id: number) => readAnswer(`/api/doc-comments/${id}/renotify`, jsonInit(), readNotify, UNREACHABLE),
    rebootFleet: () => post('/api/fleet/reboot'),

    /** `GET /api/updates` — the control plane read (W2 Task 13): catalogue line,
     *  releases, live nodes, intent rows. `501 not-configured` on a box with no
     *  coordination database. Read through `useUpdatesView`, whose
     *  `asUpdatesView` treats a malformed answer as a failure — the generic
     *  here is the contract, not a proof. */
    updates: (opts?: ReadOpts) => getJson<UpdatesView>('/api/updates', { timeoutMs: LONG_READ_MS.updates, ...opts }),
    /** `POST /api/updates/intent` — a PARTIAL over one scope (`UpdateIntentRequest`).
     *
     *  `postJsonOr`, not `postJson` (D-1150), for `setCoordCaps`'s reason: after
     *  an intent WRITE, "the answer could not be read" and "the request never
     *  happened" are different states — the first may well have stored the
     *  channel — so the screen says "unconfirmed" and re-polls rather than
     *  reporting a failure that may not have happened. A refusal still rejects
     *  with its `ApiError`, whose body (`nodes`, `field`, `detail`) the screen
     *  reads. */
    setUpdateIntent: (body: UpdateIntentRequest) =>
      postJsonOr<IntentWriteAnswer | 'unreadable'>('/api/updates/intent', 'unreadable', body),
    /** `POST /api/updates/refresh` — *Check now*. `postJson`: it stores no
     *  operator choice to be unconfirmed about — the answer IS the catalogue
     *  line the screen shows, and an unreadable one is a failed check, which
     *  the next 60 s poll heals. `429 rate-limited {retryAfterS}` inside the
     *  route's derived `REFRESH_MIN_INTERVAL_MS` of the last catalogue request
     *  (scheduled or tapped). */
    refreshUpdates: () => postJson<CatalogueState>('/api/updates/refresh'),
    /** `POST /api/updates/ack` — clears a node's failed/reverted state or an
     *  outstanding request. `postJsonOr`, the `setUpdateIntent` argument: an
     *  ack that answered unreadably may already have cleared the row. */
    ackUpdateNode: (nodeId: string) =>
      postJsonOr<AckAnswer | 'unreadable'>('/api/updates/ack', 'unreadable', { nodeId }),
    /** `POST /api/updates/apply` (programme wave 5) — move one node (`{nodeId}`) or
     *  every node the tag takes forward (`{all: true}`), to `tag` or, without one,
     *  to each node's resolved desired tag. The answer is a REQUEST written, never
     *  a move made: `202 {requested, skipped}`; the dispatcher moves the nodes one
     *  at a time and the inventory is where the result is read.
     *
     *  `postJsonOr`, the `setUpdateIntent` argument (D-1150): a 2xx whose body
     *  would not parse may still have written the request, so the move sheet
     *  says "requested, unconfirmed" and re-polls rather than reporting a refusal
     *  that did not happen. A refusal — `400`, `404`, a single node's `409`
     *  (the dispatcher's own predicate), `501` — still rejects with its
     *  `ApiError`, which `updateErrorText` reads code-first. */
    applyUpdate: (body: ApplyUpdateBody) =>
      postJsonOr<MoveRequestAnswer | 'unreadable'>('/api/updates/apply', 'unreadable', body),
    /** `POST /api/updates/rollback` (programme wave 5) — one node back to `to`, or
     *  without one to its `previousVersion`. Single-node by route: a fleet-wide
     *  rollback is one of these per node, in dispatch order (the move sheet's
     *  `sendMove`). `postJsonOr` for `applyUpdate`'s reason. */
    rollbackUpdate: (body: RollbackUpdateBody) =>
      postJsonOr<MoveRequestAnswer | 'unreadable'>('/api/updates/rollback', 'unreadable', body),

    /** `POST /api/token/rotate` — the card's "Rotate now" (box-token lifecycle wave 1, Task B6). Session-only
     *  route, no body. Its three refusals (409 `held`, 429 `rate-limited`, 501 `not-configured`) are ANSWERS the
     *  card renders in place, so they resolve as the `RotateAnswer` they carry; any other failure (a 401 included,
     *  which still raises the one login screen through `request`) rejects with its `ApiError`. `postJsonOr` for
     *  `setUpdateIntent`'s reason (D-1150): a 2xx that cannot be read may still have started a rotation. */
    rotateBoxToken: async (): Promise<RotateAnswer | 'unreadable'> => {
      let answer: unknown;
      try {
        answer = await postJsonOr<unknown>(TOKEN_ROTATE_PATH, 'unreadable');
      } catch (err) {
        const refusal = rotateRefusalOf(err);
        if (refusal !== null) return refusal;
        throw err;
      }
      return readRotateStarted(answer);
    },

    /** The Linear section's four calls (named workspaces S4b, design §5.1). Each answers the connection's state, or
     *  `'unreadable'` for a 2xx whose body is not one (the exchange completed, so a write may have landed: the
     *  section re-reads). A refusal rejects with its `ApiError`, whose body names the word (`bad-key`,
     *  `key-rejected`, `unreachable`, `step-up-required`…); `checkLinear` is the one exception, resolving the state
     *  a 409 `not-connected` carries, because that state IS its answer. The key is only ever in the PUT's body. */
    linearConnection: async (): Promise<LinearConnectionView | 'unreadable'> =>
      linearViewOf(await (await request('/api/linear/connection', { headers: { accept: 'application/json' } })).json().catch(() => null)),
    connectLinear: async (key: string): Promise<LinearConnectionView | 'unreadable'> =>
      linearViewOf(await (await request('/api/linear/connection', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ key }),
      })).json().catch(() => null)),
    checkLinear: async (): Promise<LinearConnectionView | 'unreadable'> => {
      try {
        return linearViewOf(await (await request('/api/linear/connection/check', jsonInit())).json().catch(() => null));
      } catch (err) {
        const state = linearNotConnectedOf(err);
        if (state !== null) return state;
        throw err;
      }
    },
    disconnectLinear: async (): Promise<LinearConnectionView | 'unreadable'> =>
      linearViewOf(await (await request('/api/linear/connection', { method: 'DELETE', headers: { accept: 'application/json' } })).json().catch(() => null)),
    /** The Settings card's four calls for workspace keys (#1444, spec §10.1, §10.2), beside the legacy row's four
     *  above. Each answers the list, or `'unreadable'` for a 2xx whose body is not one (a write may have landed: the
     *  card re-reads). A refusal rejects with its `ApiError` (`workspace-exists` names the workspace, `step-up-required`
     *  …), except a check's 409 `not-connected`, whose list IS its answer. The key is only ever in the add's body. */
    linearWorkspaces: async (opts?: ReadOpts): Promise<LinearWorkspacesRead | 'unreadable'> =>
      linearWorkspacesOf(await (await request('/api/linear/workspaces', { headers: { accept: 'application/json' } }, opts)).json().catch(() => null)),
    addLinearWorkspace: async (key: string, replace: boolean): Promise<LinearWorkspacesRead | 'unreadable'> =>
      linearWorkspacesOf(await (await request('/api/linear/workspaces', jsonInit(replace ? { key, replace } : { key }))).json().catch(() => null)),
    checkLinearWorkspace: async (id: string): Promise<LinearWorkspacesRead | 'unreadable'> => {
      try {
        return linearWorkspacesOf(await (await request(`/api/linear/workspaces/${encodeURIComponent(id)}/check`, jsonInit())).json().catch(() => null));
      } catch (err) {
        const list = linearWorkspacesNotConnectedOf(err);
        if (list !== null) return list;
        throw err;
      }
    },
    removeLinearWorkspace: async (id: string): Promise<LinearWorkspacesRead | 'unreadable'> =>
      linearWorkspacesOf(await (await request(`/api/linear/workspaces/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { accept: 'application/json' } })).json().catch(() => null)),

    // `AccountsResponse`, not a restatement of it: this shape used to be
    // hand-written here, in the handler and in the route test, and the roster
    // field added in Stage 2a is exactly the kind of addition that lands in two
    // of three copies. The generic is the contract now.
    accounts: () => getJson<AccountsResponse>('/api/accounts'),
    /** The lane routes (accounts plan Task A14, D-7732; spec §10, §13.1): Check, and the kill switch. `postJson`: a
     *  refusal rejects with its `ApiError`, whose body's `error` word (and `reason`, `verbCode`) the screen words
     *  (`laneActRefusal`), never its text. Check spends one test reply; neither switch probes. */
    accountCheck: (id: string) => postJson<AccountCheckAnswer>(`/api/accounts/${encodeURIComponent(id)}/check`),
    accountEnable: (id: string) => postJson<AccountSwitchAnswer>(`/api/accounts/${encodeURIComponent(id)}/enable`),
    accountDisable: (id: string) => postJson<AccountSwitchAnswer>(`/api/accounts/${encodeURIComponent(id)}/disable`),
    /** `POST /api/accounts` (accounts plan Task A18, D-7740; spec §6.3, §13.1): add a lane, with a pasted token in
     *  `credential` for the paste method. The body is sent once and kept nowhere: no retry, no queue. A refusal rejects
     *  with its `ApiError`, whose `error` word the connect sheet words (`addRefusal`), never its text. */
    accountAdd: (body: AccountAddBody) => postJson<AccountAddAnswer>('/api/accounts', body),
    /** Remove, Discard and Replace token (accounts plan Task A19, D-7742; spec §9, §11, §13.1). `accountRemoveCheck` is
     *  remove's pre-check (`{mode:'check'}`, which changes nothing); `accountRemove` sends `{mode:'remove', confirmId}`
     *  or `{mode:'discard'}`; `accountCredential` a replacement token by paste, sent once and kept nowhere;
     *  `accountRevokeAck` the operator's tick, which carries the lane and the credential kind and no value (N6). A
     *  refusal rejects with its `ApiError`, whose `error` word the sheet words, never its text. */
    accountRemoveCheck: (id: string) =>
      postJson<AccountRemoveCheckAnswer>(`/api/accounts/${encodeURIComponent(id)}/remove`, { mode: 'check' } satisfies AccountRemoveBody),
    accountRemove: (id: string, body: Exclude<AccountRemoveBody, { mode: 'check' }>) =>
      postJson<AccountRemoveAnswer>(`/api/accounts/${encodeURIComponent(id)}/remove`, body),
    accountCredential: (id: string, body: AccountCredentialBody) =>
      postJson<AccountCredentialAnswer>(`/api/accounts/${encodeURIComponent(id)}/credential`, body),
    accountRevokeAck: (body: AccountRevokeAckBody) => postJson<{ ok: true }>('/api/accounts/revoke-ack', body),
    /** Mint and Sign in (accounts plan Task A22, D-7849; spec §3.7, §3.8, §6.2, §6.3, §13.1): start an attempt (step-up),
     *  read its status (polled by an open sheet only, never otherwise), send its one code (held for the request, kept
     *  nowhere: no retry, no queue), cancel it; `set {stated}` for a minted lane's stated account; and N5's sign-out.
     *  A refusal rejects with its `ApiError`, whose `error` word the sheet words, never its text. */
    accountAuthStart: (id: string, body: AccountAuthStartBody) =>
      postJson<AccountAuthStartAnswer>(`/api/accounts/${encodeURIComponent(id)}/auth/start`, body),
    accountAuthStatus: (id: string) => getJson<AccountAuthStatusAnswer>(`/api/accounts/${encodeURIComponent(id)}/auth`),
    accountAuthCode: (id: string, body: AccountAuthCodeBody) =>
      postJson<{ ok: true }>(`/api/accounts/${encodeURIComponent(id)}/auth/code`, body),
    accountAuthCancel: (id: string, body: AccountAuthCancelBody) =>
      postJson<{ ok: true }>(`/api/accounts/${encodeURIComponent(id)}/auth/cancel`, body),
    /** `org` is the organization label, or `none` to clear it (account organization B1); `fableBilling` and `continuity` are the
     *  account facts (Overlord W1 home C). All three are the facts door's own fields. */
    accountSet: (id: string, body: AccountSetBody & RosterFactsChange) =>
      postJson<AccountSwitchAnswer>(`/api/accounts/${encodeURIComponent(id)}/set`, body),
    accountSignOut: (id: string) =>
      postJson<AccountSignOutAnswer>(`/api/accounts/${encodeURIComponent(id)}/credential`, { signOut: true }),
    // `ProjectRow`, not a hand-written twin — the comment two lines up names
    // this exact failure mode, and F3's `readiness` is the field it predicted:
    // spelled inline here, this generic would have gone on declaring a shape
    // the server had already stopped sending (D-1028).
    /** `cls` appends `?class=` only when given (routing spec, slice 4, Task 6)
     *  — an ordinary fetch (the fleet screen, this sheet's own project list)
     *  asks nothing and gets the byte-identical class-blind answer; only a
     *  caller that means to forecast one class's placement sends it. */
    projects: async (cls?: string) => {
      const read = await getJson<{ roots: string[]; projects: ProjectRow[] }>(
        cls === undefined ? '/api/projects' : `/api/projects?class=${encodeURIComponent(cls)}`,
      );
      if (!Array.isArray(read?.projects)) throw new Error("The server's project list could not be read.");
      return read;
    },
    /** `crossPool` is STRIPPED unless it is literally `true`, so an ordinary
     *  start keeps the parsed request shape it sent before pools existed —
     *  no key an older server does not know, and a flag that only ever means
     *  "yes" never needs to travel saying "no". `route` rides the same rule:
     *  present only when the sheet's routing row set at least one field, so
     *  an ordinary start's body is unchanged from before that row existed. */
    createSession: ({ crossPool, route, ...rest }: {
      wrapper: string; project: string; workdir?: string; crossPool?: boolean;
      route?: Partial<Record<Extract<RouteField, 'class' | 'effort' | 'workflow' | 'browser'>, string>>;
    }) => post('/api/sessions', {
      ...rest,
      ...(crossPool === true ? { crossPool: true } : {}),
      ...(route !== undefined && Object.keys(route).length > 0 ? { route } : {}),
    }),
    ensure: (id: string) => post(`${sid(id)}/ensure`),
    /** `route` rides the body ONLY when given — the fleet screen's class
     *  chooser (routing spec, slice 5, Task 6) seeds it from whichever class
     *  is selected there, and an ordinary `+` (the chooser left on
     *  "Coordinator row") calls this with one argument, so its request body
     *  is byte-identical to every caller that predates this parameter.
     *
     *  `name` (named workspaces S7) rides only when it is non-blank after a trim, and `wrapper` only beside a name:
     *  the server ignores a wrapper without one, so sending it would be a field with no meaning. The 2xx is READ:
     *  a named create answers `{ok, id, slug, title}`. */
    workspaceAdd: async (project: string, opts: WorkspaceAddOptions = {}): Promise<WorkspaceAddAnswer> => {
      return readWorkspaceAdd(await postRead<unknown>(`/api/projects/${encodeURIComponent(project)}/workspaces`, null,
        workspaceAddBody(opts)));
    },
    /** `POST /api/projects` — clone a GitHub repository, or init an empty one, under the projects root (add-project
     *  spec 2026-11-04). The body rides as given; a refusal rejects with its `ApiError` (`projectAddWords.ts`). */
    projectAdd: async (body: ProjectAddBody): Promise<ProjectAddAnswer | 'unreadable'> =>
      readProjectAdd(await postRead<unknown>('/api/projects', null, body)),
    /** `POST /api/sessions/:id/title` — rename an EXISTING workspace: the title only, the slug and branch never change
     *  (named workspaces S9). A title is sent trimmed; `{clear: true}` removes it. A refusal rejects with its `ApiError`
     *  (`workspaceRenameWords.ts` reads the word); a 2xx is READ, `'unreadable'` when this build cannot. */
    workspaceTitle: async (id: string, change: WorkspaceTitleChange): Promise<WorkspaceTitleAnswer> =>
      readWorkspaceTitle(await postRead<unknown>(`${sid(id)}/title`, null,
        'clear' in change ? { clear: true } : { title: change.title.trim() })),
    /** `GET /api/linear/resolve?ref=` — what a typed or pasted name would become, with Linear's real title when it
     *  can be asked (named workspaces S4/S7). Session-gated like every PWA read. A refusal (`bad-ref`,
     *  `ref-too-long`, a signed-out 401) rejects with its `ApiError`; a 2xx this build cannot read is `'unreadable'`,
     *  never a guess at a title. */
    linearResolve: async (ref: string): Promise<ResolveRead | 'unreadable'> =>
      readResolve(await (await request(`/api/linear/resolve?ref=${encodeURIComponent(ref)}`,
        { headers: { accept: 'application/json' } })).json().catch(() => null)) ?? 'unreadable',
    /** `POST /api/projects/:project/pool` — tag the project into an account
     *  pool, or clear it with an explicit `null`.
     *
     *  `postJson`, not `post`: the route answers the pool it RE-READ off the
     *  fleet box after the write, not the value that was requested, and that
     *  measured state is the only thing `PoolSheet` may render before the next
     *  `pools` frame settles it. The shape is spelled inline over the shared
     *  `ProjectPoolWire`, the same way `projects` above composes `ProjectRow`.
     *
     *  `warning: 'unknown-pool'` is a WARNING and not a refusal (ruling O4):
     *  this server's roster copy can lag the fleet's, so a pool no account
     *  here carries may still be about to gain one. */
    setProjectPool: (project: string, pool: string | null) =>
      postJson<{ ok: true; pool: ProjectPoolWire; warning?: 'unknown-pool' }>(
        `/api/projects/${encodeURIComponent(project)}/pool`, { pool }),
    /** `POST /api/projects/:project/linking` (D-8147): set a project's Linear team key and visibility override (`null`
     *  clears each). The answer is the stored row, read back after the write, and is what the card shows. */
    saveLinking: (project: string, body: LinkingWriteBody) =>
      postJson<{ ok: true; linking: ProjectLinkingWire }>(`/api/projects/${encodeURIComponent(project)}/linking`, body),
    /** The hierarchy settings (D-8184): `GET /api/hierarchy`, `POST /api/projects/:project/hierarchy` (the stored settings), and
     *  `POST /api/hierarchy/owner` (one coordinator for every project). */
    hierarchy: () => getJson<HierarchyAnswer>('/api/hierarchy'),
    saveHierarchy: (project: string, body: Pick<HierarchyProjectRow, 'initiatives' | 'linearOwner' | 'ownsTeam'> & { autoTickets?: AutoTicketOverride; ticketDone?: TicketDoneMode }) =>
      postJson<{ ok: true; settings: typeof body }>(`/api/projects/${encodeURIComponent(project)}/hierarchy`, body),
    /** `POST /api/hierarchy/auto-tickets` (D-9205): the one automatic-ticket setting. */
    saveAutoTickets: (value: AutoTicketChoice) =>
      postJson<{ ok: true; autoTickets: { value: AutoTicketChoice; updatedAt: number | null } }>('/api/hierarchy/auto-tickets', { value }),
    /** `POST /api/hierarchy/rollout` (D-9223): the one "migrate the other teams automatically" switch. */
    saveRollout: (value: RolloutChoice) =>
      postJson<{ ok: true; rollout: { value: RolloutChoice; updatedAt: number | null } }>('/api/hierarchy/rollout', { value }),
    /** `GET /api/programmes/:slug/plan` and `GET /api/projects/:project/upkeep` (D-8184): the plan, and a project's Upkeep epic (null before first use) with the closes Linear refused.
     *  `work` is the work map beside the plan (WM2, D-8823): absent from an older server, which draws no Work card. */
    plan: (slug: string) => getJson<{ ok: true; plan: PlanView; work?: WorkAnswer }>(`/api/programmes/${encodeURIComponent(slug)}/plan`),
    upkeep: (project: string) => getJson<UpkeepAnswer>(`/api/projects/${encodeURIComponent(project)}/upkeep`),
    /** `POST /api/items/:id/linear` (D-8184): one act on a hierarchy item (map, report, drift, initiatives, owner). */
    linearItemAct: (id: number, body: { act: LinearItemAct; note?: string; owner?: string }) =>
      postJson<{ ok: true; queued?: boolean }>(`/api/items/${id}/linear`, body),
    ownerForAll: (linearOwner: string) => postJson<{ ok: true; projects: number }>('/api/hierarchy/owner', { linearOwner }),
    /** The migration (D-8186): `POST /api/projects/:project/hierarchy/migrate` (no body; asks the team's Linear owner for the map) and
     *  `GET /api/migrations/:id` (a map's or report's body). */
    migrate: (project: string) =>
      postJson<{ ok: true; migrationId: number }>(`/api/projects/${encodeURIComponent(project)}/hierarchy/migrate`),
    migration: (id: number) => getJson<MigrationView>(`/api/migrations/${id}`),
    /** `POST /api/projects/:project/pr-template` (D-8147): the operator's tap that opens a pull request adding the pull
     *  request template to a private project. No body; a refusal rejects with its `ApiError`. */
    openTemplatePr: (project: string) =>
      postJson<{ ok: true; url: string }>(`/api/projects/${encodeURIComponent(project)}/pr-template`),
    /** `POST /api/pools/accounts/:id` (Task 7) — tag an account into a pool,
     *  or clear it with `pools: []`. Wave 1 is one pool per account, but the
     *  wire already carries an array (the server's own `one-pool-per-account`
     *  400 is the length gate, not this client).
     *
     *  Unlike `setProjectPool`, the reply does NOT echo the account's
     *  resulting tag — only the MEASURED epoch this write produced
     *  (`{ ok, epoch, raced?, warning? }`) — because the authority for an
     *  account's pool is `~/.ccrc/coord.db`'s `pool_edges`, re-read by
     *  `GET /api/pools/epoch`, not this route's own body. A caller that wants
     *  the resulting tag re-polls `GET /api/accounts`, the route the fleet
     *  store already polls every 20s (C8, D-6440).
     *
     *  `warning: 'unknown-account'` is a WARNING and not a refusal, on
     *  `setProjectPool`'s exact terms: this box's roster copy can lag the
     *  fleet's, so an id no account here carries may still be about to gain
     *  one. */
    setAccountPools: (accountId: string, pools: string[]) =>
      postJson<{ ok: true; epoch: number; raced?: true; warning?: 'unknown-account' }>(
        `/api/pools/accounts/${encodeURIComponent(accountId)}`, { pools }),
    /** `POST /stop`. A plain stop sends no body, byte-identical to before; `body` carries D-8199's claims choice (the
     *  answer to `coordinator-has-open-runs`) or `restart: true` (the stop half of a restart: the id is kept, nothing asked).
     *  The 2xx answer is READ (`StopAnswer`: the claims moved, or that they could not be read); unreadable → `null`. */
    stop: (id: string, body?: StopBody) => postRead<StopAnswer | null>(`${sid(id)}/stop`, null, body),
    /** `{crossPool:true}` ONLY when it is true — `opts?.crossPool === false`
     *  and an absent `opts` both keep the ordinary `{wrapper}` request shape.
     *  Not a checkbox anywhere in the UI: it is what a
     *  pick made under `SwapSheet`'s "show other pools" disclosure sends, after
     *  a confirm sentence that names the crossing, or by the Move sessions sheet for a target picked there (D-7736).
     *  `{interrupt:true}` the same way (D-5240): ONLY when it is true, sent only after the route answered
     *  `409 session-busy` — `SwapSheet`'s "swap anyway", the second tap, and the Move sessions sheet's "Also interrupt
     *  busy ones" (D-7736), the second request for that session. */
    swap: (id: string, wrapper: string, opts?: { crossPool?: boolean; interrupt?: boolean }) =>
      post(`${sid(id)}/swap`, {
        wrapper,
        ...(opts?.crossPool === true ? { crossPool: true } : {}),
        ...(opts?.interrupt === true ? { interrupt: true } : {}),
      }),
    /** D-8123: the operator's "Wait until reset" choice on a session the limit watchdog found no account for
     *  (`FleetSession.limitWait`). `POST /api/sessions/:id/limit-wait`, no body; `409 not-waiting` when the record closed
     *  before the tap (the session moved on its own, or its limit cleared). The row's own door: it moves nothing. */
    limitWait: (id: string) => post(`${sid(id)}/limit-wait`),
    /** Overlord W1a hand-offs: the operator's "Renew now" for a long-lived session. `POST /api/sessions/:id/renew`, body
     *  `{}`; `409 renew-not-long-lived` / `409 renew-pending` raise `ApiError` with the word. Session-gated. Its answer says
     *  whether the press was made while continuity was shadow (`shadow`, review 2312 F1); an unreadable answer is `unreadable`. */
    renewNow: (id: string) => postRead<{ readonly ok: true; readonly id: number; readonly shadow?: boolean } | 'unreadable'>(
      `${sid(id)}/renew`, 'unreadable', {}),
    /** The terminal drawer's scrollback — the pane's own history, read with
     *  `capture-pane`. `lines` is the server's number, echoed back: this side
     *  never names one, so there is nothing for the two to disagree about.
     *
     *  `scrollback`/`alternate`/`width` are ABSENT from an older server and
     *  from a pane that could not be measured, and absence is not zero: the
     *  drawer opens the history exactly as it always did when it cannot be
     *  told how much sits above the screen. A non-2xx rejects with `ApiError`,
     *  whose `.body` carries the route's own `{error, detail?}`. */
    paneHistory: (id: string) =>
      getJson<Extract<PaneHistoryReply, { ok: true }>>(`${sid(id)}/pane/history`, { timeoutMs: LONG_READ_MS.paneHistory }),
    pr: (id: string) => getJson<PrView>(`${sid(id)}/pr`, { timeoutMs: LONG_READ_MS.pr }),
    prOpen: (id: string, b: { title: string; body: string; draft: boolean }) => post(`${sid(id)}/pr`, b),
    /** `{force:true}` ONLY when it is true — `opts?.force === false` and an
     *  absent `opts` both send the byte-identical unforced request the route
     *  has always taken (no `content-type`, no body). The force flag is not a
     *  checkbox anywhere in the UI: it is a SECOND tap, made after the
     *  operator has read the `409 run-open` refusal, because the refusal is
     *  the whole information. See `ArchiveConflictSheet`.
     *
     *  Workspace lifecycle §5.2 adds the two other consents on the same rule — each a second tap after the refusal it
     *  answers, each sent only when it is given: `interrupt` (after `session-busy`) and `programme: 'end'` (after
     *  `coordinator-has-open-runs`). Resolves to the door's answer (`archivePartial` reads it), or `null` when a 2xx
     *  carried nothing readable — an older server's `{ok:true}` with no `archived` reads as archived. */
    archive: (id: string, opts?: ArchiveOptions) =>
      postRead<ArchiveAnswer | null>(`${sid(id)}/archive`, null, archiveBody(opts)),
    restore: (id: string) => post(`${sid(id)}/restore`),
    /** `POST /forget` — registry-only removal of a dead non-workspace session.
     *  Every gate (not a workspace, not held, not alive) is ccd's, re-proven
     *  on the box; a refusal comes back as 502 stderr for the toast. */
    forget: (id: string) => post(`${sid(id)}/forget`),
    /** `POST /hold` — the server's own client-side mirror of ccd's refusal
     *  lives in `SessionActionsSheet` (`HOLD_EMPTY_REASON_TEXT`), so an empty
     *  reason never reaches this call; the server re-checks anyway (400
     *  `bad-request`) because a client is not a security boundary. */
    hold: (id: string, reason: string) => post(`${sid(id)}/hold`, { reason }),
    release: (id: string) => post(`${sid(id)}/release`),
    workspaceAudit: (id: string) => getJson<WsAudit>(`${sid(id)}/workspace/audit`, { timeoutMs: LONG_READ_MS.workspaceAudit }),
    workspaceReap: async (id: string, expect: string): Promise<ReapResult> =>
      (await (await request(`${sid(id)}/workspace/reap`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expect }),
      })).json()) as ReapResult,
    prompt: (id: string, text: string, opts: { replaceDraft?: boolean; attachments?: string[]; resume?: boolean } = {}) =>
      post(`${sid(id)}/prompt`, {
        text,
        ...(opts.resume === true ? { resume: true } : {}),
        ...(opts.replaceDraft === undefined ? {} : { replaceDraft: opts.replaceDraft }),
        ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
      }),
    /** `POST /api/sessions/:id/route` — the model/effort pickers' write
     *  (routing spec 2026-09-14 §5.3, slice 4, Task 5). ONE field, ONE value:
     *  the picker taps a single control, and the record is the arbiter, never
     *  a slash command typed straight into the pane — see `prompt` above,
     *  which stays exactly that for the operator's own composer text. */
    route: (id: string, field: RouteField, value: string) => post(`${sid(id)}/route`, { field, value }),
    /** `POST /api/sessions/:id/kickoff` — queues the coordinator kickoff as
     *  DURABLE system mail instead of typing it into the pane (program-leverage
     *  wave 4). Deliberately adjacent to `prompt`, because the pair is the
     *  point: `prompt` is the operator's own keystrokes and stays exactly as it
     *  is; this is the machine's, and machines go through the idle-gated
     *  delivery lane like every wave brief since Build 4.
     *
     *  `{slug, title}`, never prose. The server composes the sentence from an
     *  L0 constant, which makes this route strictly NARROWER than `prompt` — it
     *  can queue a program kickoff and nothing else. `{runId, wave}` chooses
     *  WHICH sentence: absent is a program being STARTED, present is a wave-N
     *  revive of a run that is already open, and the two say opposite things
     *  about re-opening it. Absence-permits, so every wave-4 call site sends a
     *  byte-identical request; the server refuses a HALF pair with 400
     *  `bad-request`, a pairing this signature does not model.
     *
     *  IT READS THE ANSWER NOW (D-1133), and the paragraph this replaces argued
     *  it never should: "reading one here would ship a distinction nothing
     *  consumes." Wave 5 is the consumer that sentence said did not exist. On
     *  the START path both answers still mean "a kickoff is on its way"; on the
     *  REVIVE path "one was already waiting, unread" is the likelier answer and
     *  a different thing to tell the operator, so `ResumeSheet` renders them
     *  apart. Hence the `postJson` family (:301-303), whose own docstring names
     *  exactly what `post` was doing to this value — this method takes the
     *  degrading member of it, for the reason the next paragraph gives.
     *
     *  An absent `queued` reads TRUE — `abandonRun`'s degrade direction, for
     *  its reason. No deployed server can produce it; it covers a truncated or
     *  proxy-rewritten body, where claiming a kickoff was already waiting that
     *  never was is the unsafe half.
     *
     *  AND SO DOES AN UNREADABLE ONE (wave-5 review, MINOR 7, D-1150). The
     *  paragraph above shipped one edit ahead of the code that honours it:
     *  through plain `postJson` — `(await request(…)).json()`, no `.catch` — the
     *  parse THREW, so the sentence describing the degrade named the exact input
     *  that could not reach it. And it was a REGRESSION, not merely an
     *  unimplemented nicety: on `main` this method read no answer at all, so
     *  wave 5 turned a 200 that really did queue the kickoff into "nothing was
     *  sent, and it has no brief yet" on the sheet, above a retry that would
     *  queue a second one. `postJsonOr` above is the shape that makes the
     *  promise true; its docstring carries why the Response has to be in hand
     *  first — a failure to READ an answer is degradable, a request that never
     *  completed is not, and only that ordering can tell them apart. */
    kickoff: async (
      id: string, b: { slug: string; title: string; runId?: number; wave?: number },
    ): Promise<{ queued: boolean }> => {
      const answer = await postJsonOr<{ queued?: unknown }>(`${sid(id)}/kickoff`, {}, b);
      // The local is `answer` on purpose. This method's structural pin proves it
      // sends no prose key by scanning the whole method for the two words such a
      // payload would use, and a local named after either of them would blind it.
      // The pin is worth more than naming symmetry with `abandonRun` three doors
      // down — and it is also why the degrade is reached through a named helper
      // rather than spelled inline the way that door spells it (D-1150).
      return { queued: answer.queued !== false };
    },
    /** Move an AskUserQuestion's PANE to another tab (decision `ask-dialog-tab-route`): `prev`/`next` (the arrow keys),
     *  `submit` (the review), or question tab k with the tab the sheet believes is up as `from`. Arrows only, each step
     *  proved by the server. The 200 carries the screen the pane landed on as `next`, read like an answer's. */
    answerDialogTab: async (id: string, req: DialogTabRequest): Promise<DialogAnswered> =>
      answered(await postRead<unknown>(`${sid(id)}/dialog/tab`, ANSWERED, req)),
    /** Answer session `id`'s question (W7 C7g, D-7185, D-7485): an option row, the own words, a multiSelect set or a
     *  hooked ask by option index, as `body` (`shared/api.ts#QuestionAnswerBody`), to W3 Q3f's
     *  `POST /api/questions/session-<id>/answer` (`answerLifecycle.ts#questionAnswerRequest`), the only door since C7p
     *  (D-7194, D-7540), which retired the old ones and the `GET /health` read that chose between them. Its refusals
     *  come by code (`DialogRefuseCode` and the rest, plus the family's `kind-mismatch`), and a 200's `next` is read as
     *  a tapped row's is.
     *
     *  What each answer carries, as the four writers it replaced said (they went in C7g): an option row is answered by
     *  INDEX, with the dialog it was shown. The own words (D-5047) are typed only once a capture proves the cursor on
     *  the empty free-text row, and Enter is pressed only once a capture proves the row holds exactly `text`; a text the
     *  server will not type is 400 `bad-text` (`isDialogText`), and typing changes the dialog's id. A multiSelect set
     *  (D-5048) is the WHOLE set to leave ticked, never a toggle; a set it will not send is 400 `bad-indexes`
     *  (`isDialogMultiIndexes`: empty, repeated, or outside 1..9). An ask's `askKey` is minted server-side and carried
     *  verbatim: the server re-reads the CURRENT envelope and refuses unless the key still matches, so this can only
     *  ever answer the question the client was shown. */
    answerQuestion: async (id: string, body: QuestionAnswerBody): Promise<DialogAnswered> => {
      const req = questionAnswerRequest(id, body);
      return answered(await postRead<unknown>(req.path, ANSWERED, req.payload));
    },
    /** One verified Enter on a box that already holds text — the rescue for a
     *  send whose Enter the pane swallowed twice.
     *
     *  `expect` is the box row the failed send left behind (the server's own
     *  `draft`, carried back verbatim). The server re-reads the box and refuses
     *  `box-mismatch` unless it still reads exactly that, so this can only ever
     *  submit the message the bubble is showing — the same correspondence rule
     *  an ask's answer (`answerQuestion`) applies with `askKey`. */
    submit: (id: string, expect: string) => post(`${sid(id)}/submit`, { expect }),
    catchUp: (epoch: string | null, seq: number) =>
      getJson<CatchUp>(`/api/notifications/catchup?epoch=${encodeURIComponent(epoch ?? '')}&seq=${seq}`),
    /** Cold start and cold deep links for `/runs`, since the `{type:'runs'}`
     *  frame only arrives after the socket is open.
     *
     *  `closed` defaults to `false` — matching the server's own default
     *  (`coord/routes.ts`'s `GET /api/runs`), a deliberate cold-start
     *  bandwidth choice — and reads the active set. Pass `true` for the
     *  archive view (`?closed=1`), the finished-runs half of the board that
     *  splits on `closedAt`. Without this parameter there is no way to reach
     *  a finished run from either of the client's two sources: the
     *  `{type:'runs'}` frame is active-only too (`CoordStore.runs`'s own
     *  default), so a caller that always omitted `closed` could never render
     *  one. */
    runs: (closed = false) =>
      getJson<{ runs: RunSummary[] }>(closed ? '/api/runs?closed=1' : '/api/runs'),
    /** `GET /api/runs/:id` (D-6799) - one run plus the `spend` its bound sessions
     *  have accrued per the usage sweep; `spend` is unmeasured, with a reason, when
     *  the sweep cannot say. */
    run: (id: number) => getJson<{ ok: true; run: RunSummary; spend: RunSpend }>(`/api/runs/${id}`),
    /** `GET /api/runs/find` (D-8071, spec 2026-11-04 §11.4): the lookup and the close-order list in one slim read. Open
     *  runs come on the first page only; `next` walks closed runs. An older server reads the path as `GET /api/runs/:id`
     *  and refuses it, which a caller reads as a failed search. */
    findRuns: (q: RunFindQuery, opts?: ReadOpts) => {
      const p = new URLSearchParams();
      if (q.q !== undefined && q.q !== '') p.set('q', q.q);
      if (q.scope !== undefined) p.set('scope', q.scope);
      if (q.closedBy !== undefined) p.set('closedBy', q.closedBy);
      if (q.closedSince !== undefined) p.set('closedSince', String(q.closedSince));
      if (q.program !== undefined) p.set('program', q.program);
      if (q.limit !== undefined) p.set('limit', String(q.limit));
      if (q.beforeAt !== undefined) p.set('beforeAt', String(q.beforeAt));
      if (q.beforeId !== undefined) p.set('beforeId', String(q.beforeId));
      const qs = p.toString();
      return getJson<RunFindAnswer>(`/api/runs/find${qs === '' ? '' : `?${qs}`}`, opts);
    },
    /** `GET /api/programmes` (D-8075, spec 2026-11-04 §11.6): one row per programme and the runs closed since `since`, the
     *  operator's local midnight in epoch ms (the server clamps it to the last 48 hours, A32). An older server has no such
     *  route and answers 404, which a caller reads as no programme read. */
    programmes: (since: number, opts?: ReadOpts) =>
      getJson<ProgrammesAnswer>(`/api/programmes?since=${encodeURIComponent(String(Math.max(0, Math.floor(since))))}`, opts),
    /** `GET /api/runs/:id/record` (D-8071, spec 2026-11-04 §11.5): any run's lasting record, open or closed, however old. One
     *  read, no spend, no agent link. */
    runRecord: (id: number, opts?: ReadOpts) => getJson<RunRecordAnswer & RunRecordOverlordCalls>(`/api/runs/${id}/record`, opts),
    /** `GET /api/runs/:id/items` (spec 2026-11-04 §8.4): the wave's declared ledger. Its first PWA caller is the run page. */
    runItems: (id: number, opts?: ReadOpts) => getJson<RunItemsAnswer>(`/api/runs/${id}/items`, opts),
    /** `GET /api/runs/:id/signals` (spec §8.4): the suite word and the failure kind the worker's last wave-done named. */
    runSignals: (id: number, opts?: ReadOpts) => getJson<RunSignalsAnswer>(`/api/runs/${id}/signals`, opts),
    /** `POST /api/runs/:id/abandon` (spec §4.3, Task 12) — the operator's
     *  release valve for a wedged run, from the phone. The route (`server/src
     *  /coord/routes.ts:844`) reads NO body at all — `{intent:'abandon'}` is
     *  built server-side, so `archive` is not a field this call could even
     *  offer ("the phone can abandon; the phone can never archive" is
     *  structural on the server, and this client sends nothing that could
     *  smuggle it past that). Deliberately UNGATED, same reasoning as
     *  `coordPause` just above: no box token on this call.
     *
     *  It now RETURNS the resolution. `released:false` means the run closed
     *  but the WORKSPACE stayed claimed, because a sibling open run still
     *  names the session — the state the coordinator protocol deliberately
     *  creates by opening wave N+1 before closing wave N. An older server
     *  sends no such field, and absence reads TRUE: today's behaviour, no
     *  toast, the safe direction.
     *
     *  READ THE FIELD WITH ITS PRODUCER IN MIND (`CloseOutcome.released`,
     *  server/src/coord/close.ts): `false` is the negation of one fact, not
     *  one fact. On the ABANDON route it has two producers — a sibling
     *  re-hold, and a `planned` run with no session, which does no fleet act
     *  at all — and only the first is worth a sentence about another run.
     *  `AbandonSheet` separates them on the run's own `sessionId`. */
    abandonRun: async (id: number, opts?: ReadOpts): Promise<CloseAnswer> => {
      return closeAnswerOf(await request(`/api/runs/${id}/abandon`, { method: 'POST' }, opts));
    },
    /** `POST /api/items/:id/act` (D-8076; spec 2026-11-04 §10): the operator's Abandon run on an end-request item. Session only
     *  like `abandonRun`, and it answers as `abandonRun` does, so the one sheet reads the same refusals and `released` and
     *  `childReclaim` fields. The server closes the item itself. `body` (D-8558) is a refused close's reason and the programme's
     *  end; absent, the request is body-less as before. */
    actItem: async (itemId: number, opts?: ReadOpts, body?: ItemActBody): Promise<CloseAnswer> =>
      closeAnswerOf(await request(`/api/items/${itemId}/act`, body === undefined ? { method: 'POST' } : jsonInit(body), opts)),
    /** `POST /api/items/:id/decline` (D-8076): Keep the run. The item closes as declined and its asker is told. Body-less. */
    declineItem: (itemId: number) => postJson<{ readonly ok: true; readonly item: ItemView }>(`/api/items/${itemId}/decline`),
    /** `POST /api/items/:id/act` on a release-review item (D-8293): Release a review child kept past its ceiling. Body-less and
     *  session only. It abandons nothing: the item closes done and the child reclaim sweep takes the workspace on its next passes. */
    releaseReviewItem: (itemId: number) =>
      postJson<{ readonly ok: true; readonly released: true; readonly item: ItemView }>(`/api/items/${itemId}/act`),
    /** `POST /api/items/:id/act` on a switch item (overlord wave 311): set the Shadow lanes row the item names. Body-less, or
     *  `{confirm}` with the key Live's 409 `confirm-required` answered; session only. `switched` is false when the row already
     *  read the target and the item closed with nothing written. */
    switchItem: (itemId: number, confirm?: string) =>
      postJson<{ readonly ok: true; readonly switched: boolean; readonly item: ItemView }>(`/api/items/${itemId}/act`, confirm === undefined ? undefined : { confirm }),
    /** `POST /api/runs/:id/reclaim` — point a program's runs at a LIVING
     *  coordinator after the one they name has died. The wedge it opens is the
     *  one two readers create between them by answering the lowest-id
     *  `claimedBy` with no state predicate: while that name is a corpse, a
     *  second coordinator is refused at open time and `toId:'coordinator'` mail
     *  resolves to nobody at all.
     *
     *  UNGATED — no box token on this call — and NOT for `abandonRun`'s reason
     *  (:502-503), which is that the wedged session is still holding the key.
     *  Here the key-holder is the thing that DIED. A door whose only opener is
     *  the credential of a dead session is a door with no opener, which is
     *  where D-282 arrived from the other direction.
     *
     *  `claimedBy` is the only field it sends: the event trail's `causedBy` is
     *  a hardcoded literal on the server, so no body of this client's can
     *  attribute an operator act to somebody else.
     *
     *  `postJson`, because a render depends on `runIds` — the same test
     *  `abandonRun` passes and `kickoff` used to fail. Note that the
     *  `claimant-alive` 409 names its code in `refused`, not `error`, so
     *  `apiErrorText` cannot turn it into a sentence (D-1139); the sheet reads
     *  `err.body` itself, which is why `ResumeSheet` owns a status-first
     *  translator rather than borrowing this file's — and why it renders
     *  `detail`, the only thing telling `registry-unmeasurable`'s two
     *  producers apart. */
    reclaimRun: (id: number, claimedBy: string): Promise<{ program: string; runIds: number[]; from: string; to: string }> =>
      postJson<{ program: string; runIds: number[]; from: string; to: string }>(
        `/api/runs/${id}/reclaim`, { claimedBy }),
    /** The DURABLE feed. `catchUp` is the live tail and is volatile by
     *  construction (notifymark.ts advances the mark at receipt); this is the
     *  read that still has bodies after a deploy. */
    feed: (limit = 100) => getJson<{ events: NotifyEvent[] }>(`/api/feed?limit=${limit}`),
    /** `GET /api/lifecycle?session=<id>` — one session's past tense from the
     *  provenance mirror, oldest-first, `gaps` riding in the same answer (a
     *  timeline with a hole in it must say so, not hide it in a second call
     *  nobody makes). Cookie-authenticated from here; the same route takes
     *  the box token for a cookieless worker (Build 9 D16) — nothing this
     *  client needs to know about. */
    lifecycle: (session: string, limit?: number): Promise<LifecycleQueryResult> =>
      getJson<LifecycleQueryResult>(
        `/api/lifecycle?session=${encodeURIComponent(session)}` +
          (limit === undefined ? '' : `&limit=${limit}`)),
    /** `GET /api/claims` — the fleet's hot-file claims (Build 9 D12:
     *  ADVISORY, never enforcing — this read offers no way to release or
     *  break one; release is the holding session's own door, and the break
     *  door is the operator's, `breakClaim` below, offered only on the
     *  programme screen behind a confirmation).
     *  `all` includes ended rows — "held by X until it died" is an answer,
     *  which is why a lapsed claim is a row and not a deletion. */
    claims: (opts?: { all?: boolean }): Promise<{ claims: ClaimSummary[] }> =>
      getJson<{ claims: ClaimSummary[] }>(
        opts?.all === true ? '/api/claims?all=1' : '/api/claims'),
    /** `GET /api/claims?project=` (desktop polish wave 235): one project's live claims plus `recentlyLapsed` (D-8392), the
     *  programme screen's Claims panel's read. Read raw: `claimsTable.ts#programmeClaimsOf` reads the answer. */
    projectClaims: (project: string, opts?: ReadOpts): Promise<ClaimsListAnswer> =>
      getJson<ClaimsListAnswer>(`/api/claims?project=${encodeURIComponent(project)}`, opts),
    /** `POST /api/claims/:id/break` (Build 9 D12, D16): the operator's break door, one of the four ungated operator doors
     *  (session-gated when sign-in is armed). It reads no body, so none is sent. A refusal rejects with its `ApiError`, whose
     *  body `runsClaimsWords.ts#breakRefusalOf` reads into one sentence; a request that never left rejects as it failed.
     *  `postJsonOr` (D-1150, review 5045 F7): a 2xx whose body cannot be read answers `unreadable`, because the exchange
     *  completed and the break may have landed, which is never "could not be sent". */
    breakClaim: (id: number): Promise<{ ok: true; state: 'broken' } | 'unreadable'> =>
      postJsonOr<{ ok: true; state: 'broken' } | 'unreadable'>(`/api/claims/${id}/break`, 'unreadable'),
    /** `GET /api/landing?project=` (wave 5j), read raw: `fleet/landingLineView.ts#readLandingLine` is its guard (wave 5k). */
    landingLine: (project: string, opts?: ReadOpts) => getJson<unknown>(`/api/landing?project=${encodeURIComponent(project)}`, opts),
    /** The operator's two landing doors (wave 5j-b); every answer, refusal or not, re-reads the line (wave 5k). */
    landingPause: (project: string, paused: boolean) =>
      postJson<{ ok: true } & LandingPauseAnswer>('/api/landing/pause', { project, paused }),
    landingWithdraw: (project: string, pr: number, pinnedAt: number) =>
      postJson<{ ok: true } & LandingWithdrawAnswer>('/api/landing/withdraw', { project, pr, pinnedAt }),
    /** D-5237: `source` names the control that sent it (the keycap, the Escape key, a Deny); the server records it. */
    interrupt: (id: string, source: InterruptRouteSource) => post(`${sid(id)}/interrupt`, { source }),
    /** `POST /api/coord/pause` (spec §4.2) — request `{paused}`, response
     *  `{ok:true, requested}` on success (the field is `requested`, never
     *  `paused`: the route ran a verb, it did not read the marker back).
     *  `CoordBanner` ignores the response body entirely and waits for the
     *  next `{type:'coord'}` frame to confirm instead — the whole point of
     *  the toggle's own "not optimistic" rule (spec §4.2, `CoordBanner.tsx`).
     *  Ungated (no box token): the route is deliberately open, the same way
     *  every other same-origin PWA write is. */
    coordPause: (paused: boolean) => post('/api/coord/pause', { paused }),
    /** `POST /api/coord/reclaim-pause` (child-reclamation wave 4, spec §5.8) —
     *  the switch on automatic child reclamation. `state` is ccd's own on|off,
     *  passed through. Like `coordPause`, `ChildReclaimBanner` ignores the
     *  response and waits for the next `{type:'coord'}` frame's `reclaim` to
     *  confirm. No box token: an operator's same-origin write. */
    childReclaimPause: (state: 'on' | 'off') => post('/api/coord/reclaim-pause', { state }),
    /** `POST /api/coord/pane-scope-stop` (D-7902): Settings › Automation › Stop leftovers, `{state}`. `requested`, never
     *  the switch: the next `{type:'coord'}` frame's `paneScopeStop` is the answer, and the card settles on that.
     *  `postJsonOr`, for `setCoordCaps`' reason: an answer that could not be read may still have moved the switch. */
    setPaneScopeStop: (state: PaneScopeStopState) =>
      postJsonOr<{ readonly ok: true; readonly requested: PaneScopeStopState } | 'unreadable'>('/api/coord/pane-scope-stop', 'unreadable', { state }),
    /** `GET /api/coord/caps` — the two limits AND the two derived counts, in one
     *  shape and one round trip. They travel together because a cap without its
     *  usage is a number an operator cannot act on. 501 `not-configured` on a
     *  box with no coordination database, which `CapsControl` renders as
     *  nothing at all rather than as zeroes. */
    coordCaps: () => getJson<CoordCapsView>('/api/coord/caps'),
    /** `POST /api/coord/caps` — a PARTIAL; an omitted field keeps its stored
     *  value, so moving one dial cannot clobber the other with a stale reading.
     *  Session-gated when armed, open dark; NOT box-token (an operator dial is
     *  not a machine lane) and NOT one of the D-282 release valves — see the
     *  route's own docstring for both arguments (D-1240).
     *
     *  `postJsonOr`, not `postJson` (D-1150): after a caps WRITE, "the answer
     *  could not be read" and "the request never happened" are different states
     *  — the first may well have stored the value — and the control says
     *  "unconfirmed" for the one rather than reporting the other. The safe
     *  reading of "no answer" is stated here, at the call, as that helper's own
     *  docstring requires.
     *
     *  D-8920: `{ maxConcurrentWorkers }` is the operator's OVERRIDE of the cap the server derives from
     *  the fleet host, and `{ mode: 'automatic' }` clears it. The second is sent only to a server whose view carried
     *  `capNow`: an older one knows no `mode` and would refuse the body as asking for nothing. */
    setCoordCaps: (next: CoordCapsWrite) =>
      postJsonOr<CoordCapsView | 'unreadable'>('/api/coord/caps', 'unreadable', next),
    /** `GET /api/coord/review-cap/:id` (D-6910): a work run's review-cap ask, composed by the refusal's own helper, with
     *  when it was raised and lifted. `LiftCapSheet` reads it on open. Session-gated when armed; no box token. */
    reviewCap: (run: number) => getJson<ReviewCapView>(`/api/coord/review-cap/${run}`),
    /** `POST /api/coord/review-cap` (D-6795): the operator lifts the cap for one work run, exactly `{ run }`. Idempotent:
     *  a second lift answers 200. `postJson`, so a refusal (404 not a work run, 400 a bad id) rejects with `ApiError`,
     *  which the sheet says in words. Session-gated when armed; no box token. */
    liftReviewCap: (run: number) =>
      postJson<ReviewCapLiftAnswer>('/api/coord/review-cap', { run }),
    /** `GET /api/coord/stall-watch` (stall watch settings, design 2026-10-05 §10, §13): the Settings page's Stall
     *  watch section reads it through `useStallWatchView`, whose `asStallWatchView` is the wire guard, so the type here
     *  is what the server promises, not what arrived. 501 `not-configured` on a box with no coordination database, and
     *  404 `not-found` from an older server that lacks the route; the hook reads both as not available on this server
     *  (departure `older-server-404-reads-not-configured` (D-4035)). */
    stallWatch: (opts?: ReadOpts) => getJson<StallWatchView>('/api/coord/stall-watch', opts),
    /** `POST /api/coord/stall-watch`: a PARTIAL, carrying only the field the operator moved, and `confirm` only when
     *  it sends back the key a 409 `confirm-required` answered with. The server decides whether a write needs a
     *  confirm (departure `server-decides-the-confirm` (D-4033)), so a 409 rejects with `ApiError` like every non-2xx,
     *  and the section reads its body through `stallWriteRefusal`. Session-gated when armed, open dark; no box token.
     *
     *  `postJsonOr`, not `postJson`, for `setCoordCaps`' reason (D-1150): after a write, "the answer could not be
     *  read" may well have stored the value, and is not "the request never happened". */
    setStallWatch: (body: StallWatchRequest) =>
      postJsonOr<StallWatchView | 'unreadable'>('/api/coord/stall-watch', 'unreadable', body),
    /** `GET /api/face`: the operator's character, one server row (`{ character, updatedAt }`). */
    /** The Flows doors (flows design 2026-11-19 §8): the operator's own, session-gated when armed, no box token. A refusal
     *  rejects with `ApiError`; a publish refused `conflict` carries the draft's `problems` in its body. */
    listFlows: () => getJson<FlowsListAnswer>('/api/flows'),
    getFlow: (id: number) => getJson<FlowAnswer>(`/api/flows/${id}`),
    /** Wave 3a: the programmes that pin a flow, each with where it is. */
    flowProgrammes: (id: number) => getJson<{ programmes: FlowProgrammeRow[] }>(`/api/flows/${id}/programmes`),
    createFlow: (body: { title?: string; template?: string; import?: FlowDoc }) => postJson<{ ok: true; id: number }>('/api/flows', body),
    getFlowVersion: (id: number, version: number) => getJson<{ doc: FlowParse; publishedAt: number }>(`/api/flows/${id}/versions/${version}`),
    saveFlowDraft: async (id: number, doc: FlowDoc): Promise<{ ok: true; problems: FlowProblem[] }> => (await request(`/api/flows/${id}/draft`, {
      method: 'PUT', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ doc }),
    })).json() as Promise<{ ok: true; problems: FlowProblem[] }>,
    /** Kit wave 15 PR A (D-9306): the publish carries the draft it publishes, and the door refuses it `superseded` when the
     *  stored draft is no longer that one. */
    publishFlow: (id: number, doc: FlowDoc) => postJson<{ ok: true; version: number }>(`/api/flows/${id}/publish`, { doc }),
    deleteFlow: async (id: number): Promise<void> => { await request(`/api/flows/${id}`, { method: 'DELETE' }); },
    /** Wave 2: the flow new programmes pin (null: none). */
    setDefaultFlow: async (flowId: number | null): Promise<{ ok: true; defaultFlowId: number | null }> => (await request('/api/flows/default', {
      method: 'PUT', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ flowId }),
    })).json() as Promise<{ ok: true; defaultFlowId: number | null }>,
    getFace: () => getJson<FaceAnswer>('/api/face'),
    /** `POST /api/face` `{ character }`: answers the row; a refusal (400 `bad-request`) rejects with `ApiError`. */
    setFace: (character: CharacterName) => postJson<FaceAnswer>('/api/face', { character }),
    /** `POST /api/face` `{ name: {character, value} }`, and `nameCard: 'ended'` when `endCard` (the card's Save, the Start
     *  form's success): answers the row; an empty value clears the name; a refusal (400 `bad-request`) rejects with `ApiError`. */
    setFaceName: (character: CharacterName, value: string, endCard = false) =>
      postJson<FaceAnswer>('/api/face', { name: { character, value }, ...(endCard ? { nameCard: 'ended' } : {}) }),
    /** `POST /api/face` `{ nameCard: 'ended' }`: the one-time card's "Not now". */
    endNameCard: () => postJson<FaceAnswer>('/api/face', { nameCard: 'ended' }),
    /** `POST /api/face` `{ poolUsed: {id, character} }`: marks the pool name the die has just shown as used, so it is never
     *  shown again. The die never waits on it; a row the pool does not hold unused for that character under the private-name
     *  list in force (409 `unknown-pool-name`) rejects with `ApiError`. */
    markPoolNameUsed: (character: CharacterName, id: number) => postJson<FaceAnswer>('/api/face', { poolUsed: { id, character } }),
    /** `GET /api/coord/collect-lane` (path-identity spec 2026-10-12 §5.6, §5.7): the Settings page's Temp root
     *  collector section reads it through `useCollectLaneView`, whose `asCollectLaneView` (`fleet/collectLaneRead.ts`) is the wire guard, so the
     *  type here is what the server promises, not what arrived. `getJson`, as `stallWatch` is: a read changes
     *  nothing, so its failure is only a failure, which the hook classifies (404 and 501 through
     *  `settingsReadFailure`, a 503 `state-unmeasurable` as its own kind). Session-gated when armed, open dark; no
     *  box token. */
    collectLane: (opts?: ReadOpts) => getJson<CollectLaneView>('/api/coord/collect-lane', opts),
    /** `POST /api/coord/collect-lane`: `{choice}`, plus `confirm` only as the key a 409 `confirm-required` or
     *  `confirm-stale` answered with. The server decides the confirm, so a 409 rejects with `ApiError` like every
     *  non-2xx, and the section reads its body through `collectLanePostRefusal`. Session-gated when armed, open dark,
     *  with `live` refused while sign-in is dark; no box token.
     *
     *  `postJsonOr`, not `postJson`, for `setCoordCaps`' reason, stated in `postJsonOr`'s own docstring: after a
     *  write, "the answer could not be read" may well have stored the choice, and is not "the request never
     *  happened". */
    setCollectLane: (body: CollectLaneRequest) =>
      postJsonOr<CollectLaneView | 'unreadable'>('/api/coord/collect-lane', 'unreadable', body),
    /** `GET /api/coord/dispatch-abandon` (D-7319): the switch of the act that abandons a dispatch that never came back.
     *  Settings' Automation card reads it through `useDispatchAbandonView`, whose `asDispatchAbandonView` is the wire
     *  guard. 501 `not-configured` and an older server's 404 read as not available. Session-gated when armed. */
    dispatchAbandon: (opts?: ReadOpts) => getJson<DispatchAbandonView>('/api/coord/dispatch-abandon', opts),
    /** `GET /api/coord/run-close` (D-8077, Task 26): each run-close lane group's state, would-close list and 7-day tally, for Advanced's
     *  "What ccrc closes on its own". 501 `not-configured` and an older server's 404 reject like every non-2xx. Session-gated when armed. */
    runClose: (opts?: ReadOpts) => getJson<RunCloseView>('/api/coord/run-close', opts),
    /** `POST /api/coord/run-close`: `{group, choice}`; the reply is the same view, read after the write. `postJsonOr`, for
     *  `setCoordCaps`' reason: an answer that could not be read may still have moved the switch. */
    setRunClose: (body: RunCloseRequest) => postJsonOr<RunCloseView | 'unreadable'>('/api/coord/run-close', 'unreadable', body),
    /** `GET /api/coord/scope-sweep` (D-7994): the sweep's two switches, as the registry reads them. Settings' Automation
     *  card reads it through `useScopeSweepView`, whose `asScopeSweepView` is the wire guard. */
    scopeSweep: (opts?: ReadOpts) => getJson<ScopeSweepView>('/api/coord/scope-sweep', opts),
    /** `POST /api/coord/scope-sweep` (D-7994): the busy arm's switch. The reply is the same view, read after the verb
     *  ran. `postJsonOr`, for `setCoordCaps`' reason: an answer that could not be read may still have moved the switch. */
    setScopeSweepBusy: (body: ScopeSweepBusyRequest) =>
      postJsonOr<ScopeSweepView | 'unreadable'>('/api/coord/scope-sweep', 'unreadable', body),
    /** `GET /api/coord/delegation-adopt` (D-8114): the delegation lane's keep switch, the fleet box's two capabilities, what a
     *  tap of each direction would be refused with, and the lane's last pass. Settings' Automation card reads it through
     *  `useDelegationAdoptView`, whose `asDelegationAdoptView` is the wire guard. */
    delegationAdopt: (opts?: ReadOpts) => getJson<DelegationAdoptView>('/api/coord/delegation-adopt', opts),
    /** `POST /api/coord/delegation-adopt` (D-8114): the switch, `{on}`. The reply is the same view, read after the verb ran; a
     *  refusal is `{ok:false, error}` in one of the door's words. `postJsonOr`, for `setCoordCaps`' reason: an answer that
     *  could not be read may still have moved the switch. */
    setDelegationAdopt: (body: DelegationAdoptRequest) =>
      postJsonOr<DelegationAdoptView | 'unreadable'>('/api/coord/delegation-adopt', 'unreadable', body),
    /** `GET /api/coord/lane-arm` (D-8274; spec 2026-10-28 R-6): Settings › Automation › Shadow lanes, every shadow lane's row.
     *  The card reads it through `useLaneArmView`, whose `asLaneArmView` is the wire guard. 501 `not-configured` and an older
     *  server's 404 read as not available. Session-gated when armed, open dark; no box token. */
    laneArm: (opts?: ReadOpts) => getJson<LaneArmView>('/api/coord/lane-arm', opts),
    /** `GET /api/fleet/overrides` (D-8382): every override the switchboard declares with its state, and the approvals
     *  topology. Read only; Overrides in force and Security's approvals line read it through `useOverridesView`. */
    fleetOverrides: (opts?: ReadOpts) => getJson<OverridesView>('/api/fleet/overrides', opts),
    /** The approval census read (approvals plan 2026-11-18, §3.1, M38): prompts by path and the per-programme-day counter over
     *  the last `days` (the server defaults to 14). Session-gated; a store failure is 503 `unavailable` and no store is 501, and
     *  both reject like every non-2xx, so a failed read is never told from an empty one by a value. The M38 card reads it. */
    getApprovalCensus: (days?: number, opts?: ReadOpts) =>
      getJson<ApprovalCensusWire>(days === undefined ? '/api/approvals/census' : `/api/approvals/census?days=${encodeURIComponent(String(days))}`, opts),
    /** `GET /api/models/:lane` (D-8406): the lane's classes as its own model files say them, each class's model and its
     *  catalogue label. Unknown on purpose: `asLaneModelsRead` (`lib/models.ts`) is the one reader of the answer, and an
     *  older server's 404 rejects like every non-2xx. Read through `useLaneModels`. */
    laneModels: (lane: string, opts?: ReadOpts) => getJson<unknown>(`/api/models/${encodeURIComponent(lane)}`, opts),
    /** `POST /api/models/:lane` (model-class-advance R4; revert-holds-until-newer, D-8757): Revert one class on the lane, and
     *  nothing else: the server refuses a hold or a release (`bad-action`), and refuses a revert where its own fresh read of
     *  the lane does not prove the fleet box ends the hold by itself. Unknown on purpose: the Models sheet's readers
     *  (`accounts/modelsSheetWords.ts`) read the 200 and a refusal's body. `postJson`, so a non-2xx rejects with `ApiError` and
     *  the sheet never moves a row before the server's answer. */
    laneModelsAct: (lane: string, body: { action: 'revert'; class: string }) =>
      postJson<unknown>(`/api/models/${encodeURIComponent(lane)}`, body),
    /** `POST /api/coord/lane-arm`: `{lane, choice}`, plus `confirm` only as the key a 409 `confirm-required` answered with. The
     *  server decides the confirm, so a 409 rejects with `ApiError` like every non-2xx, and the card reads its body through
     *  `laneArmWriteRefusal`. `postJsonOr`, for `setCoordCaps`' reason: an answer that could not be read may still have stored
     *  the choice. */
    setLaneArm: (body: LaneArmRequest) => postJsonOr<LaneArmView | 'unreadable'>('/api/coord/lane-arm', 'unreadable', body),
    /** `POST /api/coord/dispatch-abandon`: `{choice:'on'|'off'}`. `postJsonOr` for `setCoordCaps`' reason: an answer that
     *  could not be read may still have stored the choice. */
    setDispatchAbandon: (body: DispatchAbandonRequest) =>
      postJsonOr<DispatchAbandonView | 'unreadable'>('/api/coord/dispatch-abandon', 'unreadable', body),
    /** `GET /api/coord/roll-idle` (D-7453): Settings › Automation › Roll idle sessions, `coordinators` or `off`
     *  (`targets` null when the server could not read its row). Session-gated when armed, open dark; no box token. */
    rollIdle: () => getJson<RollIdleView>('/api/coord/roll-idle'),
    /** `POST /api/coord/roll-idle`: `{targets}`. `postJsonOr`, for `setCoordCaps`' reason: after a write, "the answer
     *  could not be read" may well have stored the choice. */
    setRollIdle: (targets: ClaudeRollTargets) =>
      postJsonOr<RollIdleView | 'unreadable'>('/api/coord/roll-idle', 'unreadable', { targets }),
    /** `GET /api/coord/plain-auto-memory` (Overlord W1a launch profiles PR B): Settings › Automation › Auto memory for plain
     *  sessions, `off` or `on` (`choice` null when the server could not read its row). Session-gated when armed; no box token. */
    plainAutoMemory: () => getJson<PlainAutoMemoryView & { readonly ok: true }>('/api/coord/plain-auto-memory'),
    /** `POST /api/coord/plain-auto-memory`: `{choice}`. `postJsonOr`, for `setCoordCaps`' reason. */
    setPlainAutoMemory: (choice: PlainAutoMemoryChoice) =>
      postJsonOr<(PlainAutoMemoryView & { readonly ok: true }) | 'unreadable'>('/api/coord/plain-auto-memory', 'unreadable', { choice }),
    /** `GET`/`POST /api/coord/coordinator-advisor` (D-8967): Settings › Automation › Coordinator advisor (`setting` null when
     *  the server could not read its row). Session-gated when armed; no box token. `postJsonOr`, for `setCoordCaps`' reason. */
    coordinatorAdvisor: () => getJson<CoordinatorAdvisorView & { readonly ok: true }>('/api/coord/coordinator-advisor'),
    setCoordinatorAdvisor: (setting: CoordinatorAdvisorSetting) =>
      postJsonOr<(CoordinatorAdvisorView & { readonly ok: true }) | 'unreadable'>('/api/coord/coordinator-advisor', 'unreadable', setting),
    /** `GET /api/coord/renewal-mode` (Overlord W1a hand-offs): Settings › Automation › When soft renewals happen, `when-away`
     *  or `on-schedule` (`mode` null when the stored word could not be read). Session-gated when armed; no box token. */
    renewalMode: () => getJson<RenewalModeView & { readonly ok: true }>('/api/coord/renewal-mode'),
    /** `POST /api/coord/renewal-mode`: `{mode}`. `postJsonOr`, for `setCoordCaps`' reason. */
    setRenewalMode: (mode: RenewalMode) =>
      postJsonOr<(RenewalModeView & { readonly ok: true }) | 'unreadable'>('/api/coord/renewal-mode', 'unreadable', { mode }),
    /** `GET /api/testbox` (test box plan TB9, D-7411; spec 2026-10-28 §2.7): `{ok, testbox}`, the block the server's
     *  poll last decided, `null` before its first pass. Settings › Automation › Test box reads it through
     *  `useTestboxView`, whose `asTestboxBlock` is the wire guard, so the type here is the envelope only. */
    testbox: (opts?: ReadOpts) => getJson<{ readonly ok: true; readonly testbox: unknown }>('/api/testbox', opts),
    /** `POST /api/testbox/switch`: `{on}` and nothing else (the route refuses any other field). The answer is
     *  `requested`, never the switch: the block's `switch` field, re-read, is the authoritative answer. */
    setTestboxSwitch: (on: boolean) =>
      postJsonOr<{ readonly ok: true; readonly requested: boolean } | 'unreadable'>('/api/testbox/switch', 'unreadable', { on }),
    /** `POST /api/testbox/tools-sync`: no body; the release and the versions sent are the fleet host's own. */
    testboxToolsSync: () =>
      postJsonOr<{ readonly ok: boolean; readonly outcome?: unknown; readonly detail?: unknown } | 'unreadable'>(
        '/api/testbox/tools-sync', 'unreadable'),
    /** D-8289: `GET /api/testbox/builds`, `{ok, claudeBuilds}`, the trusted Claude Code builds (`readClaudeBuildRecords` is the guard), and
     *  `POST /api/testbox/builds/capture`, `{build}`, the operator's Capture again on a failed build, answered with the re-read list. */
    testboxBuilds: (opts?: ReadOpts) => getJson<{ readonly ok: true; readonly claudeBuilds: unknown }>('/api/testbox/builds', opts),
    testboxBuildCapture: (build: string) =>
      postJsonOr<{ readonly ok: true; readonly claudeBuilds: unknown } | 'unreadable'>('/api/testbox/builds/capture', 'unreadable', { build }),
    /** `GET /api/testbox/admin` (test box connect plan TC12, D-8166): `{ok, status, events}`, session-gated. `useTestboxAdmin`
     *  reads it through the shared status reader; the type here is the envelope only. */
    testboxAdmin: (opts?: ReadOpts) => getJson<{ readonly ok: true; readonly status: unknown; readonly events: unknown }>('/api/testbox/admin', opts),
    /** `POST /api/testbox/admin/:sub` (TC12): `{fields}` and nothing else; the answer is the re-read status, the ledger and what the act
     *  may say. A 2xx the card cannot read is `unreadable` (it may have landed, so the card re-reads). `opts.signal` only: a write has no
     *  time limit, because its outcome is never guessed. */
    testboxAdminAct: async (sub: TestboxAdminSub, fields: TestboxAdminFields, opts?: ReadOpts) =>
      (await (await request(`/api/testbox/admin/${sub}`, jsonInit({ fields }), opts)).json().catch(() => 'unreadable')) as
        { readonly ok: true; readonly status: unknown; readonly events: unknown; readonly result?: unknown } | 'unreadable',
    /** `GET /api/digest?day=` (coordinator-first routing spec §10, D-5300): the digest of what coordinators decided
     *  in the operator's name for one UTC day, or, with no day, the newest whose window has closed. The digest screen
     *  reads it through `asDigestAnswer`, the wire guard. Session-gated when armed; no box token. */
    digest: (day?: string, opts?: ReadOpts) =>
      getJson<DigestAnswer>(day === undefined ? '/api/digest' : `/api/digest?day=${encodeURIComponent(day)}`, opts),
    /** `POST /api/digest/correct` (D-5300): one line's correction, mailed verbatim to that line's coordinator. A 409
     *  (`not-coordinator`, `duplicate`) rejects with `ApiError` like every non-2xx. `postJson`, not `postJsonOr`: the
     *  screen reads nothing off the answer but its arrival, and a write whose answer was unreadable is shown as sent
     *  only after the next read of the digest says `corrected`. */
    correctDigest: (body: DigestCorrectBody) => postJson<DigestCorrectAnswer>('/api/digest/correct', body),
    /** `PUT /api/items/:id/secret` (desktop-polish PL6): a secret item's value, sent once to its own route, which stores it
     *  in its protected slot and ticks the item with "set" and when, and the last four characters only for a value outgoing
     *  text will mask. The value rides only in this body, and the answer carries the slot's state, never the value. A refusal
     *  rejects with an `ApiError` like every non-2xx: before the write (`step-up-required`, `not-open`, `bad-slot`,
     *  `secret-not-one-line`, `write-failed`, …) nothing is stored, and `stored-not-ticked` means the value IS stored and
     *  the item is not ticked. Session-gated with a step-up when armed. */
    saveItemSecret: async (id: number, value: string): Promise<SecretSaveAnswer> =>
      (await request(`/api/items/${id}/secret`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ value }),
      })).json() as Promise<SecretSaveAnswer>,
    /** The operator's ruling on a parked permission prompt (approvals PR 3), posted to the questions answer door as
     *  `{kind: 'approval', verdict}`. A credential act: session-gated with a step-up when armed. A refusal (`step-up-required`,
     *  `park-ruled`, `hook-gone`, `coordinator-denied`, `auth-off`, or a guard's word from the door's approval arm) rejects with an
     *  `ApiError` like every non-2xx. */
    ruleParkedApproval: async (id: number, verdict: 'allow' | 'deny'): Promise<unknown> =>
      (await request(`/api/questions/approval-${id}/answer`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ kind: 'approval', verdict }),
      })).json().catch(() => ({})),
    /** `POST /api/continuity/quiz-runs/:id/rule` (Overlord W1a, the replay quiz record): the operator confirms or discards one pending
     *  quiz run. A credential act: session-gated with a step-up when armed. A refusal (`step-up-required`, `bad-request` with
     *  `already <state>`, …) rejects with an `ApiError` like every non-2xx. */
    ruleQuizRun: async (id: number, action: QuizRuleAction): Promise<QuizRuleAnswer> =>
      (await request(`/api/continuity/quiz-runs/${id}/rule`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ action }),
      })).json() as Promise<QuizRuleAnswer>,
    /** `POST /api/continuity/quiz-runs/:id/withdraw` (review 3232 F1e): the operator withdraws the confirmed baseline. Session-gated
     *  when armed, no step-up (it only narrows); dark it answers `auth-off`. A refusal rejects with an `ApiError`. */
    withdrawQuizBaseline: async (id: number): Promise<QuizRuleAnswer> =>
      (await request(`/api/continuity/quiz-runs/${id}/withdraw`, {
        method: 'POST', headers: { accept: 'application/json' },
      })).json() as Promise<QuizRuleAnswer>,
    /** `POST /api/overlord/witness` (Overlord W1 authority witness): sends what this device holds, answers `{ offer }` raw (`lib/witness.ts`
     *  parses it). A refusal (`auth-off`, 401, 503) rejects with an `ApiError`. Session-gated when armed. */
    overlordWitness: (held: WitnessTuple | null): Promise<unknown> => postJson('/api/overlord/witness', { held }),
    /** `GET /api/waiting` (desktop-polish PL4/PL5a): every programme's items, what was cleared in the last 48 hours (D-8194), and
     *  each programme's Goals, as the `waiting` frame carries them. The screen reads it again when the tab regains focus
     *  (review 1336: a quiet fleet sends no frame when an item crosses its 30 minutes). Session-gated when armed. */
    waiting: () => getJson<{ readonly ok: true; readonly waiting: WaitingView }>('/api/waiting'),
    /** `GET /api/items/:id` (D-8194): one item by its id, whatever its state and however long ago it closed, so an item
     *  opened by its number after it left the Recently cleared window still opens, read-only. `unknown-item` (404) for a number
     *  no item has, or one the operator was never shown. Session-gated when armed. */
    item: (id: number) => getJson<{ readonly ok: true; readonly item: ItemView }>(`/api/items/${id}`),
    /** `POST /api/items/:id/tick` (PL4): the operator marks an item done. `answer` rides for a `decide` or a `value` item,
     *  and for a `do` item ticked with its optional note (D-8931); a `do` item ticked with none sends no body at
     *  all. A refusal (`programme-ended`, `not-open`, `duplicate`, …) rejects with an `ApiError` like every non-2xx, and the
     *  item is unchanged. */
    tickItem: (id: number, answer?: string) =>
      postJson<{ readonly ok: true; readonly item: ItemView }>(`/api/items/${id}/tick`, answer === undefined ? undefined : { answer }),
    /** `POST /api/calls/:id/seen` (D-8126): the operator's Seen on a big call, idempotent. A refusal (`not-big`, `unknown-call`)
     *  rejects with an `ApiError` like every non-2xx. Session-gated when armed. */
    markCallSeen: (id: number) => postJson<{ readonly ok: true; readonly call: CallView | null }>(`/api/calls/${id}/seen`),
    /** `GET /api/acts?programme=` (Overlord W2 act reads): a programme's acts as the console reads them, the console's view of each
     *  row (narrower than the row: `ActView` names what it carries) with the Overlord's words masked; `measures` and each act's
     *  `overturn` are null until PR B. Refuses `capability-missing` until the server holds `overlord-route-v1`. */
    acts: (programme: string) => getJson<{ readonly ok: true; readonly acts: readonly ActView[]; readonly measures: null }>(`/api/acts?programme=${encodeURIComponent(programme)}`),
    /** `POST /api/acts/:id/seen` (Overlord W2 act reads): the operator's Seen on any act, idempotent, behind the account gate. */
    markActSeen: (id: number) => postJson<{ readonly ok: true; readonly act: ActView }>(`/api/acts/${id}/seen`),
    /** `GET /api/programmes/:slug/goals` (PL4; PL5b): one programme's Goals, the spec it pins, its "In short" and the dated
     *  list of what changed since approval, as the `waiting` frame carries them. The programme view reads it on arrival.
     *  Session-gated when armed; a programme the box knows nothing of answers an empty view, never a refusal. */
    goals: (slug: string) =>
      getJson<{ readonly ok: true; readonly goals: GoalsView }>(`/api/programmes/${encodeURIComponent(slug)}/goals`),
    /** `POST /api/programmes/:slug/goals/ratify` (Overlord W1, portfolio B): the operator ratifies the pin (at the stamp the panel
     *  rendered) or one modification. 409 `goals-changed`, 501 `auth-off`/`not-configured`, and an older server's 404 reject with
     *  `ApiError`; the screen reads the last two as not available on this server. Session-gated. */
    ratifyGoals: (slug: string, version: GoalsVersion) =>
      postJson<{ readonly ok: true; readonly changed: boolean; readonly goals: GoalsView }>(
        `/api/programmes/${encodeURIComponent(slug)}/goals/ratify`, version),
    /** `GET /api/programmes/:slug/secrets` (the PL6 follow-up, programme item 9): the programme's stored secrets by slot name,
     *  with when each was saved and the item that asked for it, never any part of a value. `secrets-unreadable` (a store the
     *  box could not read) rejects with an `ApiError`, never an empty list. Session-gated when armed. */
    storedSecrets: (slug: string) => getJson<StoredSecretsAnswer>(`/api/programmes/${encodeURIComponent(slug)}/secrets`),
    /** `DELETE /api/programmes/:slug/secrets/:slot` (programme item 9): removes one stored secret. A credential act: session-gated
     *  with a step-up when armed. A refusal (`step-up-required`, `secret-not-stored`, `remove-failed`, …) rejects with an
     *  `ApiError` like every non-2xx. No body is sent and none of the value comes back. */
    removeStoredSecret: async (slug: string, slot: string): Promise<SecretRemoveAnswer> =>
      (await request(`/api/programmes/${encodeURIComponent(slug)}/secrets/${encodeURIComponent(slot)}`, {
        method: 'DELETE', headers: { accept: 'application/json' },
      })).json() as Promise<SecretRemoveAnswer>,
    /** `POST /api/programmes/:slug/state` (programme lifecycle W2): the operator's Pause or Resume of one programme, with the
     *  why the door requires. Pause works while sign-in is dark (recorded `flag-off`); Resume takes the account gate's step-up.
     *  A refusal (`why-required`, `not-paused`, `programme-ended`, `step-up-required`, ...) rejects with an `ApiError` like every
     *  non-2xx. The programme screen's header calls it; programme lifecycle W6 adds the other edges here, never a second client. */
    programmeState: (slug: string, body: { readonly edge: Extract<ProgrammeStateEdge, 'pause' | 'resume'>; readonly why: string }) =>
      postJson<{ readonly ok: true; readonly slug: string; readonly state: string; readonly changed: boolean }>(
        `/api/programmes/${encodeURIComponent(slug)}/state`, body),
    /** `POST /api/programmes/:slug/coordinator` (programme lifecycle W2, the hand-over): the operator hands one programme to a
     *  session, with the why the door requires, behind the account gate's step-up. Naming the session already bound binds its
     *  current conversation (D-9495). A refusal rejects with an `ApiError` like every non-2xx;
     *  the heir ladder's words ride `refused`, the rest `error` (`handOverRefusalText` reads both). */
    programmeHandOver: (slug: string, body: { readonly session: string; readonly why: string }) =>
      postJson<{ readonly ok: true; readonly slug: string; readonly from: string | null; readonly to: string; readonly runIds: readonly number[] }>(
        `/api/programmes/${encodeURIComponent(slug)}/coordinator`, body),
    /** `POST /api/items/:id/dismiss` (PL4): refused `programme-live` while the programme has an open run. */
    dismissItem: (id: number) => postJson<{ readonly ok: true; readonly item: ItemView }>(`/api/items/${id}/dismiss`),
    /** `POST /api/answer-marks` (Overlord W1, §9.2.1): one of the operator's two marks on a row, ticked or not; it answers the
     *  mark's new value. `not-markable` (the row left the list) rejects with an `ApiError` like every non-2xx. Session-gated when
     *  armed; it works dark too. */
    setAnswerMark: (kind: AnswerMarkKind, id: number, mark: AnswerMarkName, value: boolean) =>
      postJson<{ readonly ok: true; readonly mark: AnswerMarkName; readonly answerMark: AnswerMarkView }>('/api/answer-marks', { kind, id, mark, value }),
    /** `POST /api/responses/receipts` (Overlord W1, C67): the console's `opened` receipts, at most `RECEIPTS_MAX_PER_BODY` a body. */
    postResponseReceipts: (receipts: readonly ReceiptIn[]) => postJson<{ readonly ok: true; readonly kept: number; readonly dropped: unknown }>('/api/responses/receipts', { v: 1, receipts }),
    /** `GET /api/responses?ref=` (C69): the response rows of one message, `ref` as `item:<id>` or `digest:<key>`. A failure rejects, never an empty list. */
    responsesFor: (ref: string) => getJson<{ readonly ok: true; readonly rows: readonly ResponseRowBrief[] }>(`/api/responses?ref=${encodeURIComponent(ref)}`),
    /** `POST /api/responses/:id/handled` (C69): the operator handled that message elsewhere; no body, no undo. */
    markResponseHandled: (id: number) => postJson<{ readonly ok: true; readonly id: number; readonly handledAt: number | null; readonly changed: boolean }>(`/api/responses/${id}/handled`),
    /** `GET /api/responses/retention`: the retention in days, `days: null` with `unreadable` when the setting cannot be read; `absent` on an older server. */
    responseRetention: () => getJsonOrAbsent<ResponseRetentionView>('/api/responses/retention'),
    /** `POST /api/responses/retention`: sets the days; lowering takes a step-up, a refusal rejects with its `ApiError`. */
    setResponseRetention: (days: number) => postJson<ResponseRetentionView>('/api/responses/retention', { days }),
    /** `GET /api/sessions/:id/timers` (Overlord W1a, timers Task 13): the session's pending timers, notes masked and marked
     *  untrusted. `unknown`: `timersWords.ts`' `readTimers` is the one reader. Session-gated when armed. */
    sessionTimers: (id: string) => getJson<unknown>(`${sid(id)}/timers`),
    /** `GET /api/sessions/:id/work-state` (collaboration section 3, Task 10): the session's folded work state, the run and
     *  the thread note. `unknown`: `workStateWords.ts`' `readWorkState` is the one reader. Session-gated when armed. */
    workState: (id: string) => getJson<unknown>(`${sid(id)}/work-state`),
    /** `POST /api/sessions/:id/timers/:timerId/cancel`: the operator cancels one; a refusal rejects with its `ApiError`. */
    cancelSessionTimer: (id: string, timerId: number) => postJson<unknown>(`${sid(id)}/timers/${timerId}/cancel`),
    /** `GET /api/overlord/restore` (authority journal C): the authority guard's state; `RestoreBanner`'s `readAuthority` reads it. */
    overlordRestore: () => getJson<unknown>('/api/overlord/restore'),
    /** `POST /api/overlord/restore/confirm`: Confirm the restore, behind the step-up; a refusal rejects with its `ApiError`. */
    confirmRestore: () => postJson<unknown>('/api/overlord/restore/confirm'),
    commands: (id: string) =>
      getJson<{ builtins: SlashCommand[]; skills: SlashCommand[] }>(`${sid(id)}/commands`),
    upload: async (id: string, file: File): Promise<StagedClip> => {
      const form = new FormData();
      form.append('file', file, file.name);
      const res = await request(`${sid(id)}/upload`, { method: 'POST', body: form });
      return ((await res.json()) as { clip: StagedClip }).clip;
    },
    /**
     * The Docs reader's loaders (spec 2026-10-01 4.3, 5.4): `DocsScreen`'s default `DocsLoaders`. Every call goes
     * through `request`, so a 401 still raises the one login overlay, and carries the marker header through
     * `DOCS_REQUEST_HEADER`/`DOCS_REQUEST_HEADER_VALUE` to the URL L0's `docsApi` builds. Each resolves a union and
     * never rejects for a server answer (`docs/failures.ts`): it rejects only when the caller's signal aborts, or for
     * a defect. `file` and `raster` refuse each other's paths by throwing `wrong-representation` before any request.
     */
    docs: ((): DocsLoaders & DocsHistoryLoader & DocsWhereLoader & DocsProgrammeLoader & { readonly range: RangeLoader; readonly folders: DocsFolderLoaders; readonly artifacts: ArtifactDoors; readonly settings: {
      read(signal?: AbortSignal): Promise<DocsAnswer<DocsSettingsResponse>>;
      write(settings: DocsSettings): Promise<DocsAnswer<DocsSettingsResponse>>;
    } } => {
      const marker = { [DOCS_REQUEST_HEADER]: DOCS_REQUEST_HEADER_VALUE };
      // NO TIME LIMIT on the docs reads (`timeoutMs: null`, console speed C1): a loader never rejects for a server
      // answer, and its slot vocabulary (`docs/failures.ts`) has no word for "slow", so a timeout would leave a screen
      // waiting on a promise its reader never catches. The server bounds them (ccd's docs verbs, 15 to 30 s, after a
      // read lane's wait of at most 10 s).
      const unlimited: ReadOpts = { timeoutMs: null };
      const read = async <T>(path: string, fields: readonly string[], init: RequestInit): Promise<DocsAnswer<T>> => {
        try {
          return await readDocsEnvelope<T>(await request(path, init, unlimited), fields);
        } catch (err) {
          // `request` folds an unreadable error body to '' and throws ApiError, so an abort mid-body arrives as one.
          if (init.signal?.aborted) throw init.signal.reason;
          return docsAnswerFromError(err);
        }
      };
      // The account gate's refusals of the folder Add door (`{ok: false, error}`, no docs word: `step-up-required`,
      // `auth-off`, `insecure-origin`, `unsupported`) are REJECTED with their `ApiError`, so the Settings section's step-up
      // reads the word; every docs word and every client slot still resolves as the other docs reads do. A 404 `not-found`
      // is `no-docs-route`, as everywhere.
      const readWrite = async <T>(path: string, fields: readonly string[], init: RequestInit): Promise<DocsAnswer<T>> => {
        try {
          return await readDocsEnvelope<T>(await request(path, init, unlimited), fields);
        } catch (err) {
          // The one classifier first: a docs word, a 401, a pre-Docs 404 and a network failure are its slots. What it can only
          // call an unexpected response, and whose body carries the gate's own `error` word, is the account gate's refusal.
          const slot = docsAnswerFromError(err);
          const body: unknown = err instanceof ApiError ? err.body : null;
          if (slot.s === 'unexpected-response' && typeof body === 'object' && body !== null && 'error' in body) throw err;
          return slot;
        }
      };
      // X5 A5.1: the artifact doors' reader. A refusal of the scope read or the mint ({ok: false, error} with one of
      // ARTIFACT_REFUSALS) resolves as refused with its word; a 401 and every other answer is the docs reads' union.
      const artifactRead = async <T>(path: string, fields: readonly string[], init: RequestInit): Promise<ArtifactAnswer<T>> => {
        try {
          return await readDocsEnvelope<T>(await request(path, init, unlimited), fields);
        } catch (err) {
          if (init.signal?.aborted) throw init.signal.reason;
          const word = err instanceof ApiError && err.status !== 401 ? artifactRefusalOf(err.body) : null;
          return word !== null ? { s: 'refused', word } : docsAnswerFromError(err);
        }
      };
      const folders: DocsFolderLoaders = {
        labels: () => read<DocsFoldersLabelsResponse>(docsApi.folders(), ['folders'], { headers: marker }),
        // The ONE caller of the paths URL: Settings' Docs folders section (`docs-ring.test.ts`).
        paths: () => read<DocsFoldersPathsResponse>(docsApi.folderPaths(), ['folders'], { headers: marker }),
        add: (label, path) => readWrite<DocsFolderAddResponse>(docsApi.folderAdd(), ['label'],
          { method: 'POST', headers: { ...marker, 'content-type': 'application/json' }, body: JSON.stringify({ label, path }) }),
        remove: (label) => readWrite<DocsFolderRemoveResponse>(docsApi.folderRemove(label), ['label'], { method: 'DELETE', headers: marker }),
        tree: (label, signal) => read<DocsFolderTreeResponse>(docsApi.folderTree(label), ['tree'], { headers: marker, signal }),
        file: (label, section, path, fp, signal) =>
          read<DocsFolderFileResponse>(docsApi.folderFile(label, section, path, fp), ['contentClass', 'show'], { headers: marker, signal }),
        range: {
          prepare: async (label, section, path, range, signal) => {
            const got = await read<DocsRangePrepareResponse>(
              docsApi.folderRangePrepare(label, section, path, range), ['prepared'], { headers: marker, signal });
            return got.s === 'ok' ? { s: 'ok', value: got.value.prepared } : got;
          },
          frame: async (label, section, path, range, snapshot, offset, length, signal) => {
            const got = await read<DocsRangeFrameResponse>(
              docsApi.folderRangeFrame(label, section, path, range, snapshot, offset, length), ['frame'], { headers: marker, signal });
            return got.s === 'ok' ? { s: 'ok', value: got.value.frame } : got;
          },
        },
      };
      return {
        folders,
        artifacts: {
          list: () => artifactRead<ArtifactListOk>(docsApi.artifacts(), ['available', 'live'], { headers: marker }),
          scope: (project, pin, signal) => artifactRead<ArtifactScopeOk>(docsApi.artifactScope(project, pin), ['files'], { headers: marker, signal }),
          mint: (ask) => artifactRead<ArtifactMintOk>(docsApi.artifactMint(), ['url'], {
            method: 'POST', headers: { ...marker, 'content-type': 'application/json' }, body: JSON.stringify(ask),
          }),
          revoke: (id) => artifactRead<ArtifactRevokeOk>(docsApi.artifactRevoke(id), ['revoked'], { method: 'POST', headers: marker }),
          revokeAll: () => artifactRead<ArtifactRevokeOk>(docsApi.artifactRevokeAll(), ['revoked'], { method: 'POST', headers: marker }),
        },
        settings: {
          read: (signal) => read<DocsSettingsResponse>(docsApi.settings(), ['settings'], { headers: marker, signal }),
          write: (settings) => readWrite<DocsSettingsResponse>(docsApi.settings(), ['settings'], {
            method: 'PUT', headers: { ...marker, 'content-type': 'application/json' }, body: JSON.stringify({ settings }),
          }),
        },
        projects: () => read<DocsProjectsResponse>(docsApi.projects(), ['index'], { headers: marker }),
        tree: (project, ref) =>
          read<DocsTreeResponse>(docsApi.tree(project, ref), ['tree', 'refreshDue'], { headers: marker }),
        file: (project, pin, signal) => {
          if (contentClass(pin.path) === 'raster') throw new Error('wrong-representation');
          return read<DocsFileResponse>(docsApi.file(project, pin), ['contentClass', 'show'], { headers: marker, signal });
        },
        raster: (project, pin, signal) => {
          const declared = declaredRaster(pin.path);
          if (declared === null) throw new Error('wrong-representation');
          return (async () => {
            try {
              return await readDocsRaster(await request(docsApi.file(project, pin), { headers: marker, signal }, unlimited), declared);
            } catch (err) {
              if (signal?.aborted) throw signal.reason;
              return docsAnswerFromError(err);
            }
          })();
        },
        refresh: (project, body) => read<DocsRefreshResponse>(docsApi.refresh(project), ['fetch', 'tree'], {
          method: 'POST',
          headers: { ...marker, 'content-type': 'application/json' },
          body: JSON.stringify({ ref: body.ref, reason: body.reason }),
        }),
        history: (project, ask) => read<DocsHistoryResponse>(docsApi.history(project, ask), ['log'], { headers: marker }),
        // W88: which branches carry one doc path, beside `history` (`DocsWhereLoader`).
        where: (project, section, path) =>
          read<DocsWhereResponse>(docsApi.where(project, section, path), ['where'], { headers: marker }),
        // W96: one programme's list of documents, beside `where` (`DocsProgrammeLoader`). A server with no programme route
        // answers the plain 404, which `read` makes the `no-docs-route` slot; `programmeWordOf` names it for this read.
        programme: (project, slug, ref) =>
          read<DocsProgrammeResponse>(docsApi.programme(project, slug, ref), ['programme'], { headers: marker }),
        // X2 P1.3: the range read's loader (`docs/range/readRange.ts`'s `RangeLoader`), beside `DocsLoaders` and not in it,
        // as `history` is: each call resolves the answer's inner value (`prepared`, `frame`), with the same union.
        range: {
          prepare: async (target, signal) => {
            const got = await read<DocsRangePrepareResponse>(
              docsApi.rangePrepare(target.project, target.pin, target.range), ['prepared'], { headers: marker, signal });
            return got.s === 'ok' ? { s: 'ok', value: got.value.prepared } : got;
          },
          frame: async (target, snapshot, offset, length, signal) => {
            const got = await read<DocsRangeFrameResponse>(
              docsApi.rangeFrame(target.project, target.pin, target.range, snapshot, offset, length), ['frame'],
              { headers: marker, signal });
            return got.s === 'ok' ? { s: 'ok', value: got.value.frame } : got;
          },
        },
      };
    })(),
    /** `GET` of one page's memory (design §6.2): the folder door for a folder target. */
    readPageMemory: (target: PageMemoryTarget): Promise<PageMemoryCall> => pageMemory(pageMemoryPath(target, ''), {}),
    /** `PUT` of one batch (design §6.3). It carries a time limit, which a write has none of by default: a retry sends the same
     *  batch id and the server answers it from its kept answers, so a hung request must end and be tried again, not hold the
     *  one batch in flight for ever. */
    writePageMemory: (target: PageMemoryTarget, batch: PageMemoryBatch): Promise<PageMemoryCall> =>
      pageMemory(pageMemoryPath(target, ''), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(batch) },
        { timeoutMs: READ_TIMEOUT_MS }),
    /** `GET` of one page's revision and epoch, for the focus check (design §5.5). */
    readPageMemoryRevision: (target: PageMemoryTarget): Promise<PageMemoryCall> => pageMemory(pageMemoryPath(target, '/revision'), {}),
    /** `GET` of the Settings card's list, and `POST` of a clear (design §6.2, §6.5). */
    listPageMemory: (): Promise<PageMemoryCall> => pageMemory('/api/docs-page-memory/list', {}),
    clearPageMemory: (form: PageMemoryClear): Promise<PageMemoryCall> => pageMemory('/api/docs-page-memory/clear', postInit(form)),
    /** `POST /api/leases/:lease/operator-retain` (delegation broker wave 5, PR8; PR10's "Keep worktree"): the operator keeps a
     *  worktree for another 7 days. Session-gated when armed; no box token. Body `{}`. */
    operatorRetainLease: (leaseId: string): Promise<DoorAnswer> =>
      doorPost(`/api/leases/${encodeURIComponent(leaseId)}/operator-retain`, {}),
    /** `POST /api/leases/:lease/resolve` (PR8; PR10's "Attach to…" and "Not delegated"): attach to the worktree's OWN parent, or
     *  say it is not delegated work. Session-gated when armed; no box token. Under O5-8 (c) `target` is a lease id. */
    resolveLease: (target: string, body: { action: 'attach'; parent: string } | { action: 'foreign' }): Promise<DoorAnswer> =>
      doorPost(`/api/leases/${encodeURIComponent(target)}/resolve`, body),
    /**
     * The reader lab's door (the reader lab plan of 2026-11-03, Task 9; the reader lab design, section 4). Through
     * `request`, so a 401 raises the one login overlay and every other refusal rejects with its `ApiError`; the lab's run
     * turns the answers into its words (`readerLab/run.ts`). `open` and `read` resolve the parsed body unchecked, which
     * `readerLab/wire.ts` checks; `probe` is the console's own request to the probe, with its session, the cookie
     * check's control.
     */
    readerLab: {
      open: (): Promise<unknown> => postJson<unknown>(READER_LAB_RUNS_PATH),
      read: (nonce: string): Promise<unknown> => getJson<unknown>(readerLabRunPath(nonce)),
      close: (nonce: string): Promise<void> => post(readerLabClosePath(nonce)),
      probe: async (nonce: string): Promise<void> => {
        await request(readerLabProbePath(nonce, 'cookie-console'));
      },
    },
  };
}

export type Api = ReturnType<typeof createApi>;

export const api: Api = createApi();
