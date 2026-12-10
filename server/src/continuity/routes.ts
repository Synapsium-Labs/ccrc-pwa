// The continuity routes (Overlord spec §3.3.11, §11.2, W1a). L4: they own the reply and decide nothing; the record is
// `continuityStore.ts`'s, the sender check is `coord/attribution.ts`'s `attributionVerdict`, the gate every box-token
// lane shares. This file is a lane source of its own for `box-token-census.test.ts`, as `linking/routes.ts` is.
//
// W1a registers the start report, the card door, the note door (the notes piece: a note, the live notes, the handover
// note), the timer doors (the session's three, box-token lanes, and the operator's two, session-gated) and the probe door (the
// probes piece: a session's open round, and its answers). W1's loaded-file report and witness extend this file (Table 11.1e,
// "The hook's reports"), and W1's renewal readings add the daily backstop's two operator doors, beside the timer doors, and
// (PR H) the account holds' two operator doors: the standing holds' read and the clear.
import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { SHAPE_ONLY_MASKER, type SecretMasker } from '../accounts/mask.js';
import type { AttributionRead } from '../coord/openRun.js';
import type { TurnMarkRead } from '../coord/stall.js';
import type { CoordStore } from '../coord/store.js';
import { turnReportAct } from '../coord/turnReportTx.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from '../coord/token.js';
import { refuseRoute } from '../refuse.js';
import { REG_GENERATION_SHAPE, shapeProgramSlug, type ChildMark } from '../../../shared/api.js';
import { CARD_BUDGET_TOKENS, isAnchorForm, type AnchorForm, type Fact } from '../../../shared/continuity-card.js';
import {
  PROBE_ROUND_MAX, RENEWAL_MODES, RENEWAL_MODE_DEFAULT, isNoteKeyKind, isNoteKind, isRenewalMode, noteKeyText, type ContinuityReadDoor,
  type HandoverNote, type HandoverThread, type KeyFact, type NoteKey, type RenewalModeView,
} from '../../../shared/continuity.js';
import {
  TIMER_FIRED_SHOWN_MS, overlordTimerStamp, timerNoteFits, type FiredTimerView, type OverlordTimersRead, type TimerDoor, type TimerOwner, type TimerView,
} from '../../../shared/continuity-timers.js';
import { BACKSTOP_ZONE_MAX, isBackstopHour, isBackstopZone, type BackstopRead } from '../../../shared/renewal-readings.js';
import { ACCOUNT_ID_RE } from '../../../shared/roster.js';
import { timerCapOf } from '../../../shared/fleetRoles.js';
import { ANCHOR_SLOT_LANE, CONTINUITY_LANE, laneArmGate } from '../../../shared/lane-arm.js';
import { CARD_REFUSALS, NOTE_REFUSALS, PROBE_REFUSALS, START_LOADS_REFUSALS } from '../../../shared/refusal.js';
import { laneArmRowViewOf } from '../coord/laneArm.js';
import { shadowSizeLogger, sizeWords } from './shadowSizeLog.js';
import { anchorAnswer, anchorGeneration, renderAnchor, type AnchorGenRow, type AnchorStart } from './anchor.js';
import { CARD_REGISTRY_UNREAD, cardPages, renderCard, snapshotFactsJson, trimCard } from './card.js';
import { gatherCardFacts, sessionRoleRead, type CardFactsDeps, type CardMessagesPort } from './cardFacts.js';
import {
  RENEW_REQUESTS_CURSOR, effectiveGeneration, newestMintedStartOf, sessionLiveGeneration, startByNonce, type TimerRow,
} from './continuityStore.js';
import { renewDoorVerdict, renewalModeOf, type RenewDoorFacts } from './renewNow.js';
import type { NoticeSink } from '../notice.js';
import { designationReadOf, liveGenerationOf } from './liveGeneration.js';
import { callerIncarnation, noteKeyReader } from './noteKeys.js';
import { LEDGER_SESSION_CALLERS, PROBE_ANSWER_MAX_CHARS, READ_LEDGER_WRITTEN, bookOf, gradeAnswers, ledgerFactsOf, maskedQuestion, noRoundAnswer, probePages, type LastRead, type NoRoundFacts, type ReadLedgerCount } from './probeDoor.js';
import { roundsOf } from './probeSchedule.js';
import { roundVerdict } from './probes.js';
import { REPORT_ID_RE, startLoadsOf } from './startLoads.js';
import { sandboxSettle, sandboxVerdict, settleEvidenceStands, type ExpectedSurface, type WorkspaceFact } from './sandboxCheck.js';
import { holdOfStart } from './renewalReadings.js';
import type { DesignationRead, SettleFact } from '../../../shared/overlord-designation.js';
import {
  NOTE_LIST_LIMIT, handoverAsked, handoverVerdict, noteKeyFact, noteListBytes, notesPage, noteVerdict, revisedNoteFact, type NoteInput,
  type NoteVerdictRefusal, type RevisedFact,
} from './notes.js';
import { timerBodyVerdict, timerCancelVerdict, timerRestoreFact, timerSetVerdict, type SetFacts } from './timers.js';
import { OVERLORD_IDENTITY, identityOf as generationIdentityOf } from '../roleOf.js';
import { OVERLORD_PROFILE } from '../coord/otherLanes.js';
import type { Entropy } from '../time/ports.js';
import { NONCE_SHA256_SHAPE, claimWhyText } from '../../../shared/continuity-door.js';
import { actKeyClaimVerdict } from './actKey.js';
import { actKeyByNonce, issueActKey, noteRefusedClaim } from './actKeyStore.js';
import type { GateClaim, GateRun } from '../coord/overlordGateRun.js';
import type { ReplyRecordInput, ReplyRecorded, StoreRead, StoreWrite } from '../operatorModel/store.js';
import { replyTargetVerdict } from '../operatorModel/replies.js';
import type { MessageState } from '../../../shared/operatorMessages.js';
import { hookReportOf } from './hookReports.js';
import { insertHookReport } from './hookReportStore.js';

/** The report door's port into the private store (C11), declared by its consumer: the composition root builds it from the
 *  store's `messageSessionOf`, `messageStateOf` and `moveMessage(id, 'pick-up', 'hook', at)`. No C3 file imports the store
 *  itself. `stateOf` is asked only after a refused move, to tell a repeat pick-up from a real refusal. */
export interface MessagePickUp {
  sessionOf(id: number): StoreRead<{ readonly sessionId: string } | 'absent'>;
  stateOf(id: number): StoreRead<MessageState | 'absent'>;
  pickUp(id: number, at: number): StoreWrite<{ readonly changed: boolean }>;
}

/** The report door's `reply` port into the private store (C11; Overlord W1 chat, PR B), declared by its consumer: the composition
 *  root builds it from the designation's read, the egress masker, the store's `recordReply` and the responses store's
 *  `insertReplyResponse` over `coord.db`. `respond` runs only after `record` committed (the two files share no transaction); a
 *  throw from it is the arm's to catch, and the boot arm inserts the row a failure left out. */
export interface ReplyRecord {
  designation(): DesignationRead;
  mask(text: string): string;
  record(r: ReplyRecordInput): StoreWrite<ReplyRecorded>;
  respond(replyId: number, at: number): { readonly inserted: boolean };
}

/** The settle step's port into the designation (C5; W1 sandbox PR B, Task 9), declared by its consumer. The composition root
 *  builds it from the store's `designationRead`, `goLive` and `failPending` and the designation's one drain
 *  (`coord/overlordRoutes.ts#drainOwedStops`: markers off, the set and `profiledigest` cleared, then the stop), on the
 *  coordination serialiser, so a settle never interleaves with a designate or a retire. */
export interface SandboxSettlePort {
  serial<T>(fn: () => Promise<T>): Promise<T>;
  /** The Overlord's expected surface: `expectedSurfaceOf('overlord')` with the release's own lists (a test's isolated ones). */
  expected(): ExpectedSurface | null;
  read(): DesignationRead;
  /** The pending attempt becomes the binding; `ok: false` names why (the authority journal refused it, a row it cannot read).
   *  `previous` is the old body a rebind's go-live unbound (designation B), which the settle drains next. `failed: 'consent-off'`:
   *  a lane attempt the go-live ended instead, its stop owed (auto-start PR 3, D-9342), which the settle drains next. */
  goLive(sessionId: string, generation: string, at: number):
    { readonly ok: boolean; readonly detail?: string; readonly previous?: string | null; readonly failed?: 'consent-off' };
  /** The pending attempt ends `overlord-sandbox-unmet`, its stop owed; `changed` is false when it was no longer pending. `hold`,
   *  when given, is written by the one hold writer in the failure's own transaction, and `held` answers it. */
  failPending(sessionId: string, at: number, hold?: { readonly lane: string; readonly startId: number }):
    { readonly ok: boolean; readonly changed?: boolean; readonly held?: { readonly ok: boolean; readonly changed?: boolean } };
  /** The account the session runs on, the registry's measured wrapper (the lane a generation is minted with), or null when the
   *  registry did not measure it. Absent (a test, an older wiring): the failed start's account is unknown and holds nothing. */
  laneOf?(sessionId: string): Promise<string | null>;
  /** Stops the failed body (the designation's one drain). `unrecorded` when no row owes the stop (the failure could not be
   *  recorded), so the drain logs it as the residual it is and never claims a stop debt (review 3346 F1). It can throw when
   *  the stop-done write after the stop fails (a busy database): the settle then answers `threw`, and the body is already
   *  stopped by then (review 3366 F8). */
  drain(sessionId: string, unrecorded: boolean): Promise<void>;
  /** The session's registry project, measured or not (`registry.ts#measuredProjectOf`). */
  workspaceOf(sessionId: string): Promise<WorkspaceFact>;
  /** Told what each settle did, once it is done; absent in production. A test's completion signal (review 3325 F6). */
  settled?(outcome: SettleOutcome): void;
}

/** What one settle did (review 3325 F6, review 3346 F1 and F2): the act it decided, `none` included, so a negative is seen
 *  evaluated. `none` is the decider's (a stale start, another session or generation, no pending designate); `no-report` a
 *  newest start with no stored report; `stale` evidence that changed during the registry read; `unread` a designation or
 *  newest start that could not be read, before or after that read (review 3366 F5); `refused` a go-live the store refused. A failed check is `fail-pending` (recorded,
 *  its owed stop drained), `fail-refused` or `fail-threw` (the record was refused or threw: the body is stopped through the
 *  drain as unrecorded, no stop owed), or `fail-noop` (no longer pending: nothing stopped). `threw` a step that threw.
 *  `consent-off` a lane attempt that held its check but found the start consent no longer `on` at go-live (auto-start PR 3,
 *  D-9342): ended in the go-live's own transaction, its owed stop drained. */
export interface SettleOutcome {
  readonly sessionId: string;
  readonly startId: number;
  readonly act: 'none' | 'no-report' | 'stale' | 'go-live' | 'fail-pending' | 'fail-refused' | 'fail-threw' | 'fail-noop' | 'unread'
    | 'refused' | 'threw' | 'consent-off';
}

export interface ContinuityRouteDeps {
  /** The settle step (W1 sandbox PR B): absent on a server without the designation store, where a loads report only records. */
  settle?: SandboxSettlePort;
  /** The coordination store, or undefined on a server without one (a test, a script): the report answers `unavailable`. */
  coord: CoordStore | undefined;
  /** The box token, read at request time as every lane reads it; null is a server never given one (refuses every call). */
  mailToken: () => string | BoxTokenHolder | null;
  /** The box-token lanes' sender check (`attributionVerdict` over the registry). */
  attribute: (id: string, uuid: string) => Promise<AttributionRead>;
  /** The server's wall clock (`deps.time.clock.wall`): `receivedAt`, what every reader ages a start from (§11.5). */
  wall: () => number;
  /** The server's entropy (`deps.time.entropy`): the act key the claim door mints, 32 bytes as hex. Absent on a server built
   *  without one (a test of another door): the claim door answers `unavailable`, as for an absent store. */
  entropy?: Pick<Entropy, 'hex'>;
  /** The report door's `picked-up` port. Absent (a server built without the private store, a test of another door): that kind
   *  answers `unavailable`; every other kind is the table's. */
  pickUp?: MessagePickUp;
  /** The report door's `reply` port (Overlord W1 chat, PR B). Absent (a server built without the private store, a test of another
   *  door): that kind answers `unavailable`. */
  replies?: ReplyRecord;
  /** The timer read's sender check: `attributionVerdict` over the registry, on the query's `byUuid`. */
  attributeReader: (id: string, uuid: string) => Promise<AttributionRead>;
  /** THE ONE GATE (Overlord W1 gates B, §11.2; `coord/overlordGateRun.ts`): the six start doors and the card's recording page
   *  ask it with their own row's key, after their token and shape checks and before any store access, and stop on `refused`.
   *  It runs the same attribution the doors ran before; a session that is not the Overlord is answered `hook` and served as
   *  before. Absent (a server built without it, a test of another door): every start door answers `unavailable`, as for an
   *  absent store (slug gate-dep-optional-fails-closed). */
  gate?: (req: FastifyRequest, reply: FastifyReply, key: string, claim: GateClaim) => Promise<GateRun>;
  /** The turn-end arm's marker read (collaboration section 2, D-9421): `readTurnMarkMeasured` over the box's IO and the registry
   *  dir, composed in `server.ts`. Optional: absent (a server built without it, a test of another door) it answers
   *  `{ ok: false, reason: 'unmeasured' }`, so the verdict is the quiet `unmeasured`, never a send. */
  turnMark?: (id: string, uuid: string) => Promise<TurnMarkRead>;
  /** The card's registry reads (`gatherCardFacts`' ports other than the store); the timer set door's role read reuses them. */
  cardRegistry: Omit<CardFactsDeps, 'coord'>;
  /** The private store's text-free reads, resolved per request: a `miss` note's key, and the Overlord card's unsettled list (the
   *  gatherer's port, `CardMessagesPort`, overlord-v1). Absent, or null while the store is not open: a `message` key then reads
   *  `unmeasured` and the door refuses `unmeasured`, and the Overlord's list reads unmeasured. */
  operatorModel?: () => (CardMessagesPort & Partial<ReadLedgerCount>) | null | undefined;
  /** The setter's stamp: `incarnationOf`'s two agreeing reads of `$REG/<id>.generation`. NOT `cardRegistry.incarnation`, its
   *  single read (slug setter-stamp-is-a-double-read): the stamp keys a timer whose mismatch later cancels it, irreversibly,
   *  so a file that changes between the reads answers `unmeasured` and the set refuses `timer-unmeasured`, where the card's
   *  read only keys a declared-intent lookup that degrades to an unmeasured line. Legitimately different by safety direction. */
  setterStamp: (id: string) => Promise<{ kind: 'measured'; incarnation: string } | { kind: 'unmeasured'; reason: string }>;
  /** The egress masker (`deps.masker`): the card is masked once, whole, before it is hashed and paged. Absent, the shapes. */
  masker?: SecretMasker;
  /** How many conversations' partly served cards the door remembers (`CARD_MEMO_MAX` when absent; a test sets a small one). */
  cardMemoMax?: number;
  /** The continuity row's gate (`laneArmGate`), unless a test opens it to drive a live walk, as the generations lane's. */
  continuityGate?: (lane: typeof CONTINUITY_LANE) => string | null;
  /** Who the operator's doors record as the actor: the signed-in device, or `flag-off` while sign-in is dark. Absent: `flag-off`. */
  operatorActor?: (req: FastifyRequest) => string;
  /** The feed's notice sink (`noticeSink`): a Settings change is a record-only row naming the actor. Absent: no row. */
  notice?: NoticeSink;
  /** The restore generation (authority journal C's `restoreGeneration()`), stamped on every timer set and read for the role's
   *  fired list (Overlord W1, question 5). A port this file declares; absent, or throwing, it reads unmeasured. */
  restoreGeneration?: () => { readonly kind: 'measured'; readonly n: number } | { readonly kind: 'unmeasured' };
}

/** The identity pair's grammar, the linking read's and the Linear proxy's: `SESSION_ID_RE`'s, so an id the timer doors
 *  store always fits a timer mail (review 2038 F4). */
const IDENTITY_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SOURCE_MAX = 32;
const MODEL_MAX = 128;

const TOKEN_DETAIL = {
  legacy: `no box token presented: this lane takes the box token (${MAIL_TOKEN_HEADER}) and nothing else`,
  bad: 'wrong box token',
  unconfigured: 'no box token is configured on this server: this lane fails shut, it does not fail open',
} as const;

const isSafeNat = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** A card page's number in the query, and a card hash (a sha256 in hex). */
const PAGE_RE = /^[1-9][0-9]{0,5}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
/** The page `part=anchor` asks for: one no older server serves (its pages start at 1), so it refuses the anchor's read
 *  before it reads, stores or records anything (fix round 1, F1). */
const ANCHOR_PAGE = '0';
/** At most this many conversations' partly served cards are remembered (the door's memo, below). */
const CARD_MEMO_MAX = 512;
const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');

const isPosInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
/** A note's key as the body carries it, or null when it is not one. */
function noteKeyOf(v: unknown): NoteKey | null {
  if (typeof v !== 'object' || v === null) return null;
  const k = v as Record<string, unknown>;
  if (!isNoteKeyKind(k['kind'])) return null;
  if (k['kind'] === 'programme') {
    // The one programme slug grammar (`shapeProgramSlug`), held exactly: a slug it would trim is not this slug.
    const shaped = typeof k['slug'] === 'string' ? shapeProgramSlug(k['slug']) : null;
    return shaped !== null && shaped.ok && shaped.slug === k['slug'] ? { kind: 'programme', slug: shaped.slug } : null;
  }
  return isPosInt(k['id']) ? { kind: k['kind'], id: k['id'] } : null;
}
/** Each note refusal's detail: what the caller can do about it. */
const NOTE_DETAIL: Readonly<Record<NoteVerdictRefusal, string>> = {
  [NOTE_REFUSALS.keyUnknown]: "the key names no live programme, open item or non-terminal run of yours, or the note it revises is not a live note of yours",
  [NOTE_REFUSALS.cap]: 'you hold the cap of live notes: close or revise one first',
  [NOTE_REFUSALS.tooLong]: 'a field is over its length cap',
  [NOTE_REFUSALS.referenceUnknown]: 'a thread names no live programme, open item or non-terminal run of yours',
  [NOTE_REFUSALS.notAsked]: 'no handover was asked: your generation is not checkpointed',
  unmeasured: 'could not check: a row it needs could not be read; try again',
  'bad-request': 'a thread names its next act (next is not blank), a miss is keyed to a message and only a miss is, and a close names the note it closes in revises',
};
/** A round's id, as the lane mints it, and a question's id inside its round. */
const ROUND_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const QID_RE = /^p[1-9]$/;
/** A list query's positive whole number (`before`, `limit`). */
const QUERY_NAT_RE = /^[1-9][0-9]{0,15}$/;
/** The handover door's body limit: a handover at every field cap, in four-byte or escaped text, parses, so the decider
 *  refuses it `note-too-long` (`HANDOVER_MAX_BYTES`) rather than the parser answering 413 (review 2039, F3). The box
 *  token is checked before the body is read. */
const HANDOVER_BODY_LIMIT_BYTES = 4 * 1024 * 1024;
/** A timer's id in a path: a positive decimal integer with no leading zero. */
const TIMER_ID_RE = /^[1-9][0-9]{0,15}$/;
/** The detail of a caller or a path that names the Overlord's identity word: a reserved id, never a session's (question 4). */
const RESERVED_ID = 'overlord is the Overlord\'s identity word, reserved: no session has that id';
/** The hourly rate's window (`TIMER_SETS_PER_HOUR`). */
const RATE_WINDOW_MS = 3_600_000;
const timerIdOf = (raw: unknown): number | null =>
  typeof raw === 'string' && TIMER_ID_RE.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null;
/** One pending timer as the doors answer it; the one answer hook masks it on the way out (`MASKED_GET_ROUTES`). */
const timerView = (t: TimerRow): TimerView =>
  ({ id: t.id, setAt: t.setAt, dueAt: t.dueAt, note: t.note, runId: t.runId, programme: t.programme, untrusted: true });

/** The cancel's one write, by `actor` with `reason`, in the timer doors' failure contract (review 2052 F1): a row the lane
 *  moved between the read and the write is `timer-not-pending`, and a statement that throws is `write-failed` (503), never
 *  a 500 out of the handler. */
function cancelOf(coord: CoordStore, id: number, actor: 'setter-cancel' | 'operator-cancel', reason: 'setter' | 'operator', at: number):
  'ok' | 'timer-not-pending' | 'write-failed' {
  try {
    return coord.cancelTimer(id, actor, reason, at).changed ? 'ok' : 'timer-not-pending';
  } catch {
    return 'write-failed';
  }
}

/** The set door's bound key, measured once (slug bound-key-must-be-live): a run is the caller's own when it is among its
 *  open bindings, claimed or worked (`bindingsOf`), and a programme when it coordinates it and the plan has not ended. A
 *  binding read that fails or throws is `unmeasured`, never `not-own`: a box fault never reads as "not yours". */
function bindingOf(coord: CoordStore, id: string, uuid: string, bound: { runId: number | null; programme: string | null }): SetFacts['binding'] {
  try {
    if (bound.runId !== null) {
      const b = coord.bindingsOf(id);
      const claimed = b.claimant(); const worked = b.worker();
      if (!claimed.ok || !worked.ok) return 'unmeasured';
      return [...claimed.siblings, ...worked.siblings].some((r) => r.id === bound.runId) ? 'own' : 'not-own';
    }
    if (bound.programme !== null) return coord.claimsProgramme(id, bound.programme, uuid) && coord.programmeLive(bound.programme) ? 'own' : 'not-own';
    return 'none';
  } catch {
    return 'unmeasured';
  }
}

export function registerContinuityRoutes(app: FastifyInstance, deps: ContinuityRouteDeps): void {
  const gate = deps.gate ?? (async (_req: FastifyRequest, reply: FastifyReply): Promise<GateRun> => {
    await refuseRoute(reply, 'unavailable', { detail: 'this server has no Overlord gate' });
    return { kind: 'refused' };
  });
  // THE MEMO OF SERVED PAGES (slug card-read-is-the-last-page): which pages of one card hash this door served to one
  // conversation. A full read is recorded only when every page of that hash was served to it; a different hash starts
  // over. Bookkeeping, never a decision's durable state: a restart forgets a card half read, so every answer says whether
  // it `recorded` the read, and `ccrc-api card` tells a caller whose last page recorded nothing to read the card again.
  // A write that failed puts the memo back, so a retry of that page records it. Bounded, the oldest conversation dropped
  // first. A new start of a conversation forgets its partly served card (the start door, below; review 2027 N4): a resumed
  // conversation keeps its uuid, and pages served to its previous generation are no read of the new one's card. So each memo
  // carries the start it belongs to (`starts`, a stamp per conversation that every fresh start raises; review 2087 F3), and a
  // page whose request began before the conversation's latest start is served but joins no memo: a request of the old
  // generation still in flight when the new one starts cannot complete the new one's read. A stamp dropped by the bound
  // reads as no start, which only ever starts a memo over (a read asked again), never completes one.
  type Memo = { hash: string; start: number; pages: Set<number> };
  const memoKey = (sessionId: string, uuid: string): string => `${sessionId}\n${uuid}`;
  const served = new Map<string, Memo>();
  const remember = (key: string, memo: Memo): void => {
    served.set(key, memo);
    if (served.size > (deps.cardMemoMax ?? CARD_MEMO_MAX)) served.delete(served.keys().next().value!);
  };
  const starts = new Map<string, number>();
  let startSeq = 0;
  const startOf = (key: string): number => starts.get(key) ?? 0;
  const noteStart = (key: string): void => {
    starts.delete(key);
    starts.set(key, startSeq += 1);
    if (starts.size > (deps.cardMemoMax ?? CARD_MEMO_MAX)) starts.delete(starts.keys().next().value!);
    served.delete(key);
  };

  /**
   * `POST /api/sessions/:id/start`: the hook reports one SessionStart of a session that is not a child (its source, the
   * conversation's uuid, the model, the row's incarnation). A box-token machine lane, an `auth/gate.ts` EXEMPT entry:
   * the token first (never the cookie), then the path's session is the sender (`not-owner`), then the body's shape (cheap,
   * so a malformed report never costs a registry read), then the registry's attribution of the SENDER, `fromUuid`
   * (`stale-uuid` for a uuid the registry has not followed yet, which the hook keeps and resends), then the one writer,
   * which records `startedUuid`, the reported conversation's uuid, or `fromUuid` when the body has none. `202 { ok, id,
   * fresh }`; a resend of a recorded report is `fresh: false`.
   */
  app.post('/api/sessions/:id/start', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/start');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    if (b['fromId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'fromId must be the session the path names' });
    const uuid = b['fromUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) {
      return refuseRoute(reply, 'bad-request', { detail: 'fromId and fromUuid' });
    }
    const { reportId, source, reportedAt } = b;
    const model = b['model'] ?? null;
    const rowIncarnation = b['rowIncarnation'] ?? null;
    if (typeof reportId !== 'string' || !REPORT_ID_RE.test(reportId)) return refuseRoute(reply, 'bad-request', { detail: 'reportId' });
    if (typeof source !== 'string' || source.length === 0 || source.length > SOURCE_MAX) return refuseRoute(reply, 'bad-request', { detail: 'source' });
    if (!isSafeNat(reportedAt)) return refuseRoute(reply, 'bad-request', { detail: 'reportedAt' });
    if (model !== null && (typeof model !== 'string' || model.length > MODEL_MAX)) return refuseRoute(reply, 'bad-request', { detail: 'model' });
    if (rowIncarnation !== null && (typeof rowIncarnation !== 'string' || !REG_GENERATION_SHAPE.test(rowIncarnation))) return refuseRoute(reply, 'bad-request', { detail: 'rowIncarnation' });
    // The reported conversation's uuid is DATA (review 1911, F4): a resend carries the uuid it was spooled under here and
    // the sender's current one in `fromUuid`, which alone is attributed. Absent or null (an older hook), it is `fromUuid`.
    const startedUuid = b['startedUuid'] ?? uuid;
    if (typeof startedUuid !== 'string' || !IDENTITY_RE.test(startedUuid)) return refuseRoute(reply, 'bad-request', { detail: 'startedUuid' });
    // The launch nonce's sha256 the spawn bound (the door process, Overlord W1): absent or null (an older hook, a start no spawn
    // bound) is stored null and binds no nonce; any other value must be the shape.
    const doorNonceSha256 = b['doorNonceSha256'] ?? null;
    if (doorNonceSha256 !== null && (typeof doorNonceSha256 !== 'string' || !NONCE_SHA256_SHAPE.test(doorNonceSha256))) {
      return refuseRoute(reply, 'bad-request', { detail: 'doorNonceSha256' });
    }
    const attributed = await deps.attribute(id, uuid);
    if (!attributed.ok) return refuseRoute(reply, attributed.error, { detail: attributed.detail });

    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const r = coord.insertStart({ sessionId: id, reportId, uuid: startedUuid, source, model, rowIncarnation, reportedAt, receivedAt: deps.wall(),
      doorNonceSha256 });
    if (!r.ok) return refuseRoute(reply, 'write-failed', { detail: 'continuity_starts could not be written' });
    if (r.fresh) noteStart(memoKey(id, startedUuid));
    return reply.code(202).send({ ok: true, id: r.id, fresh: r.fresh });
  });

  /**
   * `POST /api/sessions/:id/start/loads` (Overlord W1 sandbox, Task 5; spec §3.6 H4, Table 11.1e): the hook reports what a
   * `startup` or `resume` start of a surfaced session loaded. A box-token machine lane, an `auth/gate.ts` EXEMPT entry, as
   * the start report is: the token first, then the path's session is the sender (`not-owner`), then `startLoadsOf`, the
   * body's one narrowing (`bad-request` naming the field), then the registry's attribution of `fromUuid`, then the one
   * writer, which finds the start the `reportId` names for that session (`unknown-start`, 404, which the hook keeps and
   * resends) and keeps the first body; a resend of the same body, or a different one (which sets `conflicted`), answers
   * `fresh: false`. `202 { ok, startId, fresh }`. The door decides nothing: no verdict is stored (PR B computes it on read).
   */
  app.post('/api/sessions/:id/start/loads', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/start/loads');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    if (b['fromId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'fromId must be the session the path names' });
    const uuid = b['fromUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) {
      return refuseRoute(reply, 'bad-request', { detail: 'fromId and fromUuid' });
    }
    const v = startLoadsOf(b);
    if (!v.ok) return refuseRoute(reply, 'bad-request', { detail: v.field });
    const attributed = await deps.attribute(id, uuid);
    if (!attributed.ok) return refuseRoute(reply, attributed.error, { detail: attributed.detail });
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const r = coord.insertStartLoads(id, v.report, deps.wall());
    if (!r.ok && r.kind === 'unknown-start') {
      return refuseRoute(reply, START_LOADS_REFUSALS.unknownStart, { detail: 'no start of this session carries that reportId yet' });
    }
    if (!r.ok) return refuseRoute(reply, 'write-failed', { detail: 'continuity_start_loads could not be written' });
    // THE SETTLE STEP (Task 9): after the write, on every accepted body. It runs after the answer, on the serialiser, so the
    // hook's send budget never waits on the stop; it decides nothing here: `sandboxVerdict` and `sandboxSettle` do. A 202
    // clears the hook's spool, so nothing resends an answered report (review 3325 F2): a settle lost after the answer (a
    // restart, a throw, a refused go-live) leaves the attempt pending until designation B's deadline sweep re-runs `settleLoads`
    // from the stored report (`settleFactOf`, `pendingDeadlineOf`; ruled in fix round 1).
    if (deps.settle !== undefined) void settleLoads(deps.settle, coord, id, r.startId, deps.wall);
    return reply.code(202).send({ ok: true, startId: r.startId, fresh: r.fresh });
  });

  /**
   * `POST /api/sessions/:id/act-key` (Overlord W1 door process A1; spec §3.3.11 H12 "The fence", §3.6 H1): the door process's
   * one claim. A box-token machine lane, an `auth/gate.ts` EXEMPT entry, as the start report is: the token first, then the
   * path's session is the sender (`not-owner`), then the body's shape (`fromUuid`, and `nonce`, 64 lowercase hex: 400
   * `bad-request` with no echo of the value), then the registry's attribution of `fromUuid`, then the facts, each read once in
   * one synchronous stretch (`actKeyByNonce`, `newestMintedStartOf`, `startByNonce`), then `actKeyClaimVerdict`. On `issue` it mints
   * the key (`entropy.hex(32)`), stores only its sha256 through `issueActKey`, and answers `200 { ok, generation, key }` only on
   * `{ ok: true }`: a refused insert (two claims racing) answers `stale-generation` (`nonce-spent`), never a key. A refusal is
   * 409 `stale-generation` or `renewing`, or 502 `unmeasured`, its why in `detail`; a spent nonce raises `claimsRefused` on the row only when its generation is this session's. THE
   * NONCE AND THE KEY ARE SECRETS: no line this door logs names either, only the session, the start and the why.
   */
  app.post('/api/sessions/:id/act-key', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/act-key');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    if (b['fromId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'fromId must be the session the path names' });
    const uuid = b['fromUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) {
      return refuseRoute(reply, 'bad-request', { detail: 'fromId and fromUuid' });
    }
    const nonce = b['nonce'];
    if (typeof nonce !== 'string' || !NONCE_SHA256_SHAPE.test(nonce)) return refuseRoute(reply, 'bad-request', { detail: 'nonce: 64 lowercase hex' });
    const attributed = await deps.attribute(id, uuid);
    if (!attributed.ok) return refuseRoute(reply, attributed.error, { detail: attributed.detail });
    const coord = deps.coord;
    const entropy = deps.entropy;
    if (coord === undefined || entropy === undefined) return refuseRoute(reply, 'unavailable');
    const presented = sha256(nonce);
    const v = actKeyClaimVerdict({
      presented, spent: actKeyByNonce(coord.db, presented), newest: newestMintedStartOf(coord.db, id), matching: startByNonce(coord.db, id, presented),
    });
    const refused = (error: 'renewing' | 'stale-generation' | 'unmeasured', why: Parameters<typeof claimWhyText>[0]): FastifyReply => {
      if (why === 'nonce-spent') noteRefusedClaim(coord.db, presented, id, deps.wall());
      console.warn(`ccrc-server: act-key: the claim of ${id} refused ${error} (${why})`);
      return refuseRoute(reply, error, { detail: `${why}: ${claimWhyText(why)}` });
    };
    if (v.kind === 'refuse') return refused(v.error, v.why);
    const key = entropy.hex(32);
    const issued = issueActKey(coord.db, { generationId: v.generationId, nonceSha256: presented, keySha256: sha256(key), issuedAt: deps.wall() });
    if (!issued.ok) return issued.error === 'refused' ? refused('stale-generation', 'nonce-spent')
      : refuseRoute(reply, 'write-failed', { detail: 'continuity_act_keys could not be written' });
    console.warn(`ccrc-server: act-key: issued to ${id} for generation ${v.n}`);
    return reply.code(200).send({ ok: true, generation: v.n, key });
  });

  /**
   * `POST /api/sessions/:id/report` (Overlord W1 door process B1; spec §3.6 H1, Table 11.1e "The hook's reports"): the session
   * hook's one door, one kind a body. A box-token machine lane, an `auth/gate.ts` EXEMPT entry, modelled on the act-key door:
   * the token first, then the path's session is the sender (`not-owner`), then `fromUuid`'s shape and `hookReportOf` (400
   * `bad-request`, the field in `detail`), then the registry's attribution of `fromUuid`. A `picked-up` report asks the port
   * who owns the message (`absent` 404 `unknown-message`, another session's 403 `not-owner`, unmeasured 502) and then moves it,
   * answering 200 `{ ok, changed }`: a message already past picked up is `changed: false`, never a refusal. A `reply` report
   * (Overlord W1 chat, PR B) is the designated session's at its current term only (403 `not-the-overlord`, an unreadable
   * designation 502 `unmeasured`), masked, recorded once by `recordReply` (a resend is `replay: true`; the same entry with other
   * text 409 `conflict`; a store refusal its own word), then its response row; 200 `{ ok, replyId, replay }`, even when the
   * response row could not be written (the boot pass inserts it). A `turn-end` (collaboration section 2) runs the turn report's
   * verdict over one transaction (`turnReportAct`) and answers 200 `{ ok, verdict }`, the verdict's word only (`send`, `shadow`, or
   * the quiet reason); it stores no report row, and a failed act is 502 `unmeasured`. Every other kind is
   * one `insertHookReport` row, 200 `{ ok, id }`. A failed write is 502 `unmeasured`. The witness key is a call digest of a
   * tool's input, so no line this door logs names one, and a reply is the Overlord's words, so no line names its text.
   */
  app.post('/api/sessions/:id/report', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/report');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    if (b['fromId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'fromId must be the session the path names' });
    const uuid = b['fromUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) {
      return refuseRoute(reply, 'bad-request', { detail: 'fromId and fromUuid' });
    }
    const v = hookReportOf(b);
    if (!v.ok) return refuseRoute(reply, 'bad-request', { detail: v.field });
    const attributed = await deps.attribute(id, uuid);
    if (!attributed.ok) return refuseRoute(reply, attributed.error, { detail: attributed.detail });
    const report = v.report;
    if (report.kind === 'picked-up') {
      const port = deps.pickUp;
      if (port === undefined) return refuseRoute(reply, 'unavailable');
      const owner = port.sessionOf(report.messageId);
      if (owner.kind !== 'measured') return refuseRoute(reply, 'unmeasured', { detail: 'the private store could not say whose message that is' });
      if (owner.value === 'absent') return refuseRoute(reply, 'unknown-message', { detail: 'no operator message on record has that id' });
      if (owner.value.sessionId !== id) return refuseRoute(reply, 'not-owner', { detail: 'that message is not this session\'s' });
      const moved = port.pickUp(report.messageId, deps.wall());
      if (!moved.ok) {
        // The move table has no pick-up from `picked-up` (`MESSAGE_MOVES`), so the store refuses a repeat report of a message
        // the hook already reported: that is the contract's 200 `changed:false`, not a failure (review 2870 F5).
        const now = moved.error === 'refused' ? port.stateOf(report.messageId) : null;
        if (now?.kind === 'measured' && now.value === 'picked-up') return reply.code(200).send({ ok: true, changed: false });
        return refuseRoute(reply, 'unmeasured', { detail: 'the message could not be moved to picked up' });
      }
      return reply.code(200).send({ ok: true, changed: moved.value.changed });
    }
    if (report.kind === 'reply') {
      // The Overlord's reply (Overlord W1 chat, PR B; slug `a-reply-is-a-turns-text`): the designated session at the current
      // term only (`replyTargetVerdict`), masked on the way in (§9.4 rule 4), recorded by the private store's one reply writer,
      // then its response row in coord.db after that commit. No answer, detail or log line here names the text.
      const port = deps.replies;
      if (port === undefined) return refuseRoute(reply, 'unavailable');
      const target = replyTargetVerdict(port.designation(), id);
      if (target.kind === 'refuse') return refuseRoute(reply, target.word, { detail: target.detail });
      const recorded = port.record({ at: deps.wall(), turnAt: report.turnAt, sessionId: id, term: target.term, entryUuid: report.entryUuid,
        text: port.mask(report.text), answers: report.answers, answersCut: report.answersCut, opener: report.opener, carries: report.carries,
        droppedBefore: report.droppedBefore });
      if (!recorded.ok) {
        console.warn(`ccrc-server: reply report: ${id}'s reply was not recorded (${recorded.error})`);
        return refuseRoute(reply, recorded.error === 'refused' ? 'conflict' : recorded.error, { detail: 'the reply could not be recorded' });
      }
      try { port.respond(recorded.value.id, recorded.value.at); } catch (e) {
        console.warn(`ccrc-server: reply report: reply ${recorded.value.id}'s response row was not written (${e instanceof Error ? e.message : String(e)}); the boot pass inserts it`);
      }
      return reply.code(200).send({ ok: true, replyId: recorded.value.id, replay: recorded.value.replay });
    }
    const coord = deps.coord;
    if (report.kind === 'turn-end') {
      // A child's turn end (collaboration section 2, design 2026-12-01 §2.2, §2.5): read the registry mark and the turn marker,
      // run the verdict and its act in one transaction, then (shadow only, once recorded) write the feed line. The report is
      // never stored; no answer, detail, feed line or log line below names its text.
      if (coord === undefined) return refuseRoute(reply, 'unavailable');
      let childMark: ChildMark;
      try {
        const m = await deps.cardRegistry.childMark(id);
        childMark = m === CARD_REGISTRY_UNREAD ? { kind: 'unreadable' } : m;
      } catch { childMark = { kind: 'unreadable' }; }
      let marker: TurnMarkRead;
      try { marker = deps.turnMark === undefined ? { ok: false, reason: 'unmeasured' } : await deps.turnMark(id, uuid); }
      catch { marker = { ok: false, reason: 'unmeasured' }; }
      const masker = deps.masker ?? SHAPE_ONLY_MASKER;
      let acted: ReturnType<typeof turnReportAct>;
      try { acted = turnReportAct(coord, { report, workerId: id, mark: childMark, marker, at: deps.wall() }, (t) => masker.maskText(t)); } catch (e) {
        // The error's code or name only, never its message: a masker or a write that fails may echo the reply it was given.
        const code = e instanceof Error ? (e as { code?: unknown }).code : undefined;
        const why = typeof code === 'string' ? code : e instanceof Error ? e.name : typeof e;
        console.warn(`ccrc-server: turn report: ${id}'s turn end was not acted on (${why})`);
        return refuseRoute(reply, 'unmeasured', { detail: 'the turn report could not be acted on' });
      }
      if (acted.verdict.act === 'shadow' && acted.observation?.recorded === true && acted.runId !== null) {
        deps.notice?.({ kind: 'coord', sessionId: id, title: 'turn report (shadow)', runId: acted.runId,
          body: `would have sent a turn report for run #${acted.runId} from ${id} to ${acted.coordinatorId ?? 'no coordinator'}` },
        'record-only', { dedupeKey: `turn-report-shadow:${acted.runId}:${report.stopAt}`, degraded: 'turn report shadow line written, feed archive degraded' });
      }
      return reply.code(200).send({ ok: true, verdict: acted.verdict.act === 'quiet' ? acted.verdict.why : acted.verdict.act });
    }
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const stored = insertHookReport(coord.db, id, report, deps.wall());
    if (!stored.ok) return refuseRoute(reply, 'unmeasured', { detail: 'continuity_hook_reports could not be written' });
    return reply.code(200).send({ ok: true, id: stored.value.id });
  });

  /** A card or notes read served: the probe door marks an answer after it `open` (closed-book, Review Focus 3). A stamp that
   *  could not be written leaves the answer `unmeasured`, which claims nothing, so the read is served and the miss logged. */
  const stampRead = (coord: CoordStore, id: string, door: ContinuityReadDoor): void => {
    if (!coord.stampContinuityRead(id, door, deps.wall()).ok) console.warn(`ccrc-server: continuity: the ${door} read of ${id} could not be stamped`);
  };

  // THE ANCHOR'S SHADOW RECORD (the anchor piece): while the `anchor-slot` row is shadow the door renders each anchor it
  // would serve and logs its size, once per session, form and card hash, so the shadow week measures it without a line per
  // start. Bookkeeping, bounded as the memo above; a restart logs again.
  const anchorShadowLog = shadowSizeLogger('anchor-slot', deps.cardMemoMax ?? CARD_MEMO_MAX);
  const logShadowAnchor = (id: string, form: AnchorForm, hash: string, text: string): void => {
    anchorShadowLog(`${id}\n${form}`, hash, `the ${form} anchor for ${id} is ${sizeWords(text)} (card ${hash.slice(0, 12)}); not served`);
  };
  /** The generation canary's two reads: the identity's live generation, and the session's newest start. */
  const anchorReads = (coord: CoordStore, id: string): { live: Fact<AnchorGenRow | null>; newest: Fact<AnchorStart | null> } => {
    const gens = coord.liveGenerations();
    const starts = coord.startsOf(id, 1);
    const fact = designationReadOf(coord);
    return {
      live: gens.ok && fact !== 'unmeasured' ? { kind: 'read', value: gens.rows.find((g) => g.identity === generationIdentityOf(id, fact)) ?? null }
        : { kind: 'unmeasured', what: gens.ok ? 'the designation' : 'the generations' },
      newest: starts.ok ? { kind: 'read', value: starts.rows[0] ?? null } : { kind: 'unmeasured', what: "the session's starts" },
    };
  };

  /**
   * `GET /api/sessions/:id/card?byId&byUuid&page&hash`: the caller's own card (spec §3.3.3 C38, §11.2). A box-token lane,
   * an `auth/gate.ts` EXEMPT entry: the token first (never the cookie), then the path's session is the caller
   * (`not-owner`), then the query's shape, then the registry's attribution of `byUuid` (`stale-uuid`,
   * `registry-unmeasurable` 502), then the gather, the role's renderer and the trim to `CARD_BUDGET_TOKENS`. The card hash
   * is the sha256 of the trimmed text; the snapshot (its facts, the time of rendering left out) is stored once per id.
   * `page` (default 1) is one `CARD_PAGE_CHARS` slice; a later page names its card's `hash`, and a hash that is no longer
   * the current render answers 409 `card-changed` with the current one (the caller starts again at page 1). When every page
   * of one hash has been served to the conversation, the read is recorded. The card carries text sessions wrote, so the
   * trimmed text is masked here, once and whole, before it is hashed and paged: a secret that crosses a page edge is masked
   * as one string (review 2023 F2; `secret-mask.test.ts` lists the route under INLINE, as `/api/mail/inbox`). `200 { ok,
   * hash, snapshotId, page, pages, text, recorded }`, `recorded` true when this answer recorded the full read.
   *
   * `part=anchor&form=start|prompt|fork` (the anchor piece, C38): the card's short part, for the session hook. The same
   * checks, gather, render, trim and mask, so the anchor names the hash of the card the same facts render, then
   * `renderAnchor` (L1) with the same masker; it stores no snapshot and records no read. It asks for `page=0` and names no
   * hash: an older server, which ignores `part`, refuses page 0 before it reads anything, so the hook's read never stores a
   * snapshot or records a card read there (fix round 1, F1). Its answer is `anchorAnswer`'s, every one carrying `part` and
   * the form it served: `{ dark }` with no text while the Shadow lanes row `anchor-slot` is shadow (the door still renders,
   * and logs the size to the server journal once per card), and once it is live `{ hash, text }`, or, for a fork,
   * `{ live }` alone, read before any gather.
   */
  app.get('/api/sessions/:id/card', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/sessions/:id/card');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const q = (typeof req.query === 'object' && req.query !== null ? req.query : {}) as Record<string, unknown>;
    if (q['byId'] !== id) return refuseRoute(reply, 'not-owner', { detail: 'byId must be the session the path names: a session reads its own card' });
    const uuid = q['byUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) return refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' });
    const part = q['part'];
    const pageRaw = q['page'] ?? '1';
    if (part === 'anchor' && (pageRaw !== ANCHOR_PAGE || q['hash'] !== undefined)) return refuseRoute(reply, 'bad-request', { detail: 'part=anchor asks for page 0 and names no hash' });
    if (part !== 'anchor' && (typeof pageRaw !== 'string' || !PAGE_RE.test(pageRaw))) return refuseRoute(reply, 'bad-request', { detail: 'page is a positive integer' });
    const page = Number(pageRaw);
    const asked = q['hash'];
    if (asked !== undefined && (typeof asked !== 'string' || !HASH_RE.test(asked))) return refuseRoute(reply, 'bad-request', { detail: 'hash is a card hash' });
    if (page > 1 && asked === undefined) return refuseRoute(reply, 'bad-request', { detail: 'a page after the first names its card hash' });
    const form = q['form'] ?? 'start';
    if (part !== undefined && part !== 'anchor') return refuseRoute(reply, 'bad-request', { detail: 'part is anchor, or absent for the card' });
    if (part === undefined && q['form'] !== undefined) return refuseRoute(reply, 'bad-request', { detail: 'form is part=anchor\'s' });
    if (!isAnchorForm(form)) return refuseRoute(reply, 'bad-request', { detail: 'form is start, prompt, fork or delta' });
    // The conversation's start as this request began, before its first await (review 2087 F3).
    const key = memoKey(id, uuid);
    const begun = startOf(key);
    const g = await gate(req, reply, 'card', { sessionId: id, uuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;

    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const anchorLive = part === 'anchor' && laneArmRowViewOf(ANCHOR_SLOT_LANE, coord.laneArmSetting(ANCHOR_SLOT_LANE), laneArmGate(ANCHOR_SLOT_LANE)).live;
    if (part === 'anchor' && form === 'fork') return reply.code(200).send(anchorAnswer(anchorLive, { form }));
    const at = deps.wall();
    const masker = deps.masker ?? SHAPE_ONLY_MASKER;
    const { facts, renderer } = await gatherCardFacts({ coord, ...deps.cardRegistry, messages: deps.operatorModel }, { id, uuid }, at);
    const text = masker.maskText(trimCard(renderCard(renderer, facts), CARD_BUDGET_TOKENS).text);
    const hash = sha256(text);
    if (part === 'anchor') {
      const { live, newest } = anchorReads(coord, id);
      const textForm = form === 'prompt' || form === 'delta' ? form : 'start';
      const anchor = renderAnchor(facts, { cardHash: hash, generation: anchorGeneration(live, newest) }, textForm, (t) => masker.maskText(t));
      // The delta is fetched every minute by the door process, so its shadow is not logged (slug delta-shadow-not-logged).
      if (!anchorLive && textForm !== 'delta') logShadowAnchor(id, form, hash, anchor);
      return reply.code(200).send(anchorAnswer(anchorLive, { form: textForm, hash, text: anchor }));
    }
    const factsJson = snapshotFactsJson(facts);
    const snapshotId = sha256(factsJson);
    const slices = cardPages(text);
    // The Overlord's read that would complete its card is a fenced write (slug card-record-is-fenced), asked before anything is
    // written, so a refusal writes nothing (review 2803 F3). Whether this page completes the read is read off the memo as it
    // stands; the memo is read again after the await, and a read that completes without a fence that passed is not recorded.
    let fenced = false;
    if (g.kind === 'pass' && (asked === undefined || asked === hash) && page <= slices.length && begun === startOf(key)) {
      const before = served.get(key);
      const pages = new Set(before !== undefined && before.hash === hash && before.start === begun ? before.pages : []);
      if (pages.add(page).size === slices.length) {
        const f = await gate(req, reply, 'card-record', { sessionId: id, uuid, uuidField: 'byUuid' });
        if (f.kind === 'refused') return reply;
        fenced = true;
      }
    }
    const stored = coord.insertSnapshot({ id: snapshotId, sessionId: id, at, facts: factsJson, hash });
    if (!stored.ok) return refuseRoute(reply, 'write-failed', { detail: 'continuity_snapshots could not be written' });
    if (asked !== undefined && asked !== hash) return refuseRoute(reply, CARD_REFUSALS.cardChanged, { hash, detail: 'the card changed: read it again from page 1' });
    if (page > slices.length) return refuseRoute(reply, 'bad-request', { detail: `the card has ${slices.length} page(s)` });

    const start = startOf(key);
    const prior = served.get(key);
    const memo: Memo = prior !== undefined && prior.hash === hash && prior.start === start ? prior : { hash, start, pages: new Set() };
    let recorded = false;
    // A start of this conversation that arrived while the request was in flight leaves the page served and in no memo.
    if (begun === start) {
      served.delete(key);
      memo.pages.add(page);
      // The Overlord's read is recorded only behind a fence that passed (above); otherwise the memo stands, so a retry of the
      // last page asks the fence and records it.
      if (memo.pages.size === slices.length && (g.kind !== 'pass' || fenced)) {
        const r = coord.insertCardRead({ sessionId: id, uuid, snapshotId, hash, pages: slices.length, at });
        if (!r.ok) {
          remember(key, memo);
          return refuseRoute(reply, 'write-failed', { detail: 'continuity_card_reads could not be written' });
        }
        recorded = true;
      } else remember(key, memo);
    }
    stampRead(coord, id, 'card');
    return reply.code(200).send({ ok: true, hash, snapshotId, page, pages: slices.length, text: slices[page - 1], recorded });
  });

  // THE NOTE DOOR (spec §3.3.2 C37, the notes piece). Three box-token lanes, each an `auth/gate.ts` EXEMPT entry: the token
  // first (never the cookie), then the path's session is the caller (`not-owner`), then the shape, then the registry's
  // attribution of `byUuid`. The door measures (the key, the revised note, the live count, the generation) and asks the
  // deciders (`notes.ts`, L1); it decides nothing itself. A session writes and reads only its own notes; the identity is the
  // session id. Each door awaits twice before it measures: the gate's attribution, then the caller's registry incarnation
  // (`callerIncarnation`, the worker arm of a `thread` note's run key, collaboration section 3). Both come before the first
  // measure, so everything from the first store read to the write is synchronous and no other request runs between a
  // measure and its write (fix round 1, F11). A close reads no key, so it does not read the incarnation either.
  const identityOf = (req: FastifyRequest): { id: string; by: Record<string, unknown> } => {
    const { id } = req.params as { id: string };
    const by = (req.method === 'GET' ? req.query : req.body) as unknown;
    return { id, by: (typeof by === 'object' && by !== null ? by : {}) as Record<string, unknown> };
  };
  /** The caller, attributed, or the refusal already sent. */
  const caller = async (req: FastifyRequest, reply: FastifyReply, keeps = 'keeps its own notes'):
    Promise<{ id: string; b: Record<string, unknown> } | null> => {
    const { id, by } = identityOf(req);
    if (by['byId'] !== id) { await refuseRoute(reply, 'not-owner', { detail: `byId must be the session the path names: a session ${keeps}` }); return null; }
    const uuid = by['byUuid'];
    if (!IDENTITY_RE.test(id) || typeof uuid !== 'string' || !IDENTITY_RE.test(uuid)) { await refuseRoute(reply, 'bad-request', { detail: 'byId and byUuid' }); return null; }
    return { id, b: by };
  };
  const refuseNote = (reply: FastifyReply, r: NoteVerdictRefusal, more = '') => refuseRoute(reply, r, { detail: `${NOTE_DETAIL[r]}${more}` });

  /**
   * `POST /api/sessions/:id/notes { byId, byUuid, key, kind, waitsOn, next, revises?, closes? }`: append one note. A
   * revision names the note it supersedes (`revises`); a close is a revision with `closes: true` and takes the closed
   * note's key and kind (its `key`, `kind`, `waitsOn` and `next` are not read). `202 { ok, id }`. Refusals: `note-key-unknown`
   * 403, `note-cap` 409, `note-too-long` 400, `bad-request` 400 (a thread with a blank `next`, review 2039 F1), `unmeasured`
   * 502 (a row it needs could not be read). A detail names the key only when the revised note, if any, is the caller's and
   * live; otherwise `note <revises>` (F5). A revision may change the note's key and kind (slug revision-may-rekey).
   */
  app.post('/api/sessions/:id/notes', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/notes');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = await caller(req, reply);
    if (c === null) return reply;
    const { id, b } = c;
    const closes = b['closes'] ?? false;
    const revises = b['revises'] ?? null;
    if (typeof closes !== 'boolean') return refuseRoute(reply, 'bad-request', { detail: 'closes is a boolean' });
    if (revises !== null && !isPosInt(revises)) return refuseRoute(reply, 'bad-request', { detail: 'revises is a note id' });
    if (closes && revises === null) return refuseRoute(reply, 'bad-request', { detail: 'a close names the note it closes in revises' });
    const key = closes ? null : noteKeyOf(b['key']);
    if (!closes && key === null) return refuseRoute(reply, 'bad-request', { detail: 'key is { kind: programme, slug } or { kind: item | run, id }' });
    const kind = closes ? null : b['kind'];
    if (!closes && !isNoteKind(kind)) return refuseRoute(reply, 'bad-request', { detail: 'kind is thread or caution' });
    const waitsOn = closes ? '' : b['waitsOn'];
    const next = closes ? '' : b['next'];
    if (typeof waitsOn !== 'string' || typeof next !== 'string') return refuseRoute(reply, 'bad-request', { detail: 'waitsOn and next are strings' });
    const g = await gate(req, reply, 'notes-write', { sessionId: id, uuid: b['byUuid'] as string, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;   // a replay: the runner answered the stored act (W2 act rows A)
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const incarnation = closes ? undefined : await callerIncarnation(coord, id, deps.cardRegistry.childMark);

    // The revised note, as read. A close takes its key and kind; when it is not a live note of the caller's, `revised` is
    // not `live` and the verdict refuses, so that key is never written, and the refusal names the note's id, never its key
    // (review 2039 F5: a refusal never tells what another identity's note is keyed to).
    let revised: RevisedFact = 'not-revising';
    let closed: { key: NoteKey; kind: NoteInput['kind'] } | null = null;
    if (revises !== null) {
      const r = coord.noteById(revises);
      revised = revisedNoteFact(!r.ok ? 'unmeasured' : r.note === null ? 'absent' : r.note, id);
      if (r.ok && r.note !== null) closed = { key: r.note.key, kind: r.note.kind };
    }
    const input: NoteInput = closes
      ? { key: closed?.key ?? { kind: 'run', id: revises! }, kind: closed?.kind ?? 'thread', waitsOn: '', next: '', revises, closes }
      : { key: key!, kind: kind as NoteInput['kind'], waitsOn, next, revises, closes };
    // A close's key is not read (`noteVerdict` skips it: close-needs-no-live-key), so it is not measured either.
    const keyFact: KeyFact = closes ? 'unmeasured'
      : noteKeyFact(noteKeyReader(coord, { id, uuid: b['byUuid'] as string }, deps.operatorModel?.() ?? undefined, incarnation)(input.key), id, input.kind);
    const live = coord.liveNotes(id);
    const gen = liveGenerationOf(coord, id, deps.continuityGate);
    if (gen === 'unmeasured') return refuseNote(reply, 'unmeasured', ' (the generations)');
    const verdict = noteVerdict(input, keyFact, live.ok ? live.notes.length : 'unmeasured', revised);
    // The detail names the key only when the revised note, if any, is a live note of the caller's; else the note's id.
    const named = revises !== null && revised !== 'live' ? `note ${revises}` : noteKeyText(input.key);
    if (!verdict.ok) return refuseNote(reply, verdict.refusal, ` (${named})`);
    const r = coord.appendNote({
      identity: id, sessionId: id, generationId: gen === 'no-generation' ? null : gen.row.id, key: input.key, kind: input.kind,
      waitsOn: input.waitsOn, next: input.next, revises, closes, at: deps.wall(),
    });
    if (!r.ok) {
      return r.kind === 'superseded' ? refuseNote(reply, NOTE_REFUSALS.keyUnknown, ': the note it revises was revised first')
        : refuseRoute(reply, 'write-failed', { detail: 'continuity_notes could not be written' });
    }
    return reply.code(202).send({ ok: true, id: r.id });
  });

  /**
   * `GET /api/sessions/:id/notes?byId&byUuid[&before][&limit]`: one page of the caller's live notes, newest first, each with
   * its key's fact now (`live`, `gone`, `not-yours` or `unmeasured`: a note whose key is gone is reported as such, never
   * dropped). A page holds the notes older than `before` (every one when absent), at most `limit` (`NOTE_LIST_LIMIT`), and
   * stays under the tool result cut (`notesPage`); `more` says older ones remain, read `before` the last id. The answer is
   * masked by the one answer hook (`MASKED_GET_ROUTES` in `server.ts` lists the route). `200 { ok, notes, more }`.
   */
  app.get('/api/sessions/:id/notes', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/sessions/:id/notes');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = await caller(req, reply);
    if (c === null) return reply;
    const g = await gate(req, reply, 'notes-read', { sessionId: c.id, uuid: c.b['byUuid'] as string, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const rawBefore = c.b['before']; const rawLimit = c.b['limit'];
    if ((rawBefore !== undefined && (typeof rawBefore !== 'string' || !QUERY_NAT_RE.test(rawBefore)))
      || (rawLimit !== undefined && (typeof rawLimit !== 'string' || !QUERY_NAT_RE.test(rawLimit) || Number(rawLimit) > NOTE_LIST_LIMIT.max))) {
      return refuseRoute(reply, 'bad-request', { detail: `before is a note id, and limit a whole number from 1 to ${NOTE_LIST_LIMIT.max}` });
    }
    const incarnation = await callerIncarnation(coord, c.id, deps.cardRegistry.childMark);
    const live = coord.liveNotes(c.id);
    if (!live.ok) return refuseRoute(reply, 'unmeasured', { detail: 'could not check: continuity_notes could not be read' });
    const read = noteKeyReader(coord, { id: c.id, uuid: c.b['byUuid'] as string }, deps.operatorModel?.() ?? undefined, incarnation);
    const wire = live.notes.map((n) => ({
      id: n.id, key: n.key, kind: n.kind, waitsOn: n.waitsOn, next: n.next, revises: n.revises, at: n.at,
    }));
    const { page, more } = notesPage(wire, rawBefore === undefined ? null : Number(rawBefore),
      rawLimit === undefined ? NOTE_LIST_LIMIT.default : Number(rawLimit), noteListBytes);
    stampRead(coord, c.id, 'notes');
    return reply.code(200).send({ ok: true, notes: page.map((n) => ({ ...n, keyFact: noteKeyFact(read(n.key), c.id, n.kind) })), more });
  });

  /**
   * `POST /api/sessions/:id/handover { byId, byUuid, threads: [{ ref, waitsOn, next }], cautions, tone }`: the handover note
   * (C37), accepted only while the caller's live generation is `checkpointed` as `effectiveGeneration` reads it (otherwise
   * `note-not-asked` 409; `unmeasured` 502 when the generations could not be read). Every thread's reference must be a live
   * row of the caller's (`reference-unknown` 400; `unmeasured` 502 when one could not be read); status words are dropped
   * and counted. One row per generation: `202 { ok, generationId, dropped, fresh }`, `fresh: false` when one was stored, and
   * then `dropped` is the stored row's count (review 2039, F6).
   */
  app.post('/api/sessions/:id/handover', {
    bodyLimit: HANDOVER_BODY_LIMIT_BYTES,
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/handover');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = await caller(req, reply);
    if (c === null) return reply;
    const { id, b } = c;
    const rawThreads = b['threads']; const cautions = b['cautions']; const tone = b['tone'];
    if (!Array.isArray(rawThreads) || !Array.isArray(cautions) || !cautions.every((x) => typeof x === 'string') || typeof tone !== 'string') {
      return refuseRoute(reply, 'bad-request', { detail: 'threads and cautions are lists, tone a string' });
    }
    const threads: HandoverThread[] = [];
    for (const t of rawThreads as unknown[]) {
      const o = (typeof t === 'object' && t !== null ? t : {}) as Record<string, unknown>;
      const ref = noteKeyOf(o['ref']);
      if (ref === null || typeof o['waitsOn'] !== 'string' || typeof o['next'] !== 'string') {
        return refuseRoute(reply, 'bad-request', { detail: 'a thread is { ref, waitsOn, next }' });
      }
      threads.push({ ref, waitsOn: o['waitsOn'], next: o['next'] });
    }
    const g = await gate(req, reply, 'handover', { sessionId: id, uuid: b['byUuid'] as string, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const incarnation = await callerIncarnation(coord, id, deps.cardRegistry.childMark);

    const gen = liveGenerationOf(coord, id, deps.continuityGate);
    const asked = handoverAsked(typeof gen === 'string' ? gen : gen.state);
    if (asked !== 'asked' || typeof gen === 'string') {
      return refuseNote(reply, asked === 'unmeasured' ? 'unmeasured' : NOTE_REFUSALS.notAsked, asked === 'unmeasured' ? ' (the generations)' : '');
    }
    const read = noteKeyReader(coord, { id, uuid: b['byUuid'] as string }, deps.operatorModel?.() ?? undefined, incarnation);
    const note: HandoverNote = { threads, cautions: cautions as string[], tone };
    const verdict = handoverVerdict(note, threads.map((t) => noteKeyFact(read(t.ref), id, 'thread')));
    if (!verdict.ok) return refuseNote(reply, verdict.refusal);
    // `since`: the generation's entry into `checkpointed` (the door answers only there), so an earlier walk's note is replaced.
    const r = coord.putHandover({ generationId: gen.row.id, note: verdict.cleaned, dropped: verdict.dropped, at: deps.wall(), since: gen.row.enteredAt });
    if (!r.ok) return refuseRoute(reply, 'write-failed', { detail: 'continuity_handovers could not be written' });
    return reply.code(202).send({ ok: true, generationId: gen.row.id, dropped: r.dropped, fresh: r.fresh });
  });

  /** Every refusal a timer door answers itself after its token check (M36; question 6): counted once, by door and word, then
   *  answered. A count that fails or throws never changes the answer. The token's own refusal stays in `onRequest` and is
   *  never counted, and the gate's refusals are the gate's to count. */
  const refuseTimer = (reply: FastifyReply, door: TimerDoor, word: Parameters<typeof refuseRoute>[1], extra?: Parameters<typeof refuseRoute>[2]) => {
    try { deps.coord?.recordTimerRefusal({ day: new Date(deps.wall()).toISOString().slice(0, 10), door, word }); } catch { /* counted, never answered */ }
    return refuseRoute(reply, word, extra);
  };
  /** The designation now, for the timer doors' role path and the operator's read (a read that throws is unmeasured). */
  const designationNow = (coord: CoordStore): DesignationRead => {
    try { return coord.designationRead(); } catch (e) { return { kind: 'unmeasured', why: e instanceof Error ? e.message : String(e) }; }
  };
  /** The restore generation now, stamped on every set (question 5): the measured `n`, or null when it reads unmeasured. */
  const restoreNow = (): { readonly kind: 'measured'; readonly n: number } | { readonly kind: 'unmeasured' } => {
    try { return deps.restoreGeneration?.() ?? { kind: 'unmeasured' }; } catch { return { kind: 'unmeasured' }; }
  };
  const restoreStamp = (): number | null => { const r = restoreNow(); return r.kind === 'measured' ? r.n : null; };
  /** The designated term of the session `id`, when the designation binds it (the role's path re-checks it, TOCTOU). */
  const termOf = (d: DesignationRead, id: string): number | null => (d.kind === 'designated' && d.sessionId === id ? d.row.designatedTerm : null);

  /**
   * `POST /api/timers`: a session sets itself a timer (spec §3.3.12 C61, C64; Table 11.1e). A box-token lane, an
   * `auth/gate.ts` EXEMPT entry, the caller's own identity only: it takes no target. The token first; then the body's
   * shape (`bad-request`, the identity word `overlord` refused as a caller) and the note and duration (`timerBodyVerdict`,
   * the egress masker deciding `timer-masked`), before any read; then THE GATE (`timer-set`, §11.2 steps 1 to 9, the
   * attribution its step 1): every other session is `hook` and keeps W1a's path, the designated session is `pass` and sets
   * the role's timer (Overlord W1). W1a's path reads the setter's stamp (the double read), the bound run or programme, the
   * role and its cap, and, in ONE synchronous segment with the verdict and the write, the pending count, the hourly rate
   * and the restore generation, so two concurrent sets cannot both pass the cap or the rate. `201 { ok, id, dueAt }`.
   */
  app.post('/api/timers', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/timers');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const { fromId, fromUuid } = b;
    if (typeof fromId !== 'string' || !IDENTITY_RE.test(fromId) || typeof fromUuid !== 'string' || !IDENTITY_RE.test(fromUuid)) {
      return refuseTimer(reply, 'set', 'bad-request', { detail: 'fromId and fromUuid' });
    }
    if (fromId === OVERLORD_IDENTITY) return refuseTimer(reply, 'set', 'bad-request', { detail: RESERVED_ID });
    const runId = b['runId'] ?? null;
    if (runId !== null && !(typeof runId === 'number' && Number.isSafeInteger(runId) && runId > 0)) return refuseTimer(reply, 'set', 'bad-request', { detail: 'runId is a run id' });
    const programme = b['programme'] ?? null;
    if (programme !== null) {
      const shaped = typeof programme === 'string' ? shapeProgramSlug(programme) : null;
      if (shaped === null || !shaped.ok || shaped.slug !== programme) return refuseTimer(reply, 'set', 'bad-request', { detail: 'programme is a programme slug' });
    }
    if (runId !== null && programme !== null) return refuseTimer(reply, 'set', 'bad-request', { detail: 'a timer binds a run or a programme, not both' });
    // The masker reads a note only within its bound (`timerNoteFits`): one that is not is refused too long by the verdict.
    const note = b['note'];
    const body = timerBodyVerdict({
      durationMs: b['durationMs'], note, masked: timerNoteFits(note) && (deps.masker ?? SHAPE_ONLY_MASKER).maskText(note) !== note,
    });
    if (!body.ok) return refuseTimer(reply, 'set', body.refusal);
    const g = await gate(req, reply, 'timer-set', { sessionId: fromId, uuid: fromUuid, uuidField: 'fromUuid' });
    if (g.kind === 'refused') return reply;

    const coord = deps.coord;
    if (coord === undefined) return refuseTimer(reply, 'set', 'unavailable');
    if (g.kind === 'pass') {
      // THE ROLE'S PATH: the Overlord's timers bind nothing in W1 (question 9), and the stamp is the designation's term, read
      // with the count, the rate and the write in ONE synchronous segment (a TOCTOU re-check of the gate's read, which awaited).
      if (runId !== null || programme !== null) return refuseTimer(reply, 'set', 'timer-key-unknown', { detail: "the Overlord's timers bind no run or programme in W1" });
      const term = termOf(designationNow(coord), fromId);
      if (term === null) return refuseTimer(reply, 'set', 'timer-unmeasured', { detail: 'the designation moved while the timer was set; try again' });
      const now = deps.wall();
      const pending = coord.pendingTimersOf(OVERLORD_IDENTITY);
      let setsLastHour: number;
      try { setsLastHour = coord.setsSince(OVERLORD_IDENTITY, now - RATE_WINDOW_MS); } catch { return refuseTimer(reply, 'set', 'timer-unmeasured', { detail: 'the sets of the last hour could not be read' }); }
      if (!pending.ok) return refuseTimer(reply, 'set', 'timer-unmeasured', { detail: pending.detail });
      const stamp = overlordTimerStamp(term);
      const verdict = timerSetVerdict({ incarnation: { kind: 'measured', v: stamp }, binding: 'none', pending: pending.rows.length,
        cap: timerCapOf(OVERLORD_PROFILE), setsLastHour });
      if (!verdict.ok) return refuseTimer(reply, 'set', verdict.refusal);
      const dueAt = now + body.durationMs;
      const r = coord.insertTimer({
        setter: OVERLORD_IDENTITY, setterIncarnation: stamp, setById: fromId, setByUuid: fromUuid, role: OVERLORD_PROFILE, note: body.note,
        runId: null, programme: null, setAt: now, dueAt, setRestoreGeneration: restoreStamp(),
      });
      if (!r.ok) return refuseTimer(reply, 'set', 'write-failed', { detail: 'continuity_timers could not be written' });
      return reply.code(201).send({ ok: true, id: r.id, dueAt });
    }
    let stamp: Awaited<ReturnType<ContinuityRouteDeps['setterStamp']>>;
    try { stamp = await deps.setterStamp(fromId); } catch { stamp = { kind: 'unmeasured', reason: 'unreadable' }; }
    const { role } = await sessionRoleRead({ coord, ...deps.cardRegistry }, fromId);
    // From here to the write, nothing awaits: the binding, the pending count and the rate are read with the verdict and the
    // write, so a run that closes while the role is read is refused, never stored bound (review 2052 F3).
    const binding = bindingOf(coord, fromId, fromUuid, { runId: runId as number | null, programme: programme as string | null });
    const now = deps.wall();
    const pending = coord.pendingTimersOf(fromId);
    let setsLastHour: number;
    try { setsLastHour = coord.setsSince(fromId, now - RATE_WINDOW_MS); } catch { return refuseTimer(reply, 'set', 'timer-unmeasured', { detail: 'the sets of the last hour could not be read' }); }
    if (!pending.ok) return refuseTimer(reply, 'set', 'timer-unmeasured', { detail: pending.detail });
    const verdict = timerSetVerdict({
      incarnation: stamp.kind === 'measured' ? { kind: 'measured', v: stamp.incarnation } : { kind: 'unmeasured' },
      binding, pending: pending.rows.length, cap: timerCapOf(role), setsLastHour,
    });
    if (!verdict.ok) return refuseTimer(reply, 'set', verdict.refusal);
    if (stamp.kind !== 'measured') return refuseTimer(reply, 'set', 'timer-unmeasured');
    const dueAt = now + body.durationMs;
    const r = coord.insertTimer({
      setter: fromId, setterIncarnation: stamp.incarnation, setById: fromId, setByUuid: fromUuid, role, note: body.note,
      runId: runId as number | null, programme: programme as string | null, setAt: now, dueAt, setRestoreGeneration: restoreStamp(),
    });
    if (!r.ok) return refuseTimer(reply, 'set', 'write-failed', { detail: 'continuity_timers could not be written' });
    return reply.code(201).send({ ok: true, id: r.id, dueAt });
  });

  /**
   * `GET /api/timers?byId&byUuid`: a session reads its own pending timers. A box-token lane, an `auth/gate.ts` EXEMPT entry:
   * the token, the query's shape (the identity word refused as a caller), THE GATE (`timer-list`), then the caller's pending
   * timers, each note marked untrusted, masked by the one answer hook. `200 { ok, timers }`; a read that failed is
   * `timer-unmeasured`. For the designated session (`pass`), the role's pending timers and `fired`: the role's fired timers of
   * the current term while their mail is unacked and for `TIMER_FIRED_SHOWN_MS` after the ack, each with its restore fact,
   * newest first (question 2). Either read failing, or a designation that no longer binds the caller, is `timer-unmeasured`.
   */
  app.get('/api/timers', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/timers');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const q = (typeof req.query === 'object' && req.query !== null ? req.query : {}) as Record<string, unknown>;
    const { byId, byUuid } = q;
    if (typeof byId !== 'string' || !IDENTITY_RE.test(byId) || typeof byUuid !== 'string' || !IDENTITY_RE.test(byUuid)) {
      return refuseTimer(reply, 'list', 'bad-request', { detail: 'byId and byUuid' });
    }
    if (byId === OVERLORD_IDENTITY) return refuseTimer(reply, 'list', 'bad-request', { detail: RESERVED_ID });
    const g = await gate(req, reply, 'timer-list', { sessionId: byId, uuid: byUuid, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    const coord = deps.coord;
    if (coord === undefined) return refuseTimer(reply, 'list', 'unavailable');
    if (g.kind === 'pass') {
      const term = termOf(designationNow(coord), byId);
      if (term === null) return refuseTimer(reply, 'list', 'timer-unmeasured', { detail: 'the designation moved while the timers were read; try again' });
      const pending = coord.pendingTimersOf(OVERLORD_IDENTITY);
      const fired = coord.firedTimersOf(OVERLORD_IDENTITY, overlordTimerStamp(term), deps.wall() - TIMER_FIRED_SHOWN_MS);
      if (!pending.ok) return refuseTimer(reply, 'list', 'timer-unmeasured', { detail: pending.detail });
      if (!fired.ok) return refuseTimer(reply, 'list', 'timer-unmeasured', { detail: fired.detail });
      const firedAts = fired.rows.map((t) => t.firedAt);   // a fired row with no fire time is unmeasured, never fired at zero (review 3841 F3)
      if (firedAts.includes(null)) return refuseTimer(reply, 'list', 'timer-unmeasured', { detail: 'a fired timer carries no fire time' });
      const now = restoreNow();
      return reply.code(200).send({ ok: true, timers: pending.rows.map(timerView), fired: fired.rows.map((t, i): FiredTimerView =>
        ({ ...timerView(t), firedAt: firedAts[i]!, restore: timerRestoreFact(t.setRestoreGeneration, now) })) });
    }
    const r = coord.pendingTimersOf(byId);
    if (!r.ok) return refuseTimer(reply, 'list', 'timer-unmeasured', { detail: r.detail });
    return reply.code(200).send({ ok: true, timers: r.rows.map(timerView) });
  });

  /**
   * `POST /api/timers/:id/cancel`: a session cancels one of its own pending timers. A box-token lane, an `auth/gate.ts`
   * EXEMPT entry: the token, the path's and the body's shape (the identity word refused as a caller), THE GATE
   * (`timer-cancel`), then the row by its id and `timerCancelVerdict` (an id that names no row answers `timer-not-yours`, as
   * another identity's does: no oracle), then the one writer, `cancelTimer` by `setter-cancel` with reason `setter`. A row
   * the lane moved between the read and the write answers `timer-not-pending`. `200 { ok, id }`. For the designated session
   * (`pass`), the caller is the role: it cancels the role's timers, and no session's.
   */
  app.post('/api/timers/:id/cancel', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/timers/:id/cancel');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const id = timerIdOf((req.params as { id: string }).id);
    if (id === null) return refuseTimer(reply, 'cancel', 'bad-request', { detail: 'the path names a timer id' });
    const b = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
    const { fromId, fromUuid } = b;
    if (typeof fromId !== 'string' || !IDENTITY_RE.test(fromId) || typeof fromUuid !== 'string' || !IDENTITY_RE.test(fromUuid)) {
      return refuseTimer(reply, 'cancel', 'bad-request', { detail: 'fromId and fromUuid' });
    }
    if (fromId === OVERLORD_IDENTITY) return refuseTimer(reply, 'cancel', 'bad-request', { detail: RESERVED_ID });
    const g = await gate(req, reply, 'timer-cancel', { sessionId: fromId, uuid: fromUuid, uuidField: 'fromUuid' });
    if (g.kind === 'refused') return reply;
    const coord = deps.coord;
    if (coord === undefined) return refuseTimer(reply, 'cancel', 'unavailable');
    const t = coord.timerById(id);
    if (!t.ok) return refuseTimer(reply, 'cancel', 'timer-unmeasured', { detail: t.detail });
    const verdict = timerCancelVerdict(t.row, g.kind === 'pass' ? OVERLORD_IDENTITY : fromId);
    if (verdict !== 'ok') return refuseTimer(reply, 'cancel', verdict);
    const cut = cancelOf(coord, id, 'setter-cancel', 'setter', deps.wall());
    if (cut !== 'ok') return refuseTimer(reply, 'cancel', cut, cut === 'write-failed' ? { detail: 'continuity_timers could not be written' } : {});
    return reply.code(200).send({ ok: true, id });
  });

  // THE OPERATOR'S DOORS (Task 6): session-gated, no box token, and not in EXEMPT, so armed they sit behind the auth gate
  // like every PWA-surface write. `box-token-census.test.ts`'s `CONTINUITY_SESSION_DOORS` names each, both directions.

  /**
   * `GET /api/sessions/:id/timers`: the operator reads one session's pending timers, each note marked untrusted for the
   * console to render as data, masked by the one answer hook, each row's `owner` `session`. For the session the designation
   * binds (Overlord W1) it adds the role's pending timers, each `owner: 'overlord'`, and says so in `overlordTimers`
   * (`included`); another session or none bound is `not-this-session`; a designation that cannot be read is `unmeasured`,
   * with the session's own rows still served. `200 { ok, timers, overlordTimers }`.
   */
  app.get('/api/sessions/:id/timers', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!IDENTITY_RE.test(id)) return refuseTimer(reply, 'operator-read', 'bad-request', { detail: 'the path names a session id' });
    if (id === OVERLORD_IDENTITY) return refuseTimer(reply, 'operator-read', 'bad-request', { detail: RESERVED_ID });
    const coord = deps.coord;
    if (coord === undefined) return refuseTimer(reply, 'operator-read', 'unavailable');
    const r = coord.pendingTimersOf(id);
    if (!r.ok) return refuseTimer(reply, 'operator-read', 'timer-unmeasured', { detail: r.detail });
    const own = r.rows.map((t) => ({ ...timerView(t), owner: 'session' as TimerOwner }));
    const d = designationNow(coord);
    if (d.kind === 'unmeasured') return reply.code(200).send({ ok: true, timers: own, overlordTimers: 'unmeasured' satisfies OverlordTimersRead });
    if (termOf(d, id) === null) return reply.code(200).send({ ok: true, timers: own, overlordTimers: 'not-this-session' satisfies OverlordTimersRead });
    const role = coord.pendingTimersOf(OVERLORD_IDENTITY);
    if (!role.ok) return refuseTimer(reply, 'operator-read', 'timer-unmeasured', { detail: role.detail });
    return reply.code(200).send({ ok: true, timers: [...own, ...role.rows.map((t) => ({ ...timerView(t), owner: 'overlord' as TimerOwner }))],
      overlordTimers: 'included' satisfies OverlordTimersRead });
  });

  /**
   * `POST /api/sessions/:id/timers/:timerId/cancel`: the operator cancels one of a session's pending timers. The timer must
   * be that session's (`timer-not-yours`) and pending (`timer-not-pending`); an id that names no row is `timer-not-found`,
   * because the signed-in operator may know which ids exist (review 2052 F5). Then `cancelTimer` by `operator-cancel` with
   * reason `operator`. A timer of the role is cancelled through the page of the session the designation binds, never another
   * session's (`timer-not-yours`), and `timer-unmeasured` while the designation cannot be read (slug
   * operator-cancels-role-timers-through-the-bound-session). `200 { ok, id }`.
   */
  app.post('/api/sessions/:id/timers/:timerId/cancel', async (req, reply) => {
    const p = req.params as { id: string; timerId: string };
    const timerId = timerIdOf(p.timerId);
    if (!IDENTITY_RE.test(p.id) || timerId === null) return refuseTimer(reply, 'operator-cancel', 'bad-request', { detail: 'the path names a session and a timer id' });
    if (p.id === OVERLORD_IDENTITY) return refuseTimer(reply, 'operator-cancel', 'bad-request', { detail: RESERVED_ID });
    const coord = deps.coord;
    if (coord === undefined) return refuseTimer(reply, 'operator-cancel', 'unavailable');
    const t = coord.timerById(timerId);
    if (!t.ok) return refuseTimer(reply, 'operator-cancel', 'timer-unmeasured', { detail: t.detail });
    let owner = p.id;
    if (t.row?.setter === OVERLORD_IDENTITY) {
      const d = designationNow(coord);
      if (d.kind === 'unmeasured') return refuseTimer(reply, 'operator-cancel', 'timer-unmeasured', { detail: `the designation could not be read: ${d.why}` });
      if (termOf(d, p.id) === null) return refuseTimer(reply, 'operator-cancel', 'timer-not-yours');
      owner = OVERLORD_IDENTITY;
    }
    const verdict = timerCancelVerdict(t.row, owner, 'operator');
    if (verdict !== 'ok') return refuseTimer(reply, 'operator-cancel', verdict);
    const cut = cancelOf(coord, timerId, 'operator-cancel', 'operator', deps.wall());
    if (cut !== 'ok') return refuseTimer(reply, 'operator-cancel', cut, cut === 'write-failed' ? { detail: 'continuity_timers could not be written' } : {});
    return reply.code(200).send({ ok: true, id: timerId });
  });

  /**
   * `POST /api/sessions/:id/renew`: the operator's Renew now (Table 11.1e, W1a; the hand-offs piece, Task 1). Session-gated
   * like the timer doors above, in `CONTINUITY_SESSION_DOORS`. It records a request (`continuity_renew_requests`, this door its
   * one writer) and decides nothing about the renewal: the generations lane reads the request after its own cursor and makes
   * the session's live generation due `operator` (hard), so every check the lane makes still applies. The request carries
   * whether the `continuity` row was live when it was pressed: a press in shadow is recorded for the record only, and the lane
   * never turns it into a due, then or after the row is armed (ruling F1 on review 2312). Refused `renew-not-long-lived`
   * (409) for a session with no live generation of a long-lived role, `renew-pending` (409) while a request of its waits for
   * the lane, `unmeasured` (502) when a row could not be read. `200 { ok, id, shadow }`, `shadow` true for a press in shadow.
   */
  app.post('/api/sessions/:id/renew', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!IDENTITY_RE.test(id)) return refuseRoute(reply, 'bad-request', { detail: 'the path names a session id' });
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const gens = coord.liveGenerations();
    const live: RenewDoorFacts['live'] = !gens.ok ? 'unmeasured' : sessionLiveGeneration(gens.rows, id);
    const cursor = coord.generationsCursor(RENEW_REQUESTS_CURSOR);
    const after = cursor.ok ? coord.renewRequestsAfter(cursor.lastStartId, 1, id) : null;
    const verdict = renewDoorVerdict({ live, pending: after === null || !after.ok ? 'unmeasured' : after.rows.length > 0 });
    if (verdict !== 'ok') {
      return refuseRoute(reply, verdict, verdict === 'unmeasured' ? { detail: 'the generations or the requests could not be read' } : {});
    }
    const armed = laneArmRowViewOf(CONTINUITY_LANE, coord.laneArmSetting(CONTINUITY_LANE), (deps.continuityGate ?? laneArmGate)(CONTINUITY_LANE)).live;
    const w = coord.insertRenewRequest({ sessionId: id, actor: deps.operatorActor?.(req) ?? 'flag-off', at: deps.wall(), live: armed });
    if (!w.ok) return refuseRoute(reply, 'write-failed', { detail: 'continuity_renew_requests could not be written' });
    return reply.code(200).send({ ok: true, id: w.id, shadow: !armed });
  });

  /** `GET`/`POST /api/coord/renewal-mode` — Settings › Automation › "When soft renewals happen" (the hand-offs piece, Task 4;
   *  spec §3.3.11 R19, Table 11.1d): `when-away` (the default) or `on-schedule`. The roll-idle door's shape, registered here
   *  beside Renew now because it is a continuity setting (slug renewal-mode-door-in-continuity-routes): session-gated when
   *  sign-in is armed, open dark, in `CONTINUITY_SESSION_DOORS`; it moves no session while the `continuity` row is shadow. The
   *  one writer is `CoordStore.setRenewalMode`; a change is a record-only feed row naming the actor. */
  const renewalModeView = (coord: CoordStore): RenewalModeView =>
    ({ mode: renewalModeOf(coord.renewalModeSetting()), default: RENEWAL_MODE_DEFAULT, choices: RENEWAL_MODES });
  app.get('/api/coord/renewal-mode', async (_req, reply) => {
    if (deps.coord === undefined) return refuseRoute(reply, 'unavailable');
    return reply.code(200).send({ ok: true, ...renewalModeView(deps.coord) });
  });
  app.post('/api/coord/renewal-mode', async (req, reply) => {
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const body = req.body as { mode?: unknown } | null | undefined;
    const mode = body !== null && typeof body === 'object' ? body.mode : undefined;
    if (!isRenewalMode(mode)) return refuseRoute(reply, 'bad-request', { detail: `mode must be one of ${RENEWAL_MODES.join(', ')}` });
    let before: ReturnType<typeof renewalModeOf>;
    try { before = renewalModeOf(coord.setRenewalMode(mode, deps.wall()).before); } catch {
      return refuseRoute(reply, 'write-failed', { detail: 'renewal_mode_settings could not be written' });
    }
    if (before !== mode) {
      deps.notice?.({ kind: 'coord', sessionId: '', title: 'renewal mode changed', runId: null,
        body: `when soft renewals happen: ${before ?? 'unreadable'} -> ${mode}; by ${deps.operatorActor?.(req) ?? 'flag-off'}` },
      'record-only', { degraded: 'renewal mode written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...renewalModeView(coord) });
  });

  // THE DAILY BACKSTOP'S DOORS (R19, Table 11.1d's Settings row; W1, plan `w1-renewal-readings.md` Task 2, slug
  // backstop-door-in-continuity-routes): the operator's, session-gated when sign-in is armed, never EXEMPT, consulting no
  // box token, the `plain-auto-memory` shape. No step-up: the backstop grants no authority, and it is not journalled (§7.6
  // journals authority only). `box-token-census.test.ts`'s `CONTINUITY_SESSION_DOORS` names the path once per method.
  const backstopView = (r: Extract<BackstopRead, { ok: true }>) =>
    ({ ok: true, hour: r.backstop.hour, zone: r.backstop.zone, isDefault: r.backstop.isDefault, setAt: r.backstop.setAt });

  /** `GET /api/continuity/renewal-backstop`: the backstop's hour, zone, whether it is still the default, and when it was set.
   *  A row the store cannot read answers `unavailable` with the store's detail, never the default in its place. */
  app.get('/api/continuity/renewal-backstop', async (_req, reply) => {
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const r = coord.backstopRead();
    if (!r.ok) return refuseRoute(reply, 'unavailable', { detail: r.detail });
    return reply.code(200).send(backstopView(r));
  });

  /** `POST /api/continuity/renewal-backstop { hour, zone }`: the operator sets the backstop. `bad-request` for an hour that is
   *  not a whole number from 0 to 23, or a zone `Intl` does not take; `write-failed` when the store could not write it; then
   *  the row read back, as the `GET` answers it. `setBackstop` is the row's one writer. */
  app.post('/api/continuity/renewal-backstop', async (req, reply) => {
    const body = req.body as { hour?: unknown; zone?: unknown } | null | undefined;
    const hour = body !== null && typeof body === 'object' ? body.hour : undefined;
    const zone = body !== null && typeof body === 'object' ? body.zone : undefined;
    if (!isBackstopHour(hour)) return refuseRoute(reply, 'bad-request', { detail: 'hour must be a whole number from 0 to 23' });
    if (!isBackstopZone(zone)) return refuseRoute(reply, 'bad-request', { detail: `zone must be an IANA time zone name of at most ${BACKSTOP_ZONE_MAX} characters` });
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    if (!coord.setBackstop({ hour, zone, at: deps.wall() }).ok) return refuseRoute(reply, 'write-failed', { detail: 'renewal_backstop_settings could not be written' });
    const r = coord.backstopRead();
    if (!r.ok) return refuseRoute(reply, 'unavailable', { detail: r.detail });
    return reply.code(200).send(backstopView(r));
  });

  // THE ACCOUNT HOLDS' DOORS (spec §3.6; renewal readings PR H, plan Task 11, questions 6 and 7 of the home plan): the operator's,
  // session-gated when sign-in is armed, never EXEMPT, consulting no box token, the backstop's shape. A hold only narrows (it
  // leaves one account out of the Overlord's ordered list), so its clear widens back to the set the operator chose: no step-up,
  // and the clear records who cleared it (`operatorActor`). `clearAccountHold` is the clear's one writer; `holdAccount` is the
  // hold's, with two callers behind `holdOfStart`: the generations pass, and the settle's `failPending` (renewal readings G).
  // `box-token-census.test.ts`'s `CONTINUITY_SESSION_DOORS` names both paths.

  /** `GET /api/continuity/account-holds`: the standing holds, oldest first, each its lane, its cause word, the start that held it
   *  and when (`{ ok, holds: [{ lane, cause, startId, heldAt }] }`): no session text, only the lane names Settings shows. A table
   *  that cannot be read answers `unmeasured` (502) with the store's detail, never an empty list. */
  app.get('/api/continuity/account-holds', async (_req, reply) => {
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const r = coord.standingHolds();
    if (!r.ok) return refuseRoute(reply, 'unmeasured', { detail: r.detail });
    return reply.code(200).send({ ok: true, holds: r.holds });
  });

  /** `POST /api/continuity/account-holds/:lane/clear`: the operator clears the standing hold on `lane`, which goes back into the
   *  Overlord's ordered list at the next list any caller builds. `bad-request` for a path that names no account id, `not-found`
   *  (404) when no hold stands on it, `write-failed` when the store could not write it; `200 { ok, lane }` with the clear recorded
   *  by the actor (the signed-in device, or `flag-off` while sign-in is dark). */
  app.post('/api/continuity/account-holds/:lane/clear', async (req, reply) => {
    const { lane } = req.params as { lane: string };
    if (!ACCOUNT_ID_RE.test(lane)) return refuseRoute(reply, 'bad-request', { detail: 'the path names an account id' });
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const w = coord.clearAccountHold({ lane, by: deps.operatorActor?.(req) ?? 'flag-off', at: deps.wall() });
    if (!w.ok) return refuseRoute(reply, 'write-failed', { detail: w.detail });
    if (!w.changed) return refuseRoute(reply, 'not-found', { detail: `no hold stands on ${lane}` });
    return reply.code(200).send({ ok: true, lane });
  });

  // THE PROBE DOOR (spec §3.3.5 C41, §3.3.9 C52; the probes piece, Task 4). Two box-token lanes, each an `auth/gate.ts` EXEMPT
  // entry: the token first (never the cookie), then the path's session is the caller (`not-owner`), then the shape, then the
  // registry's attribution of `byUuid`. A session reads and answers only its own rounds; the generations lane opens them. The
  // door masks every question once with the card's masker (`maskedQuestion`) and asks the deciders (`probeDoor.ts`, L1) what
  // to serve, how each answer grades and what the book state is; it decides nothing itself. Everything after the
  // attribution is synchronous, so no other request runs between the read of a round and its answer.
  const mask = (text: string): string => (deps.masker ?? SHAPE_ONLY_MASKER).maskText(text);

  /**
   * `GET /api/sessions/:id/probe?byId&byUuid[&page][&door=1]`: the caller's open round (its newest with no answer), every question
   * masked and rendered as untrusted data, never with what it expects. One page per call (`probePages`, the card's pager):
   * `200 { ok, roundId, kind, page, pages, questions: [{ id, cls }], text }`. `probe-none-open` 409 when no round of the
   * caller's is open, and `probe-not-yet-open` 409 when none is but its start round is about to (`noRoundAnswer`, waves 350 and
   * 351: its generation is `probing` with no failed start round, or `probing` with a failed one and a full read of its card made
   * after that round was answered, or `carded` with a full read of its current card made before its deadline, and the round for
   * its step has not opened), so a client may wait for it; `unmeasured` 502 when the rounds, the generation or its card read,
   * which decide between the two, could not be read. The text carries session-written text and is masked
   * here, field by field before it is rendered (`secret-mask.test.ts` lists the route under INLINE, as the card). `door=1` (the
   * door process's read) phrases the page's tail as the `probe_answer` door, not a shell command.
   */
  app.get('/api/sessions/:id/probe', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/sessions/:id/probe');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = await caller(req, reply, 'answers its own probes');
    if (c === null) return reply;
    const pageRaw = c.b['page'] ?? '1';
    if (typeof pageRaw !== 'string' || !PAGE_RE.test(pageRaw)) return refuseRoute(reply, 'bad-request', { detail: 'page is a positive integer' });
    const g = await gate(req, reply, 'probe-read', { sessionId: c.id, uuid: c.b['byUuid'] as string, uuidField: 'byUuid' });
    if (g.kind === 'refused') return reply;
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');
    const open = coord.openProbeRound(c.id);
    if (!open.ok) return refuseRoute(reply, 'unmeasured', { detail: 'could not check: continuity_probes could not be read' });
    const first = open.rows[0];
    if (first === undefined) {
      // No round is open: is one about to open (the start probe race, wave 350)? `noRoundAnswer` decides from the caller's live
      // generation, its start rounds and, for `carded` and for `probing` after a failed round, its card read; a read that fails
      // is unmeasured, never folded into either answer.
      const facts = noRoundFactsOf(coord, c.id);
      if (facts.kind === 'unread') return refuseRoute(reply, 'unmeasured', { detail: `could not check: ${facts.what} could not be read` });
      const none = noRoundAnswer(facts.value);
      return refuseRoute(reply, none.code, { detail: none.detail });
    }
    const questions = open.rows.map((r) => maskedQuestion(r, mask));
    const pages = probePages(first.roundId, first.kind, questions, c.b['door'] === '1');
    const page = Number(pageRaw);
    if (page > pages.length) return refuseRoute(reply, 'bad-request', { detail: `the round has ${pages.length} page(s)` });
    return reply.code(200).send({
      ok: true, roundId: first.roundId, kind: first.kind, page, pages: pages.length, questions: questions.map((q) => ({ id: q.id, cls: q.cls })),
      text: pages[page - 1],
    });
  });

  /**
   * `POST /api/sessions/:id/probe { byId, byUuid, roundId, answers: [{ id, answer }] }`: answer every question of one open
   * round of the caller's live generation, in one call. Each answer is graded closed-form (`gradeAnswers`: against the
   * masked question when it carries a placeholder, the stored one otherwise; a question left out fails), the book state is `open` after a card or notes read since the round was asked, or a ledger line of the designated session
   * in that span, `closed` for it with neither, and `unmeasured` otherwise (`bookOf`), and the round's verdict is `roundVerdict`'s. `200 { ok, roundId, verdict, grades: [{ id, grade }],
   * book }`; what a question expected is never answered. `probe-none-open` 409 when no round of the caller's live generation
   * carries the id (another session's round, and one left open by an earlier generation, are invisible, as on the GET), `probe-closed` 409 when it was answered already, `bad-request` 400 for an answer
   * id the round does not ask, a repeated id, or an answer over `PROBE_ANSWER_MAX_CHARS`. The answer is stored masked.
   */
  app.post('/api/sessions/:id/probe', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      const verdict = checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'POST /api/sessions/:id/probe');
      if (verdict !== 'ok') return refuseRoute(reply, 'unauthenticated', { detail: TOKEN_DETAIL[verdict] });
      return undefined;
    },
  }, async (req, reply) => {
    const c = await caller(req, reply, 'answers its own probes');
    if (c === null) return reply;
    const { id, b } = c;
    const roundId = b['roundId']; const raw = b['answers'];
    if (typeof roundId !== 'string' || !ROUND_ID_RE.test(roundId)) return refuseRoute(reply, 'bad-request', { detail: 'roundId is the id the round was served with' });
    if (!Array.isArray(raw) || raw.length > PROBE_ROUND_MAX) return refuseRoute(reply, 'bad-request', { detail: `answers is a list of at most ${PROBE_ROUND_MAX}` });
    const answers = new Map<string, string>();
    for (const a of raw as unknown[]) {
      const o = (typeof a === 'object' && a !== null ? a : {}) as Record<string, unknown>;
      const qid = o['id']; const text = o['answer'];
      if (typeof qid !== 'string' || !QID_RE.test(qid) || typeof text !== 'string' || [...text].length > PROBE_ANSWER_MAX_CHARS || answers.has(qid)) {
        return refuseRoute(reply, 'bad-request', { detail: `an answer is { id, answer }: each id once, each answer at most ${PROBE_ANSWER_MAX_CHARS} characters` });
      }
      answers.set(qid, text);
    }
    const g = await gate(req, reply, 'probe-answer', { sessionId: id, uuid: b['byUuid'] as string, uuidField: 'byUuid' });
    if (g.kind === 'refused' || g.kind === 'replay') return reply;
    const coord = deps.coord;
    if (coord === undefined) return refuseRoute(reply, 'unavailable');

    const round = coord.probeRoundRows(roundId, id);
    if (!round.ok) return refuseRoute(reply, 'unmeasured', { detail: 'could not check: continuity_probes could not be read' });
    const first = round.rows[0];
    if (first === undefined) return refuseRoute(reply, PROBE_REFUSALS.noneOpen, { detail: `no probe round of yours is ${roundId}` });
    const asked = new Set(round.rows.map((r) => r.qid));
    const stray = [...answers.keys()].filter((q) => !asked.has(q));
    if (stray.length > 0) return refuseRoute(reply, 'bad-request', { detail: `round ${roundId} asks no ${stray.join(', ')}` });
    // An answer copied from a masked choice is graded masked, one given whole from memory against the stored question.
    const graded = gradeAnswers(round.rows, answers, mask);
    const last = coord.lastContinuityRead(id);
    const lastRead: LastRead = last.ok ? { kind: 'read', at: last.at } : { kind: 'unmeasured' };
    const answeredAt = deps.wall();
    const ledger = ledgerFactsOf({ designation: designationReadOf(coord), callerId: id, ledgerWritten: READ_LEDGER_WRITTEN, reads: deps.operatorModel?.()?.readsBetween?.(LEDGER_SESSION_CALLERS, first.askedAt, answeredAt) ?? null });
    const book = bookOf(lastRead, first.askedAt, ledger);
    // `answerRound` compares and sets on every question being unanswered: a round answered already is refused there.
    const w = coord.answerRound(roundId, id, graded, book, answeredAt);
    if (!w.ok) {
      return w.kind === 'closed' ? refuseRoute(reply, PROBE_REFUSALS.closed, { detail: `round ${roundId} was answered or closed already` })
        : refuseRoute(reply, 'write-failed', { detail: 'continuity_probes could not be written' });
    }
    return reply.code(200).send({
      ok: true, roundId, verdict: roundVerdict(graded.map((g) => g.grade), first.roundUnmeasured),
      grades: graded.map((g) => ({ id: g.qid, grade: g.grade })), book,
    });
  });
}

/** The read door's facts for `noRoundAnswer` (wave 350): the caller's live generation, the newest of its that has not ended (as
 *  `openProbeRound` finds it; `sessionLiveGeneration`, the one lookup the prompt route and the Renew now door share), with its
 *  `state` column; null when it has none. A `carded` one also carries its failed start rounds, how many start rounds it was
 *  asked, its deadline and its card read (`cardReadOfStart`, the lane's own read; review 5311). A `probing` one carries its
 *  failed start rounds, its rounds and, after a failed round, when its card was last read (`cardReadOfStart`'s `at`, as the
 *  lane's `probeSchedule` reads it; wave 351, A). The card read is made only in those two cases. A read that fails answers
 *  `unread` with what failed, so the door reports it rather than guessing. */
function noRoundFactsOf(coord: Pick<CoordStore, 'liveGenerations' | 'probeRows' | 'cardReadOfStart'>, sessionId: string):
  { readonly kind: 'read'; readonly value: NoRoundFacts | null } | { readonly kind: 'unread'; readonly what: string } {
  const gens = coord.liveGenerations();
  if (!gens.ok) return { kind: 'unread', what: 'continuity_generations' };
  const g = sessionLiveGeneration(gens.rows, sessionId);
  if (g === null) return { kind: 'read', value: null };
  const rows = coord.probeRows(g.id);
  if (!rows.ok) return { kind: 'unread', what: 'continuity_probes' };
  const rounds = roundsOf(rows.rows);
  if (g.state === 'probing') {
    // Before any failed round the rule asks no card read, so none is made (and none can fail). Nor once the start round for
    // this step stands, answered or not: `startRoundOpens` answers from the rounds alone then (wave 354, A3).
    if (g.probeRounds === 0) {
      return { kind: 'read', value: { state: 'probing', probeRounds: 0, rounds, cardReadAt: { kind: 'unmeasured', why: 'not read: no failed start round to re-read after' } } };
    }
    if (rounds.filter((r) => r.kind === 'start')[g.probeRounds] !== undefined) {
      return { kind: 'read', value: { state: 'probing', probeRounds: g.probeRounds, rounds, cardReadAt: { kind: 'unmeasured', why: 'not read: the start round for this step stands' } } };
    }
    const card = coord.cardReadOfStart(g.startId);
    if (!card.ok) return { kind: 'unread', what: 'continuity_card_reads' };
    return { kind: 'read', value: { state: 'probing', probeRounds: g.probeRounds, rounds, cardReadAt: { kind: 'measured', value: card.read?.at ?? null } } };
  }
  if (g.state !== 'carded') return { kind: 'read', value: { state: g.state } };
  const card = coord.cardReadOfStart(g.startId);
  if (!card.ok) return { kind: 'unread', what: 'continuity_card_reads' };
  const cardRead = card.read === null ? null : { current: card.read.current, at: card.read.at };
  const counts = { probeRounds: g.probeRounds, startRounds: rounds.filter((r) => r.kind === 'start').length };
  return { kind: 'read', value: { ...counts, state: 'carded', deadlineAt: g.deadlineAt, cardRead } };
}

/** The settle step's acts (Task 9), on the serialiser: read the designation, the newest start with its report and the carry,
 *  and the workspace; ask `sandboxVerdict` and `sandboxSettle`; then `go-live` calls the designation's `live` writer, and
 *  `fail-pending` records `overlord-sandbox-unmet` with its stop owed and drains it (the profile digest cleared, then the
 *  stop). An unreadable read acts on nothing. A refused go-live is logged and the attempt stays pending. After a recorded
 *  failure, a failed stop is logged and the stop stays owed on the row. When the record itself is refused or throws, the body
 *  is stopped through the drain as unrecorded: no row owes that stop, and a failed stop there is logged as a residual
 *  (review 3366 F11). Every
 *  check runs again inside the serialiser on each call, so a call for a report that is no longer the newest start's, for a
 *  start with no stored report, or for another session or generation, acts on nothing. It is the one settle path: the loads
 *  door calls it after its answer, and designation B's deadline sweep re-runs it from the stored report (ruled in fix
 *  round 1), with these same ports and writers. A rebind's go-live drains the old body it unbound. */
export function settleLoads(port: SandboxSettlePort, coord: Pick<CoordStore, 'startLoadsOfNewestStart'>, id: string, startId: number,
  wall: () => number): Promise<SettleOutcome> {
  return port.serial(async () => {
    let act: SettleOutcome['act'] = 'threw';
    try {
      act = await settleOnce(port, coord, id, startId, wall);
    } catch (e) {
      console.warn(`ccrc-server: the sandbox settle for ${id} threw: ${e instanceof Error ? e.message : String(e)}`);
    }
    // A settle that decided nothing on evidence it could not trust says so (review 3366 F5); it still acts on nothing.
    if (act === 'stale' || act === 'unread') console.warn(`ccrc-server: the sandbox settle for ${id} (start ${startId}) decided nothing: ${SETTLE_IDLE_WHY[act]}`);
    const outcome = { sessionId: id, startId, act };
    port.settled?.(outcome);
    return outcome;
  });
}

/** What a settle of `id` would read, for the deadline sweep's decider (`overlordDesignation.ts#pendingDeadlineOf`, designation B):
 *  the newest start's stored report, with that start's generation and whether the sandbox check holds on it, through the same
 *  reads and the same `sandboxVerdict` as `settleOnce`; no stored report yet; or a read that failed. It writes nothing. */
export async function settleFactOf(port: Pick<SandboxSettlePort, 'expected' | 'workspaceOf'>,
  coord: Pick<CoordStore, 'startLoadsOfNewestStart'>, id: string): Promise<SettleFact> {
  const expected = port.expected();
  const newest = coord.startLoadsOfNewestStart(id);
  if (expected === null) return { kind: 'unread', why: 'the expected surface is not listed' };
  if (!newest.ok) return { kind: 'unread', why: newest.detail };
  const n = newest.newest;
  if (n === null || n.report === null) return { kind: 'no-report' };
  const held = sandboxVerdict(expected, n.report, await port.workspaceOf(id), n.carry).engaged;
  return { kind: 'reported', sessionId: id, startId: n.start.id, generation: n.start.rowIncarnation, held };
}

/** Why a settle that read evidence it could not trust decided nothing: the words of its one log line. */
const SETTLE_IDLE_WHY = {
  stale: 'its evidence changed during the registry read',
  unread: 'the expected surface, the designation or the newest start could not be read',
} as const;

async function settleOnce(port: SandboxSettlePort, coord: Pick<CoordStore, 'startLoadsOfNewestStart'>, id: string, startId: number,
  wall: () => number): Promise<SettleOutcome['act']> {
  const expected = port.expected();
  const read = port.read();
  const newest = coord.startLoadsOfNewestStart(id);
  if (expected === null || read.kind === 'unmeasured' || !newest.ok) return 'unread';
  if (newest.newest === null) return 'none';
  const n = newest.newest;
  // A newest start with no stored report has nothing to settle: a re-run before its report lands decides nothing (review 3325 F2).
  if (n.report === null) return 'no-report';
  // The account is read beside the workspace, before the evidence is re-checked, so no await follows that check (review 3346 F3).
  const [workspace, lane] = await Promise.all([port.workspaceOf(id), laneOrNull(port, id)]);
  // The start and loads doors write outside the serialiser: evidence that changed during that await is obsolete (review 3346 F3).
  const after = coord.startLoadsOfNewestStart(id);
  const again = port.read();
  if (!after.ok || again.kind === 'unmeasured') return 'unread';
  if (!settleEvidenceStands({ designation: read, newest: n }, { designation: again, newest: after.newest })) return 'stale';
  const verdict = sandboxVerdict(expected, n.report, workspace, n.carry);
  const act = sandboxSettle(read, startId, n.start, verdict);
  if (act.kind === 'go-live') {
    const g = port.goLive(act.sessionId, act.generation, wall());
    // A lane attempt that found the start consent off at go-live ended `consent-off` in that transaction, its stop owed: drained
    // here, on the serialiser, like a failed check's (auto-start PR 3, D-9342).
    if (g.ok && g.failed === 'consent-off') {
      console.warn(`ccrc-server: the sandbox check held for ${act.sessionId}, but the start consent was no longer on at go-live; stopping it`);
      await port.drain(act.sessionId, false);
      return 'consent-off';
    }
    // A rebind's go-live put the old body on `stopsOwed` in its own transaction; it is drained here, on the serialiser (plan
    // Task 6, review F4): markers off, its set and digest cleared, then the stop. A stop that fails stays owed for the sweep.
    if (g.ok && typeof g.previous === 'string') await port.drain(g.previous, false);
    if (g.ok) return 'go-live';
    console.warn(`ccrc-server: the sandbox check held for ${act.sessionId}, but it could not go live: ${g.detail ?? 'refused'}`);
    return 'refused';
  }
  if (act.kind === 'fail-pending') {
    console.warn(`ccrc-server: the sandbox check failed for ${act.sessionId} (${act.properties.map((p) => `${p.property}: ${p.detail}`).join('; ')}); stopping it`);
    // The attempt's identity is the one `sandboxSettle` measured (the pending session, its generation, the newest start). A
    // record that is refused, and one that throws, each still stop that body through the drain as unrecorded: no stop owed,
    // and the record is not retried (review 3346 F1, review 3366 F7). `changed: false` alone (no longer pending) stops nothing.
    // The failed start's own account hold (renewal readings G, ticket first-start-failure-holds-its-account): the one decider,
    // `holdOfStart`, over the verdict this settle holds and the account the body runs on, handed to the record, which writes it
    // through the one hold writer in its own transaction. An unknown account holds nothing; the failure and its stop go on.
    const h = holdOfStart(verdict, lane);
    let f: ReturnType<SandboxSettlePort['failPending']>;
    try {
      f = port.failPending(act.sessionId, wall(), h.kind === 'hold' ? { lane: h.lane, startId: n.start.id } : undefined);
    } catch (e) {
      console.warn(`ccrc-server: the failed attempt of ${act.sessionId} could not be recorded (it threw: ${e instanceof Error ? e.message : String(e)}); stopping it unrecorded`);
      await port.drain(act.sessionId, true);
      return 'fail-threw';
    }
    if (!f.ok) {
      console.warn(`ccrc-server: the failed attempt of ${act.sessionId} could not be recorded; stopping it unrecorded`);
      await port.drain(act.sessionId, true);
      return 'fail-refused';
    }
    if (f.changed === false) return 'fail-noop';
    if (f.held !== undefined && !f.held.ok) console.warn(`ccrc-server: the account hold for the failed start ${n.start.id} could not be written; the failure stands`);
    else if (f.held?.changed === true && h.kind === 'hold') console.warn(`ccrc-server: the Overlord's start ${n.start.id} loaded what its launch profile does not list from ${h.lane}'s own configuration; ${h.lane} is held out of its ordered list until the operator clears it`);
    await port.drain(act.sessionId, false);
    return 'fail-pending';
  }
  return 'none';
}

/** The port's account read, or null: absent, unmeasured or thrown, the failed start's account is unknown and holds nothing. */
async function laneOrNull(port: Pick<SandboxSettlePort, 'laneOf'>, id: string): Promise<string | null> {
  try { return (await port.laneOf?.(id)) ?? null; } catch { return null; }
}
