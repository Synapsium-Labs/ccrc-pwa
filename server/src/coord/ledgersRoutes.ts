// Programme ledgers (plan PL3): the coordinator's routes for operator items and goals. L4 delivery, context
// Coordination: it parses a request, asks the store, and answers; every decision it relies on is somewhere else
// (`nextItemState` in `shared/ledgers.ts` decides a move, `claimsProgramme` decides ownership, `isSpecPath` and
// `isSlotSlug` decide shapes). The box-token routes of this file are LANES for `box-token-census.test.ts`, which reads
// this file as a lane source of its own beside `coord/routes.ts`, `update/routes.ts` and `token/routes.ts`: the routes
// are registered from `registerCoordRoutes`, but their handlers live here so `routes.ts` does not take another
// 400 lines (ARCH-01, `growth-check`).
//
// The OPERATOR'S routes (plan PL4) are in the same file, registered by `registerLedgerOperatorRoutes` from `server.ts`
// beside `/api/digest/correct`: session-gated only (they sit behind the auth gate when it is armed), no box token, except the goals read (D-8126), which takes a
// session OR the box token and is a lane of the census. One of them,
// `PUT /api/items/:id/secret` (plan PL6), is a credential act and takes the account gate with a step-up as well. They are
// the doors `box-token-census.test.ts` names as session-only, and they decide nothing themselves: a move is `nextItemState`'s,
// the stale label is `itemIsStale`'s (L1, `shared/ledgers.ts`), and ONE builder, `viewOfItem`, makes an `ItemView` for the
// routes of both lanes and for the `/ws/fleet` frame.
//
// THE ORDER EVERY ROUTE KEEPS (plan PL3 Step 3): the box token before any `await`; the body's shape; attribution
// (`byId`/`byUuid`); ownership (`claimsProgramme(byId, program)`, else 403 `not-your-programme`; a throw from it, an
// unreadable run series, is 503 `run-unreadable`, never a bare 500); the decider; the write; the emit; the answer. A
// refusal at any step writes nothing and emits nothing.
//
// A coordinator writes only its own programme's ledgers (spec §3.4): an item route also checks the ITEM's programme, so a
// coordinator acting on another programme's item is `not-your-programme`. A secret's value never reaches these routes
// (spec §5): the item names a slot, never a path.
import { OPERATOR_UNMEASURED, type ProgrammeActor } from './programmeLifecycleStore.js';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Bus } from '../bus.js';
import type { NoticeSink } from '../notice.js';
import { refuseRoute } from '../refuse.js';
import type { GateDecision } from '../auth/gate.js';
import { MAIL_TOKEN_HEADER, checkMailToken, type BoxTokenHolder } from './token.js';
import { LEDGER_ROUTE_REFUSALS, type RouteRefusal } from '../../../shared/refusal.js';
import {
  ABANDON_REQUESTED_PREFIX, ANSWER_MAX, ITEM_KINDS, ITEM_OPTIONS_MAX, ITEM_STEPS_MAX, ITEM_TEXT_MAX, ITEM_TITLE_MAX, NEEDED_BY_LEVELS, RECOMMEND_WHY_MAX, SECRET_VALUE_MAX,
  SOON_LABEL_MAX,
  actAbandons, doneWhenOf, earlierTickBlocks, isCloseRefusedAction, parseItemActBody, refusedCloseDetail, isEndRunAction, isLaneArmItemAction, isReleaseReviewAction, isOneLine, isSecretValue, isSlotSlug, isSpecPath, itemIsStale,
  laneArmItemAction, nextItemState, outsideDocLink, parseGoalsVersion, secretAnswer, secretTailOf,
  type CoordinatorPresence, type GoalsRead, type ItemAction, type ItemKind, type ItemView, type LaneArmItemAction, type NeededBy, type SecretRemoveAnswer,
  type StoredSecret, type StoredSecretsAnswer, type WaitingView,
} from '../../../shared/ledgers.js';
import { ASK_CLASS_LANE, LANE_ARM_LANES, isLaneArmChoice, isLaneArmLane, type LaneArmChoice, type LaneArmLane } from '../../../shared/lane-arm.js';
import { classMixOf, classToStore, readStatedClass, readStatedEffect } from './askClass.js';
import type { CoordStore, ItemEventRow, ItemRow, SessionRebind } from './store.js';
import type { IncarnationRead, RegistryUuidRead, TickRebindVerdict } from './incarnationRebindPolicy.js';
import { isDegradedRenewalItem } from '../continuity/renewalFeed.js';
import { operatorWasShown } from './ledgersStore.js';
import { laneArmRowViewOf } from './laneArm.js';
import { sendLaneArmRefusal, writeLaneArm } from './laneArmAnswer.js';
import {
  decideSwitchItemAct, switchItemDeclinedMail, switchItemDeclineNote, switchItemDoneMail, switchItemDoneNote, switchItemRaiseRefusal,
  switchItemTickDetail,
} from './switchItem.js';
import type { CoordRoutesHandle } from './routes.js';
import type { CloseOutcome } from './close.js';
import { TERMINAL_RUN_STATES } from '../../../shared/api.js';
import { endRequestEndedMail, itemMailSubject, tickMail } from './ledgersMail.js';
import { callViewOf } from './coordCalls.js';
import { actsInOf, callsFor, operatorActsSince } from './callsFor.js';
import { insertSystemMailTx } from './rundefsTx.js';
import { programmeRequestVerdict } from './requestMail.js';
import type { PlanStorePort } from './planStore.js';
import type { PlanEndOutcome } from '../../../shared/plan.js';
import { parseRankWrite, type PortfolioView } from '../../../shared/portfolio.js';
import { portfolioFor } from './portfolio.js';
import { parseRulePairBody, standingPairWire, type PortfolioPairsWire } from '../../../shared/programmeFacts.js';
import { pairRateOf, pairRateSince, pairRulingVerdict, pairsForOperator } from './overlaps.js';
import type { SpendUsageRead } from './portfolioStore.js';
import type { LiveAskRead } from './ports.js';
import { deviceActor } from '../ccdargv.js';
import type { CallerIdentity } from '../auth/callerIdentity.js';
import { consoleSubject } from '../auth/attributionIdentity.js';
import { parseAnswerMarkWrite } from '../../../shared/answerMarks.js';
import { DARK_MARK_ACTOR, askListsView, itemMarkable, itemMarksView, markViewOf, type ItemMarkRead, type Markable } from './answerMarks.js';
import type { AnswerMarksRead } from './answerMarkStore.js';
import { askForMark, markableAsks, parkedApprovalsView } from './questions.js';
import { credentialBodyRoute, noStoreRoute, type AccountGate } from '../accounts/gate.js';
import {
  OperatorSecretNameCollides, OperatorSecretStoredUnrecorded, SLOT_WAIT_MS, operatorSecretLaneId, slotChains, operatorSlotNamesValid, readOperatorSecretMeta, readStoredSecrets,
  removeOperatorSecret, programmeChainKey, sweepOperatorSecretTemps, writeOperatorSecret, type OperatorSecretMeta, type OperatorSecretState,
  type RegisterSecret,
} from './ledgersSecrets.js';
import type { BoundRowRef } from './pushOutboxStore.js';
import { WAITING_URL } from '../pushOutbox.js';
import { itemBoundOf, type OutboxView } from '../pushSender.js';
import type { OtherLane } from './otherLanes.js';
import { isEndProgrammeAction } from '../../../shared/ledgers.js';
import { itemPlainText } from '../../../shared/itemText.js';
import { isEnded } from '../../../shared/programmeLifecycle.js';
import { parseEndProposal, programmeDoors, raiseEndProposal, type ProgrammeDoorPorts } from './programmeLifecycleRoutes.js';

/** What the coordinator routes need. `requireMailToken` and `requireAttribution` are `registerCoordRoutes`'s own closures,
 *  handed in rather than rebuilt, so the gate and the sender check are one implementation for every lane. */
export interface LedgerCoordinatorDeps {
  coord: CoordStore | undefined;
  requireMailToken: (req: FastifyRequest, reply: FastifyReply, route: string) => boolean;
  requireAttribution: (reply: FastifyReply, whoId: string, whoUuid: string, uuidField: 'byUuid', lane?: OtherLane) => Promise<boolean>;
  notice: NoticeSink;
  bus: Bus;
  now: () => number;
  /** The coordinator's presence as the server last measured it (`coordinatorPresenceIn` over the fleet frame it last
   *  broadcast and the ids of the registry listing it last took), for an item's stale label and for the duplicate guard. */
  presenceOf: (sessionId: string) => CoordinatorPresence;
  /** A secret item's slot state for its view (plan PL6): the coordinator learns only that it is set. */
  secretOf: SecretMetaOf;
  /** The push outbox (Overlord W1, Task 5): the sender's view, from which an item's bound write is built (`itemBoundOf`)
   *  and its bound send re-reads its source. Absent (a narrow test), an item writes no row and pushes as before. */
  outbox?: OutboxView | undefined;
}

/** A reason for `ruling` on a modification: the programme ledger's entry id or a short pointer, never prose. */
const RULING_MAX = 600;
/** The coordinator's note when it sends an item back (spec §3.3). */
const RETURN_NOTE_MAX = 600;
/** The sentence of one In short copy (spec §4). */
const IN_SHORT_MAX = 1200;

/** A slot's state (plan PL6): its metadata, `{setAt: null}` when it holds a value with no readable record (review 1416 F4),
 *  `{unreadable: true}` when its value file cannot be measured (review 1418 F2), or `null` when it holds no value:
 *  `readOperatorSecretMeta` over the server's `ccrcDir`. */
export type SecretMetaOf = (program: string, slot: string) => OperatorSecretState | null;
const NO_SECRETS: SecretMetaOf = () => null;

/** One item as the console reads it, with the stale verdict its builder measured and, for a secret item, its slot's state
 *  (never the value: the metadata holds none). */
export function itemViewOf(row: ItemRow, events: readonly ItemEventRow[], stale: boolean, secret: OperatorSecretState | null = null): ItemView {
  return {
    id: row.id, program: row.program, runId: row.runId, kind: row.kind, title: row.title, why: row.why, how: row.how,
    options: row.options, recommended: row.recommended, recommendedWhy: row.recommendedWhy,
    neededBy: row.neededBy, soonLabel: row.soonLabel, state: row.state, stale,
    raisedAt: row.raisedAt, tickedAt: row.tickedAt, closedAt: row.closedAt, answer: row.answer, note: row.note,
    secretSlot: row.secretSlot, action: row.action, revision: row.revision,
    secretSet: secret === null ? null
      : 'unreadable' in secret ? { unreadable: true }
        // `tail: ''` for a console from before the PL6 follow-up, which reads `tail` and would say "Ends in undefined" (review
        // 1418 F3): no character of the value, which is true of this state. No `masked`: it is not known (departure
        // pl6f-r1-unrecorded-state).
        : secret.setAt === null ? { at: null, tail: '' }
          : { at: secret.setAt, tail: secret.tail, masked: secret.masked, ...(secret.why === undefined ? {} : { why: secret.why }) },
    history: events.map((e) => ({ at: e.at, act: e.act, note: e.note, actor: e.actor })),
    // The ask list (collaboration spec §4.3): the stored class and its proof, copied; absent on an item from before the column.
    ...(row.operatorClass === null ? {} : { operatorClass: row.operatorClass }),
    ...(row.classProof === null ? {} : { classProof: row.classProof }),
    // The effect (delegated rulings spec §2.2): spread only when stored, so an older console reads nothing new (open question Q8).
    ...(row.effect === null ? {} : { effect: row.effect }),
  };
}

/** What an item's view is given of the operator's answer marks (Overlord W1, plan w1-delegation-marks.md Task 3, F13): the
 *  store's read of these rows, or `'none'` for the coordinator's box-token read (`GET /api/programmes/:slug/items`), which
 *  never carries a mark: a coordinator never sees the operator's unsure marks. Every operator answer passes a read, and
 *  `itemMarksView` (L1) decides whether the item carries the field. */
export type MarksOf = 'none' | AnswerMarksRead;
const NO_RECORDS = { couldAnswer: null, unsure: null } as const;
/** One row's marks from a read of many: its newest records (none: both `never`), or the read's failure. */
const marksOfRow = (marks: AnswerMarksRead, id: number): ItemMarkRead => (marks.ok ? { ok: true, ...(marks.newest.get(id) ?? NO_RECORDS) } : marks);

/** THE ONE BUILDER of an `ItemView` (plan PL4, review 1331 A3): the coordinator's list, the operator's routes and the
 *  `/ws/fleet` frame all come through here, so a label cannot differ between them. It MEASURES the inputs of `itemIsStale`
 *  (the newest tick mail's delivery state, the coordinator's presence) and hands them to that L1 decider; it decides
 *  nothing itself. Only a `checking` item is measured: an item with no coordinator at all reads `absent`. */
export function viewOfItem(
  coord: CoordStore, row: ItemRow, now: number, presenceOf: (sessionId: string) => CoordinatorPresence, secretOf: SecretMetaOf,
  marks: MarksOf,
): ItemView {
  let stale = false;
  if (row.state === 'checking') {
    const coordinator = coord.programmeCoordinator(row.program);
    // The newest tick mail by its subject alone, whoever it went to (review 1335 F2): a takeover leaves it unacknowledged.
    const mail = coord.newestTickMail(itemMailSubject(row));
    stale = itemIsStale({
      state: row.state, tickedAt: row.tickedAt, now,
      mail: mail === null ? 'none' : mail.state,
      coordinator: coordinator === null ? 'absent' : presenceOf(coordinator),
    });
  }
  const secret = row.kind === 'secret' && row.secretSlot !== null ? secretOf(row.program, row.secretSlot) : null;
  const view = itemViewOf(row, coord.itemHistory(row.id), stale, secret);
  if (marks === 'none') return view;
  const answerMarks = itemMarksView(row, now, marksOfRow(marks, row.id));
  return answerMarks === undefined ? view : { ...view, answerMarks };
}

/** The goals read's window on a programme's big calls (D-8126). */
const GOALS_BIG_CALLS_MAX = 20;

/** What waits on the operator, whole: every programme's open and checking items, the Recently cleared trail, and goals for
 *  each programme that holds an item or a spec pin (slug order). The read route and the live frame both answer this. */
/** The note an end-request item closes with when its run had closed before the operator's act reached it (spec §10, step 4). */
const RUN_ALREADY_CLOSED_NOTE = 'The run had already closed.';

export function waitingViewOf(
  coord: CoordStore, now: number, presenceOf: (sessionId: string) => CoordinatorPresence, liveAsk: LiveAskRead,
  secretOf: SecretMetaOf = NO_SECRETS,
): WaitingView {
  // A death between the operator's act and its item leaves an open end request on a closed run: the next read closes it.
  coord.settleEndRequestsOfClosedRuns(RUN_ALREADY_CLOSED_NOTE, now);
  const { open, cleared } = coord.itemsFor(null, now);
  // "Calls made for you" (Overlord W2 act reads, `callsFor.ts`): the coordinators' big calls and the Overlord's answers, decided
  // in one place, the answers in fields of their own.
  const callLists = callsFor({ view: 'operator' }, coord.bigCalls(),
    actsInOf(coord.answerActsIn(operatorActsSince(now), Number.MAX_SAFE_INTEGER)), now);
  const programmes = [...new Set([...open.map((i) => i.program), ...cleared.map((i) => i.program), ...coord.pinnedProgrammes()])].sort();
  // One read of every listed item's marks; a failed read gives each markable item `unmeasured` and never blocks the list.
  const marks = coord.answerMarksOf('item', [...open, ...cleared].map((r) => r.id));
  const items = open.map((r) => viewOfItem(coord, r, now, presenceOf, secretOf, marks));
  const clearedViews = cleared.map((r) => viewOfItem(coord, r, now, presenceOf, secretOf, marks));
  const asks = asksViewOf(coord, now, liveAsk);
  return {
    items,
    cleared: clearedViews,
    goals: programmes.map((p) => coord.goalsFor(p)),
    ...callLists,
    ...asks,
    ...parkedApprovalsView(coord, now),
    // The ask list's counts by class (D-9322): absent when the asks could not be read, so the console never reads a failed read
    // as zero; a failed mark read counts its rows `unmeasured`, never marked.
    ...(asks.asks === undefined ? {} : { classMix: classMixOf([...items, ...clearedViews], [...asks.asks, ...(asks.asksCleared ?? [])]) }),
  };
}

/** The asks the operator has, with their marks (answer marks B, plan Task 5): one read of the asks and one of their marks. A
 *  failed read of the asks leaves both lists absent, "this server cannot mark an ask now", never an empty list that reads as
 *  "none"; a failed mark read gives each row both marks `unmeasured`. Neither blocks the list. */
function asksViewOf(coord: CoordStore, now: number, liveAsk: LiveAskRead): Pick<WaitingView, 'asks' | 'asksCleared'> {
  const targets = markableAsks(coord, now, liveAsk);
  if (!targets.ok) return {};
  const marks = coord.answerMarksOf('ask', targets.rows.map((a) => a.id));
  return askListsView(targets.rows, (id) => marksOfRow(marks, id));
}

/** One programme's goals read, once for every door (`GET /api/programmes/:slug/goals`): the pin and the programme's open items
 *  (`open` and `checking`, oldest first), each item cut to `id`, `kind`, `title` and `neededBy` (F1: nothing else of an item,
 *  and no secret's slot or state, leaves by this route). */
export function goalsReadOf(coord: CoordStore, slug: string, now: number): GoalsRead {
  return {
    goals: coord.goalsFor(slug),
    openItems: coord.itemsFor(slug, now).open.map((i) => ({ id: i.id, kind: i.kind, title: i.title, neededBy: i.neededBy })),
    bigCalls: coord.bigCallsFor(slug, GOALS_BIG_CALLS_MAX).map(callViewOf),
  };
}

type Body = Record<string, unknown>;
const isObject = (v: unknown): v is Body => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : null;
/** A text the body may leave out (D-8931; a do item's note). Three answers, told apart: no text (absent, `null`,
 *  or a text that is empty once trimmed), the text itself, trimmed, or a refusal (not a text, or longer than `max`, counted
 *  before the trim as `text` counts it). */
const optionalText = (v: unknown, max: number): { ok: true; text: string | null } | { ok: false } => {
  if (v === undefined || v === null) return { ok: true, text: null };
  if (typeof v !== 'string' || v.length > max) return { ok: false };
  const trimmed = v.trim();
  return { ok: true, text: trimmed === '' ? null : trimmed };
};
const posInt = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 ? v : null);

/** The attribution pair, from a body or a query. Both must be non-empty strings. */
const identityOf = (src: unknown): { byId: string; byUuid: string } | null =>
  isObject(src) && typeof src['byId'] === 'string' && src['byId'] !== '' && typeof src['byUuid'] === 'string' && src['byUuid'] !== ''
    ? { byId: src['byId'], byUuid: src['byUuid'] } : null;

/** The first violation in a raise body, or the fields ready to store. Bounds are PL1's constants. */
function parseRaise(b: Body):
  { ok: true; v: { runId: number | null; kind: ItemKind; title: string; why: string; how: string[]; options: string[] | null;
    recommended: number | null; recommendedWhy: string | null;
    neededBy: NeededBy; soonLabel: string | null; secretSlot: string | null;
    laneArm: { lane: LaneArmLane; target: LaneArmChoice } | null } } | { ok: false; detail: string } {
  const no = (detail: string) => ({ ok: false, detail }) as const;
  const kind = ITEM_KINDS.find((k) => k === b['kind']);
  if (kind === undefined) return no(`kind is one of ${ITEM_KINDS.join(', ')}`);
  const neededBy = NEEDED_BY_LEVELS.find((n) => n === b['neededBy']);
  if (neededBy === undefined) return no(`neededBy is one of ${NEEDED_BY_LEVELS.join(', ')}`);
  const title = text(b['title'], ITEM_TITLE_MAX);
  if (title === null) return no(`title is 1 to ${ITEM_TITLE_MAX} characters`);
  const why = text(b['why'], ITEM_TEXT_MAX);
  if (why === null) return no(`why is 1 to ${ITEM_TEXT_MAX} characters`);
  const rawHow = b['how'];
  if (!Array.isArray(rawHow) || rawHow.length > ITEM_STEPS_MAX) return no(`how is a list of at most ${ITEM_STEPS_MAX} steps`);
  const how = rawHow.map((s) => text(s, ITEM_TEXT_MAX));
  if (how.some((s) => s === null)) return no(`each step of how is 1 to ${ITEM_TEXT_MAX} characters`);
  let options: string[] | null = null;
  if (b['options'] !== undefined && b['options'] !== null) {
    const raw = b['options'];
    if (!Array.isArray(raw)) return no('options is a list');
    const opts = raw.map((o) => text(o, ITEM_TITLE_MAX));
    if (opts.some((o) => o === null)) return no(`each option is 1 to ${ITEM_TITLE_MAX} characters`);
    options = opts as string[];
  }
  if (kind === 'decide') {
    if (options === null || options.length < 2 || options.length > ITEM_OPTIONS_MAX) return no(`a decide item carries 2 to ${ITEM_OPTIONS_MAX} options`);
  } else if (options !== null) {
    return no('only a decide item carries options');
  }
  // The recommendation (plan PL9, spec §3.2, D24): a decide item names the option its raiser recommends, by its 0-based index
  // among the options, and why it beats each alternative. Both are required of a decide item; a null is "not given", so on
  // any other kind null is the same as leaving them out, and anything else is refused.
  const given = (v: unknown): boolean => v !== undefined && v !== null;
  let recommended: number | null = null;
  let recommendedWhy: string | null = null;
  if (kind === 'decide') {
    const index = b['recommended'];
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= (options as string[]).length) {
      return no(`a decide item names the option it recommends: recommended is the 0-based index of one of its ${(options as string[]).length} options`);
    }
    recommended = index;
    recommendedWhy = text(b['recommendedWhy'], RECOMMEND_WHY_MAX);
    if (recommendedWhy === null) return no(`a decide item says why it recommends that option: recommendedWhy is 1 to ${RECOMMEND_WHY_MAX} characters`);
  } else if (given(b['recommended']) || given(b['recommendedWhy'])) {
    return no('only a decide item carries a recommendation (recommended and recommendedWhy)');
  }
  let secretSlot: string | null = null;
  if (b['secretSlot'] !== undefined && b['secretSlot'] !== null) {
    if (typeof b['secretSlot'] !== 'string') return no('secretSlot is a slug');
    secretSlot = b['secretSlot'];
  }
  if (kind === 'secret') {
    if (secretSlot === null || !isSlotSlug(secretSlot)) return no('a secret item names a slot: a lower-case slug of at most 40 characters, never a path');
  } else if (secretSlot !== null) {
    return no('only a secret item names a slot');
  }
  let soonLabel: string | null = null;
  if (b['soonLabel'] !== undefined && b['soonLabel'] !== null) {
    soonLabel = text(b['soonLabel'], SOON_LABEL_MAX);
    if (soonLabel === null) return no(`soonLabel is 1 to ${SOON_LABEL_MAX} characters`);
    if (neededBy === 'later') return no('a soonLabel goes with soon or blocking, not later');
  }
  let runId: number | null = null;
  if (b['runId'] !== undefined && b['runId'] !== null) {
    runId = posInt(b['runId']);
    if (runId === null) return no('runId is a positive integer when given');
  }
  // A switch item (overlord wave 311): a do item naming one Shadow lanes row and its target. This is the field's one reader;
  // the route checks the row, and the server writes the action. Absent or null: an ordinary item.
  let laneArm: { lane: LaneArmLane; target: LaneArmChoice } | null = null;
  if (b['laneArm'] !== undefined && b['laneArm'] !== null) {
    const raw = b['laneArm'];
    const shape = `laneArm is {lane, target}: lane one of ${LANE_ARM_LANES.join(', ')}, target live or shadow`;
    if (!isObject(raw) || Object.keys(raw).some((k) => k !== 'lane' && k !== 'target')) return no(shape);
    if (!isLaneArmLane(raw['lane']) || !isLaneArmChoice(raw['target'])) return no(shape);
    if (kind !== 'do') return no('only a do item names a Shadow lanes row to switch');
    laneArm = { lane: raw['lane'], target: raw['target'] };
  }
  return { ok: true, v: { runId, kind, title, why, how: how as string[], options, recommended, recommendedWhy, neededBy, soonLabel, secretSlot, laneArm } };
}

export function registerLedgerCoordinatorRoutes(app: FastifyInstance, deps: LedgerCoordinatorDeps): void {
  const bad = (reply: FastifyReply, detail: string) => refuseRoute(reply, 'bad-request', { detail });
  const notConfigured = (reply: FastifyReply) => refuseRoute(reply, 'not-configured');
  const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

  /** Ownership (spec §3.4): `claimsProgramme` or a refusal sent. Its throw (an unreadable run series, D-2545) is 503
   *  `run-unreadable`, so a coordinator with a row this box cannot represent is never told "not your programme" and never
   *  gets a bare 500 (review 1328 F3; `endDeadCoordinator.ts` maps the same reader the same way). */
  const owns = (coord: CoordStore, reply: FastifyReply, byId: string, byUuid: string, program: string): boolean => {
    try {
      if (coord.claimsProgramme(byId, program, byUuid)) return true;
    } catch (err) {
      refuseRoute(reply, 'run-unreadable', { detail: errText(err) });
      return false;
    }
    refuseRoute(reply, LEDGER_ROUTE_REFUSALS.notYourProgramme, { detail: `${byId} is not the coordinator of programme ${program}` });
    return false;
  };

  /** Every successful write tells the live frame to re-read (PL4's listener); it carries no payload. */
  const changed = (): void => { deps.bus.emit('waiting'); };

  /** A blocking item must reach the operator. It is a `coord` notice with no session: a `run` notice naming the
   *  coordinator's session is held back while the operator views that session, and a `run` notice with an empty
   *  session is the review-cap notice's shape alone (D-6911). `push` names its two rowless arms apart (review 2150 F9):
   *  `held`, an item held at its raise, gets nothing now (the held drain stamps it at `heldUntil`), and `unwired`, a
   *  composition with no push outbox, sends today's unbound push. */
  const pushBlocking = (item: ItemRow, push: { readonly row: BoundRowRef } | 'held' | 'unwired'): void => {
    if (push === 'held') return;
    // `url` is the list a tap opens (review 1331 F1; review 1332 F6 measured that `opts.url` reaches `sendPush`). The feed
    // row gets no target: `NotifyEvent` carries no url and widening it is not this programme's. With the push outbox the
    // item's row, written by its move, carries the copy (`itemPushPayload`), and the funnel sends that row (I2).
    const outbox = deps.outbox;
    deps.notice({ kind: 'coord', sessionId: '', runId: item.runId, title: 'Waiting on you', body: itemPlainText(item.title) }, 'push',
      push === 'unwired' || outbox === undefined ? { tag: `item-${item.id}`, url: WAITING_URL } : { bound: {
        row: { id: push.row.id, source: 'item', sourceId: item.id }, due: push.row.due, viewing: push.row.viewing, settledOf: outbox.settledOf,
      } });
  };

  /** The refusal of a text that links a document outside the console (`outsideDocLink`, spec D28): the raise route's and the
   *  return route's, as the console draws both through `linkRuns` (review 1466 F5). */
  const refuseOutsideDocLink = (reply: FastifyReply, address: string) => refuseRoute(reply, LEDGER_ROUTE_REFUSALS.outsideDocLink, {
    detail: `${address} links a document outside the console: write its repository path (docs/superpowers/specs/<file>.md), which the console opens in the Docs reader`,
  });

  // ── raise, and read a programme's items ────────────────────────────────────────────────────────────────────────────

  app.post('/api/programmes/:slug/items', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/programmes/:slug/items')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const slug = (req.params as { slug: string }).slug;
    const body = req.body;
    const who = identityOf(body);
    if (who === null) return bad(reply, 'byId and byUuid are required strings');
    const parsed = parseRaise(body as Body);
    if (!parsed.ok) return bad(reply, parsed.detail);
    // The class (the ask list, collaboration spec 2026-12-01 §4.3): `operatorClass` with O7's `notInferable` or O8's
    // `reservedBy`, read by the one decider the release door reads too; a wrong class, an N code (D-9316) or a missing proof is
    // refused here, before any write, in shadow as in live. A `secret` item is O4 by its kind (D-9317).
    const b = body as Body;
    const stated = readStatedClass({ cls: b['operatorClass'], notInferable: b['notInferable'], reservedBy: b['reservedBy'] }, parsed.v.kind);
    if (!stated.ok) return refuseRoute(reply, stated.why, { detail: stated.detail });
    // The effect (delegated rulings spec 2026-12-02 §2.3; plan 2026-12-04-dr-stated-none-effect.md Task 4), read after the class it
    // goes with by the one decider: a stated none needs `pick-option`, which needs a stated none on a `decide` item. Refused
    // here, before any write, in shadow as in live.
    const stateEffect = readStatedEffect({ effect: b['effect'] }, parsed.v.kind, stated.stated);
    if (!stateEffect.ok) return refuseRoute(reply, stateEffect.why, { detail: stateEffect.detail });
    // A link to a document is its repository path, which the console opens in the Docs reader (desktop-polish PL10, D-7952;
    // spec D28): an artifact page or an outside document server in any field the operator reads is refused before any write.
    const outside = outsideDocLink([parsed.v.title, parsed.v.why, ...parsed.v.how, ...(parsed.v.options ?? []),
      ...(parsed.v.recommendedWhy === null ? [] : [parsed.v.recommendedWhy]), ...(parsed.v.soonLabel === null ? [] : [parsed.v.soonLabel]),
      ...(stated.stated === null || stated.stated.proof === null ? [] : [stated.stated.proof])]);
    if (outside !== null) return refuseOutsideDocLink(reply, outside);
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid', 'itemRaise'))) return;
    if (!owns(coord, reply, who.byId, who.byUuid, slug)) return;
    const v = parsed.v;
    if (v.runId !== null) {
      const read = coord.run(v.runId);
      if (!read.ok) return refuseRoute(reply, 'run-unreadable', { detail: read.detail });
      if (read.run === null) return refuseRoute(reply, 'unknown-run', { detail: `no run ${v.runId}` });
      if (read.run.program !== slug) return bad(reply, `run ${v.runId} belongs to another programme`);
    }
    // A switch item (overlord wave 311): the row it names must not already read the target, must be readable, and must not be
    // gated for Live (`switchItemRaiseRefusal`, L1); and no other open switch item may name it. No await from here to the raise,
    // so the read and the write are one step.
    const { laneArm, ...fields } = v;
    let action: ItemAction | null = null;
    if (laneArm !== null) {
      const refused = switchItemRaiseRefusal(laneArmRowViewOf(laneArm.lane, coord.laneArmSetting(laneArm.lane)), laneArm.target);
      if (refused !== null) {
        return refuseRoute(reply, refused.why, { detail: refused.detail });
      }
      const open = coord.openLaneArmItems().find((i) => isLaneArmItemAction(i.action) && i.action.lane === laneArm.lane);
      if (open !== undefined) {
        return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.switchItemOpen, { id: open.id, detail: `item ${open.id} already asks to switch ${laneArm.lane}` });
      }
      action = laneArmItemAction(laneArm.lane, laneArm.target);
    }
    // The class to store: none stated is `class-required` while the `ask-class` row is live, and `unclassed` while it is shadow
    // (§4.5, D-9318). No await from this read to the raise.
    const store = classToStore(stated.stated, laneArmRowViewOf(ASK_CLASS_LANE, coord.laneArmSetting(ASK_CLASS_LANE)).live);
    if (!store.ok) return refuseRoute(reply, store.why, { detail: store.detail });
    const now = deps.now();
    const input = {
      program: slug, raisedBy: who.byId, ...fields, ...(action === null ? {} : { action }),
      operatorClass: store.cls, classProof: store.proof, effect: stateEffect.effect,
    };
    const { id, row } = deps.outbox === undefined ? { id: coord.raiseItem(input, now), row: null }
      : coord.raiseItemReached(input, now, 'coordinator', itemBoundOf(deps.outbox.deps, fields, 'reach'));
    if (v.neededBy === 'blocking') {
      pushBlocking(coord.itemById(id) as ItemRow, deps.outbox === undefined ? 'unwired' : row === null ? 'held' : { row });
    }
    changed();
    // The stored action rides the answer, so a coordinator on a server that does not know `laneArm` reads `null` (wave 311).
    return reply.code(200).send({ ok: true, id, action });
  });

  app.get('/api/programmes/:slug/items', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'GET /api/programmes/:slug/items')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const slug = (req.params as { slug: string }).slug;
    const who = identityOf(req.query);
    if (who === null) return bad(reply, 'byId and byUuid are required query values');
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid'))) return;
    if (!owns(coord, reply, who.byId, who.byUuid, slug)) return;
    const { open, cleared } = coord.itemsFor(slug, deps.now());
    return reply.code(200).send({ ok: true, items: [...open, ...cleared].map((r) => viewOfItem(coord, r, deps.now(), deps.presenceOf, deps.secretOf, 'none')) });
  });

  // ── one item: confirm, send back, withdraw, and the blocking switch ─────────────────────────────────────────────────

  /** The head of the four item routes below (each has checked the token): the id, the body's identity and attribution. It
   *  decides NO ownership: attribution is the route's last await, and `ownedItem` reads and checks the item after it. Returns
   *  the caller's id, or null with the refusal sent. */
  const itemHead = async (req: FastifyRequest, reply: FastifyReply):
    Promise<{ id: number; byId: string; byUuid: string; body: Body } | null> => {
    const rawId = (req.params as { id: string }).id;
    const id = /^[1-9][0-9]{0,15}$/.test(rawId) ? Number(rawId) : null;
    const body = req.body ?? {};
    const who = identityOf(body);
    if (id === null) { bad(reply, 'the item id is a positive integer'); return null; }
    if (who === null) { bad(reply, 'byId and byUuid are required strings'); return null; }
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid'))) return null;
    return { id, byId: who.byId, byUuid: who.byUuid, body: body as Body };
  };

  /** The item and its OWN programme's ownership, or null with the refusal sent. SYNCHRONOUS, and called right before the
   *  write with no await between them, so the ownership a route acts on is the ownership it read. */
  const ownedItem = (coord: CoordStore, reply: FastifyReply, head: { id: number; byId: string; byUuid: string }): ItemRow | null => {
    const item = coord.itemById(head.id);
    if (item === null) { refuseRoute(reply, 'unknown-item', { detail: `no item ${head.id}` }); return null; }
    if (!owns(coord, reply, head.byId, head.byUuid, item.program)) return null;
    return item;
  };

  /** A move by the coordinator. The programme has an open run by construction (`claimsProgramme` held), and only
   *  `dismiss` reads that, so the context says what is true. */
  const move = (coord: CoordStore, reply: FastifyReply, item: ItemRow, act: 'confirm' | 'return' | 'withdraw', note: string | null, byId: string | null = null) => {
    // A withdrawn end request tells its asker, in the move's own transaction (A22). The coordinator's own request tells nobody.
    if (act === 'withdraw' && isActing(coord, item.id)) return refuseRoute(reply, 'not-open', { detail: ACT_IN_FLIGHT_DETAIL(item.id) });
    const ending = act === 'withdraw' && isEndRunAction(item.action) ? item.action : null;
    const asker = ending !== null && item.raisedBy !== byId ? item.raisedBy : null;
    const res = asker !== null && ending !== null
      ? coord.moveItemWithMail(item.id, act, 'coordinator', {}, deps.now(), { programmeHasOpenRun: true }, (moved) => {
        const endedMail = endRequestEndedMail(moved, ending.runId, 'withdrawn');
        return insertSystemMailTx(coord, null, { fromId: 'coordinator', toId: asker, runId: null, kind: 'status', subject: endedMail.subject, body: endedMail.body });
      })
      : coord.moveItem(item.id, act, 'coordinator', act === 'return' ? { note } : {}, deps.now(), { programmeHasOpenRun: true });
    if (!res.ok) return refuseRoute(reply, res.why, { detail: `item ${item.id} cannot be ${act === 'return' ? 'returned' : act === 'confirm' ? 'confirmed' : 'withdrawn'} from here` });
    changed();
    return reply.code(200).send({ ok: true });
  };

  app.post('/api/items/:id/confirm', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/items/:id/confirm')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const head = await itemHead(req, reply);
    if (head === null) return;
    const item = ownedItem(coord, reply, head);
    if (item === null) return;
    return move(coord, reply, item, 'confirm', null);
  });

  app.post('/api/items/:id/return', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/items/:id/return')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const noteIn = isObject(req.body) ? req.body['note'] : undefined;
    const note = text(noteIn, RETURN_NOTE_MAX);
    // The note is checked ahead of attribution, as the body's shape is (the order the plan names); a missing note
    // reaches here as null and is refused before any item is read.
    if (isObject(req.body) && note === null) return bad(reply, `a returned item needs a note of 1 to ${RETURN_NOTE_MAX} characters`);
    // The console draws the note through `linkRuns` ("sent back: …"), so it is held to the raise route's rule (spec D28; review
    // 1466 F5): of the coordinator's other notes, a confirm and a withdraw take none, and no tick answer or modification text is
    // drawn through it.
    const outside = note === null ? null : outsideDocLink([note]);
    if (outside !== null) return refuseOutsideDocLink(reply, outside);
    const head = await itemHead(req, reply);
    if (head === null) return;
    const item = ownedItem(coord, reply, head);
    if (item === null) return;
    return move(coord, reply, item, 'return', note);
  });

  app.post('/api/items/:id/withdraw', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/items/:id/withdraw')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const head = await itemHead(req, reply);
    if (head === null) return;
    const item = ownedItem(coord, reply, head);
    if (item === null) return;
    // Programme lifecycle W2 (spec §5's withdraw row): the bound coordinator withdraws its end proposal, recorded as `end-withdrawn`.
    if (isEndProgrammeAction(item.action)) {
      if (!coord.withdrawProgrammeEnd(item, head.byId, deps.now())) return refuseRoute(reply, 'not-open', { detail: `item ${item.id} cannot be withdrawn from here` });
      changed();
      return reply.code(200).send({ ok: true });
    }
    return move(coord, reply, item, 'withdraw', null, head.byId);
  });

  app.post('/api/items/:id/blocking', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/items/:id/blocking')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const flag = isObject(req.body) ? req.body['blocking'] : undefined;
    if (isObject(req.body) && typeof flag !== 'boolean') return bad(reply, 'blocking is true or false');
    const head = await itemHead(req, reply);
    if (head === null) return;
    const item = ownedItem(coord, reply, head);
    if (item === null) return;
    const blocking = flag === true;
    const res = coord.setBlocking(item.id, blocking, deps.now(),
      deps.outbox && itemBoundOf(deps.outbox.deps, { title: item.title, neededBy: 'blocking' }, 'arm'));
    if (!res.ok) return refuseRoute(reply, res.why, { detail: `item ${item.id} is closed` });
    // The store decides, inside its transaction, whether the level moved; the push and the emit follow its answer.
    if (res.changed) {
      // A move to blocking always arms the row, so with the outbox `row` is never null here; were it, a push is the safe side.
      if (blocking) pushBlocking(item, 'row' in res && res.row !== null ? { row: res.row } : 'unwired');
      changed();
    }
    return reply.code(200).send({ ok: true });
  });

  // ── Goals: the spec pin and its modifications ──────────────────────────────────────────────────────────────────────

  app.post('/api/programmes/:slug/spec', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/programmes/:slug/spec')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const slug = (req.params as { slug: string }).slug;
    const who = identityOf(req.body);
    if (who === null) return bad(reply, 'byId and byUuid are required strings');
    const b = req.body as Body;
    const specPath = b['specPath'];
    if (typeof specPath !== 'string' || !isSpecPath(specPath)) {
      return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badSpecPath, { detail: 'specPath is a .md file under docs/superpowers/specs/, with no .. in it' });
    }
    const inShort = text(b['inShort'], IN_SHORT_MAX);
    if (inShort === null) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badInShort, { detail: `inShort is 1 to ${IN_SHORT_MAX} characters` });
    let doneWhen: string[] | null = null;
    if (b['doneWhen'] !== undefined && b['doneWhen'] !== null) {
      const dw = doneWhenOf(b['doneWhen']);
      if (!dw.ok) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badDoneWhen, { detail: dw.detail });
      doneWhen = dw.doneWhen;
    }
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid'))) return;
    if (!owns(coord, reply, who.byId, who.byUuid, slug)) return;
    // The definition of done is operator-only (O3): a pin sets it only while none is stored; a different list over a stored
    // one is a modification, which cites a ruling or an item (`goals modify`) and leaves a dated row.
    if (doneWhen !== null) {
      const stored = coord.goalsFor(slug).doneWhen ?? null;
      if (stored !== null && JSON.stringify(stored) !== JSON.stringify(doneWhen)) {
        return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.doneWhenNeedsRuling, { detail: 'this programme already has a definition of done; change it with goals modify, citing a ruling or an itemId' });
      }
    }
    coord.setSpecPin(slug, specPath, inShort, deps.now(), doneWhen, { kind: 'coordinator' });
    changed();
    return reply.code(200).send({ ok: true });
  });

  app.post('/api/programmes/:slug/modifications', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/programmes/:slug/modifications')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const slug = (req.params as { slug: string }).slug;
    const who = identityOf(req.body);
    if (who === null) return bad(reply, 'byId and byUuid are required strings');
    const b = req.body as Body;
    const modText = text(b['text'], ITEM_TEXT_MAX);
    if (modText === null) return bad(reply, `text is 1 to ${ITEM_TEXT_MAX} characters`);
    let ruling: string | null = null;
    if (b['ruling'] !== undefined && b['ruling'] !== null) {
      ruling = text(b['ruling'], RULING_MAX);
      if (ruling === null) return bad(reply, `ruling is 1 to ${RULING_MAX} characters when given`);
    }
    let itemId: number | null = null;
    if (b['itemId'] !== undefined && b['itemId'] !== null) {
      itemId = posInt(b['itemId']);
      if (itemId === null) return bad(reply, 'itemId is a positive integer when given');
    }
    let pr: number | null = null;
    if (b['pr'] !== undefined && b['pr'] !== null) {
      pr = posInt(b['pr']);
      if (pr === null) return bad(reply, 'pr is a positive integer when given');
    }
    // Overlord W2, request ids A (F4, RI9): the request the change is made for. One source, never both, refused before any
    // read so neither arm can answer differently for a foreign id.
    let requestId: number | null = null;
    if (b['requestId'] !== undefined && b['requestId'] !== null) {
      requestId = posInt(b['requestId']);
      if (requestId === null) return bad(reply, 'requestId is a positive integer when given');
    }
    if (itemId !== null && requestId !== null) return bad(reply, 'a goals change names an itemId or a requestId, never both');
    let doneWhen: string[] | null = null;
    if (b['doneWhen'] !== undefined && b['doneWhen'] !== null) {
      const dw = doneWhenOf(b['doneWhen']);
      if (!dw.ok) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badDoneWhen, { detail: dw.detail });
      // Main's sentence, byte for byte (review 4216 F5): this refusal answers only a body that carries no requestId, so an
      // older client reads today's detail. A body that carries one stands on it and never reaches here.
      if (ruling === null && itemId === null && requestId === null) {
        return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.doneWhenNeedsRuling, { detail: 'a new definition of done needs a ruling or an itemId to stand on' });
      }
      doneWhen = dw.doneWhen;
    }
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid'))) return;
    if (!owns(coord, reply, who.byId, who.byUuid, slug)) return;
    if (itemId !== null) {
      const item = coord.itemById(itemId);
      if (item === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${itemId}` });
      if (item.program !== slug) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.notYourProgramme, { detail: `item ${itemId} belongs to another programme` });
    }
    // An unknown, unowned or foreign request is the one word of the three doors (F12, H23); a record that could not be read
    // is its own retryable answer, never that word.
    if (requestId !== null) {
      let read;
      try { read = coord.requestOwner(requestId); } catch { return refuseRoute(reply, 'unmeasured', { detail: 'the request record could not be read' }); }
      const v = programmeRequestVerdict(read, requestId, slug);
      if (!v.ok) return refuseRoute(reply, v.refuse, { detail: v.detail });
    }
    // What the row rests on is the store's to derive from its own requestId and itemId (Overlord W1, portfolio B; review 2240
    // F6; request ids A).
    const id = coord.addModification(slug, { text: modText, ruling, itemId, pr, doneWhen, requestId }, deps.now());
    changed();
    return reply.code(200).send({ ok: true, id });
  });

  app.post('/api/programmes/:slug/modifications/merged', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/programmes/:slug/modifications/merged')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const slug = (req.params as { slug: string }).slug;
    const who = identityOf(req.body);
    if (who === null) return bad(reply, 'byId and byUuid are required strings');
    const pr = posInt((req.body as Body)['pr']);
    if (pr === null) return bad(reply, 'pr is a positive integer');
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid'))) return;
    if (!owns(coord, reply, who.byId, who.byUuid, slug)) return;
    const marked = coord.markModificationsMerged(slug, pr, deps.now());
    if (marked > 0) changed();
    return reply.code(200).send({ ok: true, marked });
  });

  // Programme lifecycle W2 (spec §8, D-8987): the bound coordinator proposes its programme's end, with evidence against the
  // definition of done. Box token, attribution, ownership (the binding), then the guards and one transaction.
  app.post('/api/programmes/:slug/end-proposal', async (req, reply) => {
    if (!deps.requireMailToken(req, reply, 'POST /api/programmes/:slug/end-proposal')) return;
    const coord = deps.coord;
    if (!coord) return notConfigured(reply);
    const slug = (req.params as { slug: string }).slug;
    const who = identityOf(req.body);
    if (who === null) return bad(reply, 'byId and byUuid are required strings');
    const parsed = parseEndProposal(req.body);
    if (!parsed.ok) return bad(reply, parsed.detail);
    const outside = outsideDocLink([parsed.why, ...parsed.evidence]);
    if (outside !== null) return refuseOutsideDocLink(reply, outside);
    if (!(await deps.requireAttribution(reply, who.byId, who.byUuid, 'byUuid'))) return;
    if (!owns(coord, reply, who.byId, who.byUuid, slug)) return;
    const out = raiseEndProposal(coord, { slug, by: who.byId, outcome: parsed.outcome, why: parsed.why, evidence: parsed.evidence, via: 'door' }, deps.now());
    if (!out.ok) return refuseRoute(reply, out.why as RouteRefusal, { detail: out.detail, ...(out.itemId === undefined ? {} : { itemId: out.itemId }) });
    changed();
    return reply.code(200).send({ ok: true, id: out.id });
  });
}

// ── the OPERATOR'S routes (plan PL4) ─────────────────────────────────────────────────────────────────────────────
//
// Session-gated, no box token: like `/api/digest/correct`, the operator's door. What they need.
export interface LedgerOperatorDeps {
  coord: CoordStore | undefined;
  bus: Bus;
  now: () => number;
  presenceOf: (sessionId: string) => CoordinatorPresence;
  /** The account gate (D-5511): the secret's route is a credential act, so it asks for a step-up first (plan PL6). */
  gate: AccountGate;
  /** The caller identity port (Overlord W1 gates A, Q17): the ratify door's gate actor at `operator` strength, and the rank
   *  door's console arm (signed in, no device, or dark). */
  identity: Pick<CallerIdentity, 'operator' | 'console'>;
  /** Where the operator-secret slots live (`cfg.ccrcDir`, `coord/ledgersSecrets.ts`). */
  ccrcDir: string;
  /** The egress masker's one registration of a server-held secret (`SecretMasker.ingestSecret`), `beside` the lane's rows when
   *  the write could not prove what its slot holds (review 1416 F1). */
  registerSecret: RegisterSecret;
  /** The egress masker's retirement of a removed slot's lane (`SecretMasker.retireSecret`): masked for the life of this process,
   *  never reloaded after. */
  retireSecret: (laneId: string) => void;
  /** The coordination serialiser's abandon hold (`CoordRoutesHandle.withAbandon`): the operator's `act` on an end-request item
   *  runs the abandon arm inside it, exactly as the abandon route does (D-8076; spec 2026-11-04 §10, "The act"). */
  withAbandon: CoordRoutesHandle['withAbandon'];
  /** `closeRun`'s typed result as the abandon route sends it (`sendCloseOutcome`), so the act answers in the same shapes and
   *  the sheet reads the same refusals and `childReclaim` fields (A23). */
  sendClose: (reply: FastifyReply, outcome: CloseOutcome) => FastifyReply;
  /** Whether the sign-in gate is armed (`cfg.authEnabled`): the goals read authenticates for itself (EXEMPT-BUT-AUTHENTICATED). */
  authEnabled: boolean;
  /** The gate's session verdict for a request, and the box token read at request time: the goals read's two credentials. */
  sessionAuth: (req: FastifyRequest) => GateDecision;
  mailToken: () => string | BoxTokenHolder | null;
  /** How long an act waits for the slot's previous act before it answers `slot-busy` (`SLOT_WAIT_MS`; a test passes its own). */
  slotWaitMs?: number;
  /** D-8558: the plan tables' port (`Deps.plan`), whose `closePlan` the operator's programme end calls. Absent, no plan is closed. */
  plan?: PlanStorePort;
  /** The live signal for an open ask (Overlord W1, portfolio): the watcher's `liveAskKey`, or a reader answering `unmeasured`
   *  when no watcher runs, so a released ask then counts as unmeasured, never as live. */
  liveAsk: LiveAskRead;
  /** The usage sweep's reading of an open run's session for the portfolio's spend read (Overlord W2 forecasts B): the
   *  watcher's `liveSpendReading`. Absent (a test, or no watcher): every reading is `not-ready`, so live spend reads as
   *  unmeasured, never 0. */
  liveSpend?: SpendUsageRead;
  /** The feed's notice sink (overlord wave 311): a switch item's act records the Shadow lanes change through the doors' one
   *  write (`laneArmAnswer.ts#writeLaneArm`). Required, as `LedgerCoordinatorDeps` has it (review 4828 D); a sink with no
   *  feed log records nothing, so a test that wants no feed row passes one over deps without a feed log. */
  notice: NoticeSink;
  /** Programme lifecycle W2: the reclaim ladder, the serialiser and one registry reading, for the start naming a session,
   *  the hand-over and the session's programme read. Absent, those answer `not-configured`. */
  lifecycle?: ProgrammeDoorPorts;
}

/** The tick's `rebind` field (D-9495): what the tick of a degraded renewal's item did to the
 *  renewed session's binding. `rebound` names the programmes moved; `nothing` had none to move; `refused` says why. */
/** What the tick of a degraded renewal's item carries into the store: the registry's two readings and who ticked. */
type TickRenewal = { readonly registry: RegistryUuidRead; readonly registryIncarnation: IncarnationRead; readonly actor: ProgrammeActor };

export type TickRebindAnswer =
  | { readonly outcome: 'rebound'; readonly programmes: readonly string[]; readonly detail: string }
  | { readonly outcome: 'nothing'; readonly detail: string }
  | { readonly outcome: 'refused'; readonly why: string; readonly detail: string };

/** What `nothing` says, per the policy's reason (review nit: never "already bound" for a session that is not bound). */
const NOTHING_DETAIL: Readonly<Record<Extract<SessionRebind['decision'], { kind: 'none' }>['why'], string>> = {
  'current': 'the programme is already bound to its current conversation',
  'not-bound': 'the programme is not bound to this session, so there was no binding to move',
  'not-in-lineage': 'no programme of this session is bound to an earlier conversation of the same registry row',
  'not-a-renewal': 'its conversation started without a renewal, so no programme follows it',
  'no-lineage': 'its renewal recorded no registry row incarnation, so no programme follows it',
};

function rebindAnswer(r: SessionRebind): TickRebindAnswer {
  const d = r.decision;
  if (d.kind === 'none') return { outcome: 'nothing', detail: NOTHING_DETAIL[d.why] };
  if (d.kind === 'refuse') return { outcome: 'refused', why: d.why, detail: d.detail };
  const moved = r.results.filter((x) => x.result.ok).map((x) => x.slug);
  const failed = r.results.filter((x) => !x.result.ok);
  if (failed.length === 0) return { outcome: 'rebound', programmes: moved, detail: `${moved.join(', ')} kept by its renewed conversation` };
  const first = failed[0]!.result as Extract<SessionRebind['results'][number]['result'], { ok: false }>;
  return { outcome: 'refused', why: first.kind, detail: `${failed[0]!.slug} was not rebound (${first.kind} ${first.by})` };
}

/** The tick's words to the operator, and the reasons behind the two programme refusals. Programme lifecycle W2 (D-8992):
 *  a tick is refused `programme-ended` only for a programme that has ENDED (Done or Abandoned, `isEnded`); an Idle one's
 *  tick mails its bound coordinator, and one with no coordinator is `no-coordinator` (hand it to one first). */
const PROGRAMME_ENDED_SENTENCE = 'the programme has ended, so no coordinator is waiting on this tick: dismiss the item instead';
const NO_COORDINATOR_SENTENCE = 'the programme has no coordinator to mail: hand it to a coordinator first';

/** The secret route's body cap: a value of `SECRET_VALUE_MAX` characters each JSON-escaped to six bytes (`\u0001`, the longest
 *  escape), the `{"value":""}` around it and room to spare (plan PL6; review 1391 A-9: 16384 refused a value the panel takes).
 *  On the secret's route the body IS the secret, so its body errors are fixed words (`credentialBodyRoute`). */
export const SECRET_BODY_LIMIT = SECRET_VALUE_MAX * 6 + 1024;
/** How long an act on a slot waits for that slot's previous act (`SLOT_WAIT_MS`, `ledgersSecrets.ts`, review 1391 A-3). */
export { SLOT_WAIT_MS };

/** The end-request items whose Abandon run is in flight, per store. The abandon's fleet act awaits before it commits, and
 *  the coordinator's withdraw and the operator's decline take no coordination hold, so while an item is in this set both
 *  refuse it: the asker is never told "Nothing was ended" about a run the operator is ending (D-8076). */
const actingItems = new WeakMap<CoordStore, Set<number>>();
const isActing = (coord: CoordStore, id: number): boolean => actingItems.get(coord)?.has(id) === true;
const ACT_IN_FLIGHT_DETAIL = (id: number): string => `item ${id} is being acted on: the operator's Abandon run is in progress`;
const RUN_ABANDONED_NOTE = 'The operator abandoned the run.';

/** D-8558: the plan's why when the operator ends a programme abandoned. The plan's own close needs a reason for an abandon
 *  (`parsePlanClose`'s `dropped-needs-reason`), and the why is synced to the tracker, so it is these fixed words, which point at the
 *  run whose close detail keeps the operator's own; the operator's words are not checked for the tracker here. */
const OPERATOR_PLAN_ABANDONED_WHY = 'Ended by the operator with its last run; the reason is on that run\'s record.';
/** D-8558, programme lifecycle W2 review: the end's why and recorded why when the operator ends a programme with its last
 *  run. The end itself goes through the lifecycle doors' `endWithLastRun` (the one decider and the one writer, behind the
 *  end's step-up); the operator's reason stays on the run's close detail. */
const lastRunEndWhy = (outcome: PlanEndOutcome): { why: string; planEndWhy: string | null } =>
  (outcome === 'abandoned' ? { why: OPERATOR_PLAN_ABANDONED_WHY, planEndWhy: OPERATOR_PLAN_ABANDONED_WHY }
    : { why: 'ended by the operator with its last run', planEndWhy: null });

/** Why an operator's `act` or `decline` cannot take an item, or null: it must be open (`nextItemState`'s word), not held (the
 *  operator never saw a held item), and carry an action that may abandon (`act`: `end-run`, or `close-refused` with an abandoning
 *  door) or one the operator may decline (`decline`: an `end-run`, or a switch item, overlord wave 311 review 4828 A). */
function endRunItemRefusal(item: ItemRow, act: 'act' | 'decline', now: number): { why: RouteRefusal; detail: string } | null {
  const verdict = nextItemState(item.state, act, 'operator', { programmeHasOpenRun: true });
  if (!verdict.ok) return { why: verdict.why, detail: `item ${item.id} is ${item.state}, not open` };
  // `act` abandons: an end request, or a refused close with an abandoning door. `decline` keeps an end request's run, or leaves a
  // switch item's row as it reads.
  const may = act === 'decline' ? isEndRunAction(item.action) || isLaneArmItemAction(item.action) : actAbandons(item.action);
  if (!may) return { why: 'not-open', detail: `item ${item.id} carries no action the operator can ${act}` };
  if (item.heldUntil !== null && item.heldUntil > now) return { why: 'not-open', detail: `item ${item.id} is held and is not yet on the operator's list` };
  return null;
}

export function registerLedgerOperatorRoutes(app: FastifyInstance, deps: LedgerOperatorDeps): void {
  const bad = (reply: FastifyReply, detail: string) => refuseRoute(reply, 'bad-request', { detail });
  const itemIdOf = (req: FastifyRequest): number | null => {
    const raw = (req.params as { id: string }).id;
    return /^[1-9][0-9]{0,15}$/.test(raw) ? Number(raw) : null;
  };
  const secretOf: SecretMetaOf = (program, slot) => readOperatorSecretMeta(deps.ccrcDir, program, slot);
  /** One item's view as an operator answer carries it (F13): its marks read after the move, so an item the move took off the
   *  list (dismissed, declined) carries none, and a secret item, which carries no box, carries none. */
  const operatorView = (coord: CoordStore, row: ItemRow, now: number): ItemView =>
    viewOfItem(coord, row, now, deps.presenceOf, secretOf, coord.answerMarksOf('item', [row.id]));
  // On start, before any route below can write: every slot's leftover temp files across the store (review 1416 A-S6).
  sweepOperatorSecretTemps(deps.ccrcDir);

  /**
   * WHAT A TICK NEEDS, once for both doors (the tick and the secret's route): the programme's coordinator, the tick's mail,
   * and no outstanding earlier tick of the item. Synchronous and pure over what it reads: it answers the coordinator and
   * the mail ready to queue, or the refusal (its word and detail), which each door sends in its own words.
   */
  type TickPlan = { ok: true; coordinator: string; mail: { subject: string; body: string } } | { ok: false; why: RouteRefusal; detail: string };
  const tickPlan = (coord: CoordStore, item: ItemRow, answer: string | null): TickPlan => {
    const row = coord.programmeLifecycleRow(item.program);
    if (row === null || isEnded(row.state)) return { ok: false, why: LEDGER_ROUTE_REFUSALS.programmeEnded, detail: PROGRAMME_ENDED_SENTENCE };
    const coordinator = row.coordinator;
    if (coordinator === null) return { ok: false, why: 'no-coordinator', detail: NO_COORDINATOR_SENTENCE };
    const mail = tickMail(item, answer);
    if (!mail.ok) {
      return { ok: false, why: LEDGER_ROUTE_REFUSALS.tooLarge, detail: `the mail to the coordinator would be ${mail.bytes} bytes, past the ${mail.limit} byte cap` };
    }
    // The newest tick mail of this item, whoever it went to and whatever run it rode (review 1335 F2): whether it holds this
    // tick is `earlierTickBlocks`'s to decide, once (outstanding, and not left behind: review 1336 F1, review 1338).
    const earlier = coord.newestTickMail(mail.subject);
    if (earlier !== null && earlierTickBlocks({
      state: earlier.state, recipient: earlier.toId, coordinator, recipientPresence: deps.presenceOf(earlier.toId),
    })) {
      return { ok: false, why: 'duplicate', detail: `an earlier tick of this item went to ${earlier.toId}, which has not acknowledged it` };
    }
    return { ok: true, coordinator, mail: { subject: mail.subject, body: mail.body } };
  };

  /** The tick with its mail, in one transaction (`tickWithMail` re-decides the move inside it). The mail rides NO run (review
   *  1335 F1): the run it would ride is the one the coordinator closes when the wave ends, and `closeRun` parks every
   *  unacknowledged mail of the run it closes. System mail to a literal session id with no run is deliverable whatever the
   *  runs do (the digest's correction is the same shape). */
  const tickNow = (coord: CoordStore, id: number, answer: string | null, plan: { coordinator: string; mail: { subject: string; body: string } }, now: number,
    renewal?: TickRenewal) =>
    coord.tickWithMail(id, answer, now, () => insertSystemMailTx(coord, null, {
      fromId: 'operator', toId: plan.coordinator, runId: null, kind: 'answer', subject: plan.mail.subject, body: plan.mail.body,
    }), renewal);

  // NO AWAIT in the two moves below, deliberately: the handlers are synchronous, so the state they read (the item, the
  // programme's runs, the outstanding mail) is the state they write against; `tickWithMail` and `moveItem` re-decide inside
  // their own transaction. `ledgers-operator-routes.test.ts` pins it by call order (a microtask queued at the first item read
  // must run after the write), for these two and for PL3's four item routes.

  app.get('/api/waiting', (_req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    return reply.code(200).send({ ok: true, waiting: waitingViewOf(coord, deps.now(), deps.presenceOf, deps.liveAsk, secretOf) });
  });

  // D-8194: one item by its id, whatever its state and however long ago it closed, so an item opened by its number (a link in
  // another item's text, a page kept open) still opens, read-only, after it has left the Recently cleared window. The
  // operator's read beside the list: session-gated, no box token. An item the operator was never shown (held, or settled
  // inside its hold: `operatorWasShown`, the list's own rule) is `unknown-item`, as is a number no item has.
  app.get('/api/items/:id', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const id = itemIdOf(req);
    if (id === null) return bad(reply, 'the item id is a positive integer');
    const now = deps.now();
    const item = coord.itemById(id);
    if (item === null || !operatorWasShown(item, now)) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
    return reply.code(200).send({ ok: true, item: operatorView(coord, item, now) });
  });

  // The portfolio (Overlord W1, spec §5.6 H38, plan w1-portfolio.md Task 3): the operator's read and the rank door, both
  // session-gated only, no box token (`LEDGER_OPERATOR_DOORS`). The read composes `portfolioFor` (L1) over the facts read; a
  // throw from the read is `runs-unreadable`, never an empty portfolio. The rank door confers no authority, so it calls no
  // account gate and works while sign-in is dark, recording `flag-off` then (slug rank-works-dark), as the `lane-arm` and
  // `run-close` switches do; armed, it records the session's device actor. It awaits nothing between its read and its
  // write, so `setPortfolioRank`'s revision check inside one transaction is the whole guard against a stale tab.
  const portfolioView = (coord: CoordStore, now: number): PortfolioView =>
    portfolioFor(coord.portfolioFacts(now, deps.liveAsk, deps.liveSpend ?? (() => ({ kind: 'not-ready' as const }))), now);
  // Overlaps B (plan Task 7, question 12): the standing pairs in the operator's order, and their firing rate. Each answers
  // `'unreadable'` when its read fails, beside a good portfolio, never an empty list or a zero.
  const pairsView = (coord: CoordStore, now: number): PortfolioPairsWire => {
    const s = coord.standingPairs();
    const opened = coord.pairsOpenedSince(pairRateSince(now));
    return { pairs: s.ok ? pairsForOperator(s.rows).map(standingPairWire) : 'unreadable', pairRate: opened.ok ? pairRateOf(opened.rows, now) : 'unreadable',
      pairsUnreadable: s.ok ? s.unreadable.length : 'unreadable' };
  };
  app.get('/api/portfolio', (_req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const now = deps.now();
    let portfolio: PortfolioView;
    try { portfolio = portfolioView(coord, now); } catch (err) {
      return refuseRoute(reply, 'runs-unreadable', { detail: err instanceof Error ? err.message : String(err) });
    }
    return reply.code(200).send({ ok: true, portfolio, ...pairsView(coord, now) });
  });

  app.post('/api/portfolio/rank', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    // The console arm of the identity port (gates A, question 11), mapped by its one owner (`consoleSubject`): the device's
    // actor, `unmeasured`, or `flag-off` dark; an answer the port did not make refuses (gates B, ladder review F4).
    const actor = consoleSubject(deps.identity.console(deps.authEnabled, deps.authEnabled ? deps.sessionAuth(req).device : null));
    if (actor === null) return refuseRoute(reply, 'internal', { detail: 'the console answer was not the identity port\'s' });
    const parsed = parseRankWrite(req.body);
    if (!parsed.ok) return bad(reply, parsed.detail);
    const now = deps.now();
    const res = coord.setPortfolioRank(parsed.write, actor, now);
    if (!res.ok && 'unknownSlug' in res) return refuseRoute(reply, 'not-found', { detail: `no programme ${res.unknownSlug}` });
    if (!res.ok) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.rankChanged, { revision: res.revision, detail: `the rank is at revision ${res.revision}: read it again` });
    return reply.code(200).send({ ok: true, revision: res.revision, portfolio: portfolioView(coord, now) });
  });

  // The goal-conflict ruling door (Overlord W2 overlaps B, plan Task 7, questions 1, 11 and 13), in the rank door's order.
  // A ruling only lifts a hold, so the door calls no account gate, takes no step-up and works while sign-in is dark,
  // recording `flag-off` then (slug ruling-door-works-dark); armed, the session's device actor. It decides nothing: the pair
  // as read goes through `overlaps.ts#pairRulingVerdict`, then the one writer `rulePair`, which stamps the goals ruled on in
  // the ruling's own transaction. It awaits nothing between its read and its write. The pair key rides the body, not the
  // path: a key is up to 127 characters (two 56-character slugs), and Fastify's default `maxParamLength` of 100 answers 414
  // to a longer path parameter before any handler runs (review 4287 F3).
  app.post('/api/programme-pairs/rule', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const actor = consoleSubject(deps.identity.console(deps.authEnabled, deps.authEnabled ? deps.sessionAuth(req).device : null));
    if (actor === null) return refuseRoute(reply, 'internal', { detail: 'the console answer was not the identity port\'s' });
    const parsed = parseRulePairBody(req.body);
    if (!parsed.ok) return bad(reply, parsed.detail);
    const standing = coord.standingPairs();
    const newest = coord.newestEpisodes();
    if (!standing.ok || !newest.ok) return refuseRoute(reply, 'runs-unreadable', { detail: !standing.ok ? standing.detail : !newest.ok ? newest.detail : '' });
    const v = pairRulingVerdict(parsed.key, parsed.body.episode, standing, newest.episodes);
    // Each verdict word has its own door word, through an exhaustive switch (review 4295 M6): a new word is a compile error
    // here, never a fold into another word, as `unreadable` once folded into `pair-not-rulable`.
    if (!v.ok) {
      switch (v.why) {
        case 'missing': return refuseRoute(reply, 'not-found', { detail: `no pair ${parsed.key}` });
        case 'changed':
          return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.pairChanged, { episode: v.standing, detail: v.standing === null
            ? `no episode of ${parsed.key} stands any more` : `episode ${v.standing} of ${parsed.key} stands now: read it again` });
        case 'unreadable':
          return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.pairUnreadable, { detail: `${parsed.key} is stored, but this server cannot read its row` });
        case 'unrulable':
          return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.pairNotRulable, { detail: `${parsed.key} is not a goal conflict this server can rule` });
        default: { const unmapped: never = v; return unmapped; }
      }
    }
    let previous: ReturnType<CoordStore['rulePair']>;
    try { previous = coord.rulePair(v.row.id, parsed.body.choice, actor, deps.now()); } catch (err) {
      return refuseRoute(reply, 'runs-unreadable', { detail: err instanceof Error ? err.message : String(err) });
    }
    const after = coord.standingPairs();
    const pair = after.ok ? after.rows.find((r) => r.id === v.row.id) : undefined;
    if (pair === undefined) return refuseRoute(reply, 'runs-unreadable', { detail: `the ruling is stored; ${parsed.key} could not be read again` });
    return reply.code(200).send({ ok: true, pair: standingPairWire(pair), previous });
  });

  // The answer marks (Overlord W1, spec §9.2.1 C70, plan w1-delegation-marks.md Tasks 3 and 5): the operator's two boxes on a row of
  // Waiting on you, "the Overlord could answer this" and "I'm not sure of my answer"; a task (`do`) carries the first alone, as
  // "the Overlord could handle this" (answer marks C, #2900), and `unsure` on it is `not-markable`. Session-gated only, no box token
  // (`LEDGER_OPERATOR_DOORS`), and no `ccrc-api` row: no session has a path to it while sign-in is armed. A MARK GRANTS
  // NOTHING AND IS NEVER AN ANSWER, so the door calls no account gate and takes no step-up, and it works while sign-in is dark
  // (slug answer-mark-door-works-dark), as the rank door does. Dark, any local process that reaches the server can call it,
  // exactly as for the tick door (plan question 12): every such mark records `flag-off`, so it is told apart and is the weaker
  // basis (§9.2.1). The read side is the same: dark, the waiting view, the item view and the waiting frame are open to any
  // local process, marks included, so a coordinator is kept from the marks only while sign-in is armed, when all three are
  // session-gated. An item the operator was never shown is `unknown-item`, as `GET /api/items/:id` answers it (D-8194's
  // no-oracle rule), and an ask never shown is `unknown-ask`. Whether the row is markable is `itemMarkable`'s or
  // `askMarkable`'s, and the view is `markViewOf`'s; the door decides nothing. It awaits nothing between its read and its write, so the writer's transaction is the whole guard.
  app.post('/api/answer-marks', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const actor = deps.authEnabled ? deviceActor(deps.sessionAuth(req).device) : DARK_MARK_ACTOR;
    const parsed = parseAnswerMarkWrite(req.body);
    if (!parsed.ok) return bad(reply, parsed.detail);
    const { write } = parsed;
    const now = deps.now();
    let may: Markable;
    if (write.kind === 'ask') {
      // The ask arm (plan Task 5): an unreadable row is `ask-unreadable`, never absent. The read and `askMarkable` decide,
      // with the view's own statement (review 2217 F4). An ask that never reached the operator (held, or moved on with no reach
      // stamp) is `unknown-ask`, as an item never shown is `unknown-item` (slugs never-shown-ask-is-unknown,
      // reached-is-the-reach-stamp).
      const read = askForMark(coord, write.id, now, deps.liveAsk);
      if (!read.ok) return refuseRoute(reply, 'ask-unreadable', { detail: read.detail });
      if (read.found === null || (!read.found.may.markable && read.found.may.reason === 'not-shown')) {
        return refuseRoute(reply, 'unknown-ask', { detail: `no ask ${write.id}` });
      }
      may = read.found.may;
    } else {
      const item = coord.itemById(write.id);
      if (item === null || !operatorWasShown(item, now)) return refuseRoute(reply, 'unknown-item', { detail: `no item ${write.id}` });
      may = itemMarkable(item, now, write.mark);
    }
    if (!may.markable) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.notMarkable, { detail: may.reason });
    const res = coord.recordAnswerMark(write, actor, now);
    if (res.changed) deps.bus.emit('waiting');
    return reply.code(200).send({ ok: true, mark: write.mark, answerMark: markViewOf(res.newest) });
  });

  // EXEMPT-BUT-AUTHENTICATED (D-149's pattern, D-8126): a live session OR the box token, 401 only when both fail, and before
  // the `not-configured` answer so an anonymous caller learns nothing. No ownership check (a coordinator reads another
  // programme's pin). The `onRequest` is the whole check; the handler below it is synchronous.
  app.get('/api/programmes/:slug/goals', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      if (!deps.authEnabled) return undefined;
      const session = deps.sessionAuth(req);
      if (session.reason === 'session') return undefined;
      if (checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/programmes/:slug/goals') === 'ok') return undefined;
      return refuseRoute(reply, 'unauthenticated', {
        verdict: session.verdict,
        detail: `this read takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})`,
      });
    },
  }, (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    return reply.code(200).send({ ok: true, ...goalsReadOf(coord, (req.params as { slug: string }).slug, deps.now()) });
  });

  // ── programme lifecycle W2: the operator's doors and the two reads (spec §5, §11, §14; D-8987, D-8989, D-8992, D-8993) ──
  // Each door's credential is `doorCredential`'s (spec §14), asked first by the handler in `programmeLifecycleRoutes.ts`; none
  // consults the box token. The two reads are EXEMPT-BUT-AUTHENTICATED: a live session OR the box token, 401 only when both
  // fail. The token arm is spec §14's: attributed (`byId`/`byUuid` in the query), the history to the programme's bound
  // coordinator alone and a session's programme to that session alone (the handlers).
  const doors = programmeDoors({
    coord: deps.coord, now: deps.now, gate: deps.gate, identity: deps.identity, authEnabled: deps.authEnabled,
    sessionAuth: deps.sessionAuth, withAbandon: deps.withAbandon, sendClose: deps.sendClose,
    changed: () => { deps.bus.emit('waiting'); }, ports: deps.lifecycle,
  });
  /** The answer of a read whose two credentials both failed (the goals read's words). */
  const unauthenticated = (req: FastifyRequest, reply: FastifyReply) =>
    refuseRoute(reply, 'unauthenticated', { verdict: deps.sessionAuth(req).verdict, detail: `this read takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})` });
  const hasSession = (req: FastifyRequest): boolean => !deps.authEnabled || deps.sessionAuth(req).reason === 'session';
  app.post('/api/programmes', (req, reply) => doors.start(req, reply));
  app.post('/api/programmes/:slug/state', (req, reply) => doors.state(req, reply));
  app.post('/api/programmes/:slug/coordinator', (req, reply) => doors.handOver(req, reply));
  // The backfill door (programme lifecycle W3, spec §13; D-8990): the operator's private decisions file, previewed unless
  // `apply` is true, which takes the step-up.
  app.post('/api/programmes/decisions', (req, reply) => doors.decisions(req, reply));
  app.get('/api/programmes/:slug/history', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      if (hasSession(req) || checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/programmes/:slug/history') === 'ok') return undefined;
      return unauthenticated(req, reply);
    },
  }, (req, reply) => doors.history(req, reply, !hasSession(req)));
  app.get('/api/sessions/:id/programme', {
    onRequest: async (req: FastifyRequest, reply: FastifyReply) => {
      if (hasSession(req) || checkMailToken(deps.mailToken(), req.headers[MAIL_TOKEN_HEADER], 'GET /api/sessions/:id/programme') === 'ok') return undefined;
      return unauthenticated(req, reply);
    },
  }, (req, reply) => doors.sessionProgramme(req, reply, !hasSession(req)));

  // The operator's ratify door (Overlord W1, portfolio B, question 4; slug operator-ratify-door): it CONFERS AUTHORITY, so it
  // takes the account gate (`cap: null`), which refuses `auth-off` while sign-in is dark. Session-gated only, no box token
  // (`LEDGER_OPERATOR_DOORS`). The body names the version by the stamp the operator was shown (`parseGoalsVersion`); a pin
  // that moved since is `goals-changed`, so text they were not shown is never ratified. Whether the version already reads
  // ratified is `goalRatification`'s, asked inside `ratifyGoalsVersion`'s transaction; the door decides nothing and awaits
  // nothing between the read and the write. A change emits the waiting frame, as the tick door does; the coordinator is not
  // mailed, and reads the verdict through its goals read.
  app.post('/api/programmes/:slug/goals/ratify', (req, reply) => {
    const g = deps.gate(req, reply, { cap: null });
    if (!g.pass) return reply;
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const slug = (req.params as { slug: string }).slug;
    const version = parseGoalsVersion(req.body);
    if (version === null) return bad(reply, 'the body is { pin: { inShortAt } } or { modification: <id> }');
    // The act confers authority, so it keeps the gate's actor (its device and session hash; review 2240 F7).
    const res = coord.ratifyGoalsVersion(slug, version, deps.now(), deps.identity.operator(g.actor).subject);
    if (!res.ok && res.why === 'unknown') return refuseRoute(reply, 'not-found', { detail: 'pin' in version ? `programme ${slug} has no pin` : `no modification ${version.modification} of ${slug}` });
    if (!res.ok) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.goalsChanged, { inShortAt: res.inShortAt, detail: 'the goals changed since they were shown: read them again' });
    if (res.changed) deps.bus.emit('waiting');
    return reply.code(200).send({ ok: true, changed: res.changed, goals: coord.goalsFor(slug) });
  });

  app.post('/api/items/:id/tick', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const id = itemIdOf(req);
    if (id === null) return bad(reply, 'the item id is a positive integer');
    const body = req.body ?? {};
    if (!isObject(body)) return bad(reply, 'the body is an object');
    // A degraded renewal's server-minted item (D-9495): its tick is the operator's word that
    // the renewed session works, so the session's programme binding follows it to the conversation the registry reads NOW.
    // That read awaits, so this one branch is asynchronous: every check below runs AFTER it, on rows read again, and the
    // rebind is decided again inside the tick's transaction (`CoordStore#tickWithMail`). Every other tick stays synchronous.
    const peek = coord.itemById(id);
    const ports = deps.lifecycle;
    if (peek !== null && ports !== undefined && isDegradedRenewalItem({ ...peek, origin: coord.raiseOriginOf(peek.id) })) {
      // The move is the operator's, attributed to the gate's device while sign-in is armed (review A6), as the lifecycle doors
      // record theirs. No step-up: the uuid comes from the registry, never the caller; only the item's own programme moves;
      // and only while the registry row is the incarnation the item is about (the PR argues it).
      const actor: ProgrammeActor = deps.authEnabled ? { kind: 'operator', id: deviceActor(deps.sessionAuth(req).device) } : OPERATOR_UNMEASURED;
      return Promise.all([ports.registryUuidOf(peek.raisedBy), ports.registryIncarnationOf(peek.raisedBy)])
        .then(([registry, registryIncarnation]) => tickItem(reply, coord, id, body, { registry, registryIncarnation, actor }));
    }
    return tickItem(reply, coord, id, body, undefined);
  });

  /** The tick door's body, synchronous from its first read to its write (the order below), for one parsed id and body. */
  const tickItem = (reply: FastifyReply, coord: CoordStore, id: number, body: Record<string, unknown>,
    renewal: TickRenewal | undefined): FastifyReply => {
    // The order of the plan's Interfaces block: the item is there; a secret takes its own route; then the item must be open
    // (Review Focus 3: a double tap is `not-open`, and `tickWithMail` re-decides it inside its transaction); the answer's rules;
    // the coordinator; the duplicate guard; the tick with its mail.
    const item = coord.itemById(id);
    if (item === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
    if (item.kind === 'secret') {
      return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.useSecretRoute, { detail: 'a secret is given on its own route; it never rides a tick' });
    }
    // An item that carries an action is answered by `act` or `decline` alone; a tick would strand it in `checking`, where both are refused.
    // A switch item's refusal names the tap that switches the row (overlord wave 311, call 3091): a tick never switches it.
    if (isLaneArmItemAction(item.action)) return refuseRoute(reply, 'not-open', { detail: switchItemTickDetail(id, item.action) });
    if (item.action !== null) return refuseRoute(reply, 'not-open', { detail: `item ${id} is answered with the controls on its row, not ticked` });
    if (item.heldUntil !== null && item.heldUntil > deps.now()) return refuseRoute(reply, 'not-open', { detail: `item ${id} is held and is not yet on the operator's list` });
    const verdict = nextItemState(item.state, 'tick', 'operator', { programmeHasOpenRun: false });
    if (!verdict.ok) return refuseRoute(reply, verdict.why, { detail: `item ${id} is ${item.state}, not open` });
    const given = body['answer'];
    let answer: string | null = null;
    if (item.kind === 'do') {
      // D-8931: a do item's tick may carry the operator's note, because a coordinator may ask for one in the
      // item's steps (who did a step, and when). It is optional, and it is the tick's `answer` from here on: the mail and the
      // stored answer are the ones a decide or value answer takes. No note is `null`, which clears an earlier tick's.
      const note = optionalText(given, ANSWER_MAX);
      if (!note.ok) return bad(reply, `a do item's note is a text of at most ${ANSWER_MAX} characters`);
      answer = note.text;
    } else {
      answer = text(given, ANSWER_MAX);
      if (answer === null) return bad(reply, `a ${item.kind} item needs an answer of 1 to ${ANSWER_MAX} characters`);
    }
    const plan = tickPlan(coord, item, answer);
    if (!plan.ok) return refuseRoute(reply, plan.why, { detail: plan.detail });
    const now = deps.now();
    const res = tickNow(coord, id, answer, plan, now, renewal);
    // A refused rebind refuses the tick (`tickRebindVerdict`, decided once in L1, review A4): nothing was written and the item
    // stays open; the answer names the reason, which the console words.
    if (!res.ok && res.why === LEDGER_ROUTE_REFUSALS.renewalRebindRefused) {
      const v: Extract<TickRebindVerdict, { kind: 'refuse' }> = res.verdict;
      console.warn(`ccrc-server: tick of item ${id} refused: the renewed coordinator's programme could not be rebound (${v.why}: ${v.detail})`);
      return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.renewalRebindRefused, { why: v.why, detail: `item ${id} was not ticked: ${v.detail}` });
    }
    if (!res.ok) return refuseRoute(reply, res.why, { detail: `item ${id} cannot be ticked from here` });
    deps.bus.emit('waiting');
    const rebind = 'rebound' in res && res.rebound !== undefined ? rebindAnswer(res.rebound) : undefined;
    return reply.code(200).send({ ok: true, item: operatorView(coord, res.item, now), ...(rebind === undefined ? {} : { rebind }) });
  };

  /**
   * `POST /api/items/:id/act` (D-8076; spec 2026-11-04 §10, "The act"): the operator's Abandon run on an end-request item, and Abandon or Abandon anyway on a refused-close item (Task 27,
   * D-8077; `endRunItemRefusal` says which items may), and Release on a release-review item (D-8293), which abandons nothing.
   * Decline stays an end request's alone.
   * SESSION ONLY: no box token. The body names no run and no archive (the abandon route's own rule, D-280): on a refused-close
   * item it may carry the operator's `reason`, stored in the run's close detail after the item, and `programme` (`done` or
   * `abandoned`) when the item offers `end-programme`, which ends the programme once this, its last open run, is closed
   * (D-8558; `parseItemActBody` is its one reader). Any other item takes no body. The whole act runs inside `withAbandon`'s coordMutex hold, in the spec's
   * order: read the item (open, not held, carrying an action that may abandon); run the abandon arm as the operator
   * with `abandon:requested:<item>` (`abandon:refused:<item>` on a refused-close item, which no session asked for); move the item `act` (open to done); and a run that had already closed closes the item
   * with a note and is success. The abandon's fleet act runs before its commit, so the item's move is a second step: a death
   * between the two is mended by `settleEndRequestsOfClosedRuns` on the next read. A refusal of the arm is the abandon route's
   * answer, sent as it sends it, and the item stays raised.
   */
  /**
   * The switch item's arm of `act` (overlord wave 311, plan `2026-12-03-switch-item-act.md` §2.4). In order: the item is open
   * and not held; the account gate with no step-up (the Shadow lanes door asks none; its Live asks the confirm key, kept
   * here), so a dark server answers `auth-off` and a caller with no console session 401; the body (`{confirm}` at most); then
   * `decideSwitchItemAct` (L1) over the gate's actor, the row and the quiz baseline. An actor it does not entrust is 403
   * `actor-not-entrusted`; a row already at the target closes the item with nothing written; the Shadow lanes decision's
   * refusals are sent by that door's own sender, and the item stays raised; a write is the door's store write, its feed row
   * naming the item, and the item moves `act` with the done note, its raiser mailed in the move's transaction.
   */
  const switchItemAct = (req: FastifyRequest, reply: FastifyReply, coord: CoordStore, item: ItemRow, action: LaneArmItemAction): FastifyReply => {
    const now = deps.now();
    const open = nextItemState(item.state, 'act', 'operator', { programmeHasOpenRun: true });
    if (!open.ok) return refuseRoute(reply, open.why, { detail: `item ${item.id} is ${item.state}, not open` });
    if (item.heldUntil !== null && item.heldUntil > now) return refuseRoute(reply, 'not-open', { detail: `item ${item.id} is held and is not yet on the operator's list` });
    const g = deps.gate(req, reply, { cap: null });
    if (!g.pass) return reply;
    const body = parseItemActBody(req.body ?? undefined, item.action);
    if (!body.ok) return bad(reply, body.detail);
    const actor = deps.identity.operator(g.actor);
    const before = laneArmRowViewOf(action.lane, coord.laneArmSetting(action.lane));
    const decided = decideSwitchItemAct({ actor, action, row: before, baseline: coord.quizBaseline(), recorded: coord.flowShadowSends(),
      confirm: body.confirm });
    if (decided.kind === 'unentrusted') return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.actorNotEntrusted, { detail: decided.detail });
    let note: string;
    let switched = false;
    if (decided.kind === 'already') {
      note = decided.note;
    } else if (decided.kind !== 'write') {
      return sendLaneArmRefusal(reply, decided);
    } else {
      writeLaneArm(coord, deps.notice, { lane: decided.lane, choice: decided.choice, before, actor: `${actor.subject} via item ${item.id}`,
        at: now, degraded: 'shadow lane switch written, feed archive degraded' });
      note = switchItemDoneNote(action, false);
      switched = true;
    }
    const moved = coord.moveItemWithMail(item.id, 'act', 'operator', { note }, now, { programmeHasOpenRun: true }, (m) => {
      const mail = switchItemDoneMail(m, note, switched);
      return insertSystemMailTx(coord, null, { fromId: 'operator', toId: m.raisedBy, runId: null, kind: 'status', subject: mail.subject, body: mail.body });
    });
    if (!moved.ok) {
      if (switched) deps.bus.emit('waiting');
      return switched
        ? refuseRoute(reply, 'write-failed', { detail: `${note}, but item ${item.id} could not be closed (${moved.why}); tap it again to close it` })
        : refuseRoute(reply, moved.why, { detail: `item ${item.id} cannot be closed from here` });
    }
    deps.bus.emit('waiting');
    return reply.code(200).send({ ok: true, switched, item: operatorView(coord, moved.item, now) });
  };

  app.post('/api/items/:id/act', async (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const id = itemIdOf(req);
    if (id === null) return bad(reply, 'the item id is a positive integer');
    const first = coord.itemById(id);
    if (first === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
    // Programme lifecycle W2 (spec §5's confirm row): the confirm of an end proposal, behind the step-up; it abandons nothing.
    if (isEndProgrammeAction(first.action)) {
      if (first.heldUntil !== null && first.heldUntil > deps.now()) return refuseRoute(reply, 'not-open', { detail: `item ${id} is held and is not yet on the operator's list` });
      return doors.confirm(req, reply, first);
    }
    // D-8293: Release on a review child kept past its ceiling. The act IS the release (`CoordStore.reviewChildReleased` reads it
    // back), so it is the item's own move and nothing else: no run moves and no fleet act runs here; the child reclaim sweep takes
    // the workspace on its next passes, pinning its work first. No await: the item is read and moved in one step.
    if (isReleaseReviewAction(first.action)) {
      const now = deps.now();
      const verdict = nextItemState(first.state, 'act', 'operator', { programmeHasOpenRun: true });
      if (!verdict.ok) return refuseRoute(reply, verdict.why, { detail: `item ${id} is ${first.state}, not open` });
      if (first.heldUntil !== null && first.heldUntil > now) {
        return refuseRoute(reply, 'not-open', { detail: `item ${id} is held and is not yet on the operator's list` });
      }
      const moved = coord.moveItem(id, 'act', 'operator', {}, now, { programmeHasOpenRun: true });
      if (!moved.ok) return refuseRoute(reply, moved.why, { detail: `item ${id} cannot be released from here` });
      deps.bus.emit('waiting');
      return reply.code(200).send({ ok: true, released: true, item: operatorView(coord, moved.item, now) });
    }
    // Overlord wave 311: the operator's tap on a switch item sets its Shadow lanes row. No await: read and written in one step.
    if (isLaneArmItemAction(first.action)) return switchItemAct(req, reply, coord, first, first.action);
    return deps.withAbandon(coord, async (abandon) => {
      // Read again inside the hold: the item may have moved while this act waited for it.
      const item = coord.itemById(id);
      if (item === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
      const now = deps.now();
      const refusal = endRunItemRefusal(item, 'act', now);
      if (refusal !== null) return refuseRoute(reply, refusal.why, { detail: refusal.detail });
      // D-8558: a refused close's body, the operator's reason and the programme's end; an absent body is the act as before.
      const body = parseItemActBody(req.body ?? undefined, item.action);
      if (!body.ok) return bad(reply, body.detail);
      const runId = (item.action as { runId: number }).runId;
      const read = coord.run(runId);
      if (read.ok && read.run !== null && (TERMINAL_RUN_STATES as readonly string[]).includes(read.run.state)) {
        const settled = coord.moveItem(id, 'settle', 'ccrc', { note: RUN_ALREADY_CLOSED_NOTE }, now, { programmeHasOpenRun: true });
        if (!settled.ok) return refuseRoute(reply, settled.why, { detail: `item ${id} cannot be closed from here` });
        deps.bus.emit('waiting');
        // `alreadyClosed` tells the sheet nothing was abandoned here: the run closed before the operator's tap, so it must not claim
        // an abandon nor a sibling's hold on the workspace.
        return reply.code(200).send({ ok: true, id: runId, state: read.run.state, released: false, childReclaim: 'not-queued', alreadyClosed: true });
      }
      const program = read.ok && read.run !== null ? read.run.program : item.program;
      // Ending the programme needs this run to be its last one open, checked inside the hold, before anything is ended. The
      // end is an end (programme lifecycle W2 review, spec §14): it takes the end's step-up, so it refuses while sign-in is
      // dark, and asks the one decider whether the programme may end at all, both before the run is abandoned.
      let endActor: ProgrammeActor | null = null;
      if (body.programme !== null) {
        if (coord.programOpenRunCount(program) !== 1) {
          return refuseRoute(reply, 'plan-runs-open', { detail: `another run of programme ${program} is not finished: close this run alone, or close that one first` });
        }
        endActor = doors.lastRunEndActor(req, reply);
        if (endActor === null) return reply;
        const may = doors.lastRunEndRefusal(coord, program, body.programme);
        if (may !== null) return refuseRoute(reply, may.why, { detail: may.detail });
      }
      // Held from the check above to the move below: a withdraw or a decline in between is refused (`isActing`).
      const holds = actingItems.get(coord) ?? new Set<number>();
      actingItems.set(coord, holds);
      holds.add(id);
      try {
        const outcome = await abandon(runId, isCloseRefusedAction(item.action) ? refusedCloseDetail(id, body.reason) : `${ABANDON_REQUESTED_PREFIX}${id}`);
        if (!outcome.ok) return deps.sendClose(reply, outcome);
        let moved = coord.moveItem(id, 'act', 'operator', {}, deps.now(), { programmeHasOpenRun: true });
        // The run is abandoned either way. A refused move is mended with a settle; an item the mender already closed is fine;
        // anything else is a fault the operator is told about, never a silent success.
        if (!moved.ok && coord.itemById(id)?.state !== 'done') {
          moved = coord.moveItem(id, 'settle', 'ccrc', { note: RUN_ABANDONED_NOTE }, deps.now(), { programmeHasOpenRun: true });
          if (!moved.ok) {
            deps.bus.emit('waiting');
            return refuseRoute(reply, 'write-failed', { detail: `run ${runId} was abandoned, but item ${id} could not be closed (${moved.why}); it settles on the next read` });
          }
        }
        if (body.programme !== null && endActor !== null) {
          const ended = doors.endWithLastRun(coord, program, body.programme, endActor, lastRunEndWhy(body.programme).why,
            lastRunEndWhy(body.programme).planEndWhy, deps.now());
          if (!ended.ok) {
            deps.bus.emit('waiting');
            return refuseRoute(reply, 'write-failed', { detail: `run ${runId} was closed, but programme ${program} was not ended: ${ended.detail}` });
          }
        }
        deps.bus.emit('waiting');
        return deps.sendClose(reply, outcome);
      } finally {
        holds.delete(id);
      }
    });
  });

  /**
   * `POST /api/items/:id/decline` (D-8076; spec §10): Keep the run. SESSION ONLY and BODY-LESS. The item moves `decline` (open to
   * dismissed) and its asker is mailed in the move's own transaction (A22), so a declined item always has its mail and a failed
   * mail leaves the item open. Applies to an end-request item alone. No await: the item is read and moved in one step.
   */
  app.post('/api/items/:id/decline', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const id = itemIdOf(req);
    if (id === null) return bad(reply, 'the item id is a positive integer');
    const item = coord.itemById(id);
    if (item === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
    // Programme lifecycle W2 (spec §5's decline row): Keep it open, on an end proposal; works while sign-in is dark.
    if (isEndProgrammeAction(item.action)) return doors.decline(req, reply, item);
    const now = deps.now();
    const refusal = endRunItemRefusal(item, 'decline', now);
    if (refusal !== null) return refuseRoute(reply, refusal.why, { detail: refusal.detail });
    if (isActing(coord, id)) return refuseRoute(reply, 'not-open', { detail: ACT_IN_FLIGHT_DETAIL(id) });
    if (isLaneArmItemAction(item.action)) {
      // A switch item's "Not now" (overlord wave 311, review 4828 A): the item closes with its note and the raiser is mailed in
      // the move's own transaction, which frees the row for another switch item. Nothing reads or writes the row.
      const note = switchItemDeclineNote(item.action);
      const declined = coord.moveItemWithMail(id, 'decline', 'operator', { note }, now, { programmeHasOpenRun: true }, (moved) => {
        const mail = switchItemDeclinedMail(moved, note);
        return insertSystemMailTx(coord, null, { fromId: 'operator', toId: moved.raisedBy, runId: null, kind: 'status', subject: mail.subject, body: mail.body });
      });
      if (!declined.ok) return refuseRoute(reply, declined.why, { detail: `item ${id} cannot be declined from here` });
      deps.bus.emit('waiting');
      return reply.code(200).send({ ok: true, item: operatorView(coord, declined.item, now) });
    }
    const action = item.action as { runId: number };
    const res = coord.moveItemWithMail(id, 'decline', 'operator', {}, now, { programmeHasOpenRun: true }, (moved) => {
      const mail = endRequestEndedMail(moved, action.runId, 'declined');
      return insertSystemMailTx(coord, null, { fromId: 'operator', toId: moved.raisedBy, runId: null, kind: 'status', subject: mail.subject, body: mail.body });
    });
    if (!res.ok) return refuseRoute(reply, res.why, { detail: `item ${id} cannot be declined from here` });
    deps.bus.emit('waiting');
    return reply.code(200).send({ ok: true, item: operatorView(coord, res.item, now) });
  });

  /** D-8126: the operator's Seen on a big call. Session-gated like the tick; no box token. Idempotent: a second Seen answers the
   *  same 200 and leaves `seenAt` as the first wrote it. A row that is not a big call has nothing to be Seen (`not-big`). */
  app.post('/api/calls/:id/seen', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const raw = (req.params as { id: string }).id;
    if (!/^[1-9][0-9]{0,15}$/.test(raw)) return bad(reply, 'the call id is a positive integer');
    const id = Number(raw);
    const res = coord.markCallSeen(id, deps.now());
    if (res === 'unknown') return refuseRoute(reply, 'unknown-call', { detail: `no call ${id}` });
    if (res === 'not-big') return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.notBig, { detail: `call ${id} is not a big call: only a big call is Seen` });
    if (res === 'seen') deps.bus.emit('waiting');
    const row = coord.callById(id);
    return reply.code(200).send({ ok: true, call: row === null ? null : callViewOf(row) });
  });

  app.post('/api/items/:id/dismiss', (req, reply) => {
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const id = itemIdOf(req);
    if (id === null) return bad(reply, 'the item id is a positive integer');
    const item = coord.itemById(id);
    if (item === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
    const now = deps.now();
    // Spec D15: the operator may dismiss only while the programme has no open run; `nextItemState` decides it from this. An
    // end proposal is never dismissed (`actionAdmits`, programme lifecycle W2 review): it is confirmed or declined, so its
    // close is recorded in the programme's history and its coordinator is told.
    const res = coord.moveItem(id, 'dismiss', 'operator', {}, now, { programmeHasOpenRun: coord.programmeHasOpenRun(item.program) });
    if (!res.ok) {
      return refuseRoute(reply, res.why, { detail: isEndProgrammeAction(item.action)
        ? `item ${id} proposes its programme's end: confirm it (act) or keep the programme open (decline)` : `item ${id} cannot be dismissed from here` });
    }
    deps.bus.emit('waiting');
    return reply.code(200).send({ ok: true, item: operatorView(coord, res.item, now) });
  });

  /**
   * `PUT /api/items/:id/secret` (plan PL6, spec §5): the operator pastes a secret straight into its slot. A CREDENTIAL ACT, so
   * the account gate runs FIRST, with a step-up, before the body is used: refused while sign-in is not armed (`auth-off`),
   * from a plain-HTTP origin (`insecure-origin`) and without a recent step-up; it never falls back to an unconfirmed save.
   * Then the item: a secret item (`not-a-secret-item`), open (`not-open`), whose programme and slot pass their shapes
   * (`bad-slot`, re-checked before any path is built); the value, 1 to `SECRET_VALUE_MAX` characters and bytes, and ONE line
   * (`secret-not-one-line`: no line break of any kind, `isOneLine`, the operator's rulings on programme item 8 and review 1416
   * A-R5); the tick's
   * preconditions (its coordinator, its mail, no outstanding earlier tick), checked BEFORE the write so a refused tick stores
   * nothing; the write and the masker's registration (`writeOperatorSecret`); then the tick, with the answer
   * `secretAnswer` builds: set and the time, and the tail only when the masker catches the value (`masked`), NEVER the value.
   *
   * ONE SAVE OF A SLOT AT A TIME (review 1389 F2): everything after the gate runs on its programme's chain (`underSlot`, keyed by
   * `programmeChainKey`: every slot and spelling of the programme, review 1466 F11 and F12), so a second save of the same slot
   * starts only once the first has ticked, and then meets `not-open` before it writes anything. The file, its metadata and the
   * masker's row are always one save's. A Remove rides the same chain. An act that
   * waits past `SLOT_WAIT_MS` answers `slot-busy` and does nothing (review 1391 A-3).
   *
   * AFTER THE VALUE IS IN ITS SLOT, EVERY FAILURE IS ONE WORD (review 1389 F3): `stored-not-ticked`, whether the fsync or the
   * metadata after the rename failed, the tick was refused (the coordinator went in between), or the tick or the answer's
   * view threw. Each is caught here, so the route's body error handler never sees it. Saving again replaces the value.
   *
   * THE VALUE GOES NOWHERE ELSE. Not into a refusal, a detail, a log line, the item, the mail or the answer: every refusal
   * below is a fixed word with a fixed detail, a write failure included, and `Cache-Control: no-store` is on every answer.
   */
  /** Each act on a slot runs once that slot's previous act has finished, or answers `busy` past the deadline (`slotChains`,
   *  `ledgersSecrets.ts`, review 1391 A-3). */
  const underSlot = slotChains(deps.slotWaitMs ?? SLOT_WAIT_MS);
  /** `Cache-Control: no-store` on every answer of the two stored-secret doors, refusals included, from `onRequest`: the
   *  account gate's one spelling of it (`noStoreRoute`, `accounts/gate.ts`), which the secret's PUT takes too. */
  const noStore = noStoreRoute.onRequest;
  const slotBusy = (reply: FastifyReply) =>
    refuseRoute(reply, LEDGER_ROUTE_REFUSALS.slotBusy, { detail: 'an earlier save or removal of this secret has not finished; nothing was done, try again' });
  const storedNotTicked = (reply: FastifyReply, id: number) =>
    refuseRoute(reply, LEDGER_ROUTE_REFUSALS.storedNotTicked, { detail: `the secret is stored, but item ${id} was not marked done; save it again` });

  app.put('/api/items/:id/secret', credentialBodyRoute(SECRET_BODY_LIMIT), async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    const coord = deps.coord;
    if (!coord) return refuseRoute(reply, 'not-configured');
    const id = itemIdOf(req);
    if (id === null) return bad(reply, 'the item id is a positive integer');
    const first = coord.itemById(id);
    if (first === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
    // The chain's key is the programme the item names (`programmeChainKey`); inside it every check is made again, on the item as
    // it is then.
    return underSlot(programmeChainKey(first.program), async () => {
      const item = coord.itemById(id);
      if (item === null) return refuseRoute(reply, 'unknown-item', { detail: `no item ${id}` });
      if (item.kind !== 'secret') return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.notSecretItem, { detail: `item ${id} does not ask for a secret` });
      const verdict = nextItemState(item.state, 'tick', 'operator', { programmeHasOpenRun: false });
      if (!verdict.ok) return refuseRoute(reply, verdict.why, { detail: `item ${id} is ${item.state}, not open` });
      const slot = item.secretSlot;
      if (slot === null || !operatorSlotNamesValid(item.program, slot)) {
        return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badSlot, { detail: `item ${id} names a slot this server will not store a secret in` });
      }
      const body: unknown = req.body;
      const value = typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Body)['value'] : undefined;
      if (!isSecretValue(value)) return bad(reply, `the value is 1 to ${SECRET_VALUE_MAX} characters`);
      if (!isOneLine(value)) return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.secretNotOneLine, { detail: 'a secret is one line: it holds no line break' });
      const before = tickPlan(coord, item, secretAnswer({ setAt: deps.now(), tail: secretTailOf(value) }));
      if (!before.ok) return refuseRoute(reply, before.why, { detail: before.detail });
      const setAt = deps.now();
      let meta: OperatorSecretMeta;
      try {
        meta = await writeOperatorSecret(deps.ccrcDir, item.program, slot, value, setAt, deps.registerSecret, id);
      } catch (e) {
        if (e instanceof OperatorSecretStoredUnrecorded) return storedNotTicked(reply, id);
        if (e instanceof OperatorSecretNameCollides) {
          return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.secretNameCollides, {
            detail: 'the box already stores a secret under a programme or slot name that differs from this one only by case; nothing was stored',
          });
        }
        return refuseRoute(reply, 'write-failed', { detail: 'the secret could not be stored; nothing was sent to the coordinator' });
      }
      let ticked: ItemRow;
      try {
        const answer = secretAnswer({ setAt: meta.setAt, tail: meta.tail });
        const fresh = coord.itemById(id);
        if (fresh === null) return storedNotTicked(reply, id);
        const plan = tickPlan(coord, fresh, answer);
        if (!plan.ok) return storedNotTicked(reply, id);
        const res = tickNow(coord, id, answer, plan, setAt);
        if (!res.ok) return storedNotTicked(reply, id);
        ticked = res.item;
      } catch {
        return storedNotTicked(reply, id);
      }
      let view: ItemView;
      try {
        view = operatorView(coord, ticked, setAt);
      } catch {
        deps.bus.emit('waiting');
        return storedNotTicked(reply, id);
      }
      deps.bus.emit('waiting');
      return reply.code(200).send({ ok: true, secret: meta, item: view });
    }, () => slotBusy(reply));
  });

  /**
   * `GET /api/programmes/:slug/secrets` (the operator's ruling on programme item 9): the programme's stored secrets, by slot
   * name, with when each was saved and the item that asked for it (`StoredSecretsAnswer`). NAMES AND RECORDS ONLY: no part of
   * any value, no tail, no length. A store that could not be read is `secrets-unreadable`, never an answer with no slots; a
   * programme name that fails its shape is `bad-slot`, before any path is built. Session-gated, no box token, no step-up: it
   * reads no value.
   */
  app.get('/api/programmes/:slug/secrets', { onRequest: noStore }, (req, reply) => {
    const slug = (req.params as { slug: string }).slug;
    const read = readStoredSecrets(deps.ccrcDir, slug);
    if (read.state === 'invalid') return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badSlot, { detail: 'that programme name is not one this server stores secrets under' });
    if (read.state === 'unreadable') {
      return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.secretsUnreadable, { detail: 'the stored secrets of this programme could not be read' });
    }
    const coord = deps.coord;
    const slots: StoredSecret[] = read.slots.map((s) => {
      const item = s.item === null || !coord ? null : coord.itemById(s.item);
      return { slot: s.slot, setAt: s.setAt, item: item !== null && item.program === slug ? { id: item.id, title: item.title } : null };
    });
    const answer: StoredSecretsAnswer = { ok: true, program: slug, slots };
    return reply.code(200).send(answer);
  });

  /**
   * `DELETE /api/programmes/:slug/secrets/:slot` (the operator's ruling on programme item 9): removes one stored secret. A
   * CREDENTIAL ACT, in the PUT's order: the account gate with a step-up FIRST, then both names re-checked (`bad-slot`), then,
   * on the slot's chain, the path built and the slot removed (`removeOperatorSecret`: the value file, its record, its leftover
   * temps). Then the masker retires the slot's lane (`retireSecret`): the removed value is still masked for the life of this
   * process, and its rows leave the table, so nothing reloads them after a restart, EXCEPT in two arms that keep them there
   * (review 1418 A2): a retire whose read of the lane's rows failed (they stay in the table, review 1416 A-S5), and a delete
   * still held on a busy coord.db when the process stops. Those rows reload after a restart and go on masking the removed
   * value (the safe side) until a save of the slot replaces them, unless a rotation came before the restart: then they match
   * nothing, because previous box tokens are memory-only (`accounts/mask.ts`'s module header, A ROTATION …; review 1440 F5), and only keep the re-key retrying
   * (review 1426 F-E). Nothing on disk is unmasked by it: the value file is gone. Nothing stored: `secret-not-stored` (the lane is retired all the same, so a
   * row left by a slot removed by hand stops being re-keyed, review 1391 A-2). A value file that cannot be removed:
   * `remove-failed`, and nothing else changes. Every answer is a fixed word with a fixed detail; none carries the value, which
   * this door never reads.
   */
  app.delete('/api/programmes/:slug/secrets/:slot', { onRequest: noStore }, async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null, stepUp: true }).pass) return reply;
    const { slug, slot } = req.params as { slug: string; slot: string };
    if (!operatorSlotNamesValid(slug, slot)) {
      return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.badSlot, { detail: 'that programme or slot name is not one this server stores a secret under' });
    }
    return underSlot(programmeChainKey(slug), async () => {
      let done: 'removed' | 'none';
      try {
        done = await removeOperatorSecret(deps.ccrcDir, slug, slot);
      } catch {
        return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.removeFailed, { detail: 'the stored secret could not be removed; nothing was changed' });
      }
      deps.retireSecret(operatorSecretLaneId(slug, slot));
      deps.bus.emit('waiting');
      if (done === 'none') return refuseRoute(reply, LEDGER_ROUTE_REFUSALS.secretNotStored, { detail: `no secret is stored in ${slot}` });
      const answer: SecretRemoveAnswer = { ok: true, slot };
      return reply.code(200).send(answer);
    }, () => slotBusy(reply));
  });
}
