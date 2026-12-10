// The Overlord door table (Overlord W1, gates A, plan w1-gates.md Task 1; spec Table 11.2, Table 3.6b, §3.6 H2). Ring L1,
// context C5: pure data and one lookup, importing L0 `shared/` by type only. One row per door, keyed by a kebab name, and the
// row says which routes file registers it, its group, its verb class and, for an Overlord door, whether it writes, the server
// word that step 2 of the gate order checks, and what a caller that is not the Overlord is served. A route's handler names its
// row through `doorRow(key)`, so the gate and the census read ONE table.
//
// APPEND-ONLY REGISTRY: each piece that adds an Overlord route adds its row here (the timers piece, the claim door, the hook
// reports, the sandbox and the ladder). `overlord-doors-census.test.ts` reads the table against the routes files in both
// directions: every row is registered in its file, and every registration of `coord/overlordRoutes.ts` and
// `continuity/routes.ts` has a row or a `NOT_OVERLORD_DOORS` entry. An Overlord door carries the ladder's two columns (gates B):
// its door class (steps 4 and 10) and its act kind (step 10's cell). The ladder's operator doors are listed below.
import type { VerbClass } from '../../../shared/overlord-identity.js';
import type { OverlordActKind } from '../../../shared/overlord.js';
import type { DoorClass } from './overlordLadder.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

interface DoorBase {
  readonly method: HttpMethod;
  readonly path: string;
  /** The repo-relative routes file that registers it. */
  readonly file: string;
  readonly verbClass: VerbClass;
}

/** An Overlord door (Table 11.2's first group): the gate order binds the designated session's calls. */
export interface OverlordDoorRow extends DoorBase {
  readonly group: 'overlord';
  /** A write runs the fence (steps 5 and 7), the witness (7a) and the counter. */
  readonly write: boolean;
  /** Step 2's word (Table 11.1d): `continuity-v1` for W1a's doors, `timers-v1` for the timers, `overlord-v1` for W1's. */
  readonly word: string;
  /** A caller that is not the Overlord: refused `not-the-overlord`, or served in the hook's group. */
  readonly others: 'refuse' | 'hook';
  /** The ladder's door class: `card-probe-note` skips steps 3, 4, 6, 8, 9 and 10 (§11.2; slug handover-is-a-note-door). */
  readonly ladderClass: DoorClass;
  /** Step 10's cell (an act kind of the catalogue, `shared/overlord.ts`), or null: the door performs no act kind, so step 10
   *  is skipped for it and only for it (the timer doors, §11.2: "a timer is no act kind"; slug timer-doors-name-no-act-kind; and
   *  the name pool door, design 2026-12-02 section 6.1: a batch of names is no act on the fleet). */
  readonly act: OverlordActKind | null;
  /** What step 1 does when the designation cannot be read: `refuse` every caller (gates B's answer), or decide `by-profile`:
   *  a caller whose launch profile is measured and not the Overlord's, or absent, is another session (the timer doors, so a
   *  coordinator's and a worker's timers keep working; slug timer-doors-unmeasured-designation-by-profile). */
  readonly unmeasuredDesignation: 'refuse' | 'by-profile';
}

/** An operator door: the account gate, or a console that works dark, then the actor through the port. */
export interface OperatorDoorRow extends DoorBase { readonly group: 'operator' }

export type DoorRow = OverlordDoorRow | OperatorDoorRow;

const CONTINUITY = 'server/src/continuity/routes.ts';
const OVERLORD = 'server/src/coord/overlordRoutes.ts';
const LEDGERS = 'server/src/coord/ledgersRoutes.ts';
const LINKING = 'server/src/linking/routes.ts';
const INBOX = 'server/src/coord/overlordInboxRoutes.ts';
const HISTORY = 'server/src/coord/overlordHistoryRoutes.ts';
const SEQUENCE = 'server/src/coord/overlordSequenceRoutes.ts';
const BOARD = 'server/src/coord/overlordBoardRoutes.ts';
const ACTS = 'server/src/coord/overlordActRoutes.ts';
const READERS = 'server/src/coord/overlordReaderRoutes.ts';
const NAME_POOL = 'server/src/coord/overlordNamePoolRoutes.ts';
const RESEARCH = 'server/src/coord/overlordResearchRoutes.ts';

const operator = (method: HttpMethod, path: string, file: string, verbClass: VerbClass): OperatorDoorRow =>
  ({ group: 'operator', method, path, file, verbClass });
const continuity = (method: HttpMethod, path: string, verbClass: VerbClass, write: boolean, act: OverlordActKind): OverlordDoorRow =>
  ({ group: 'overlord', method, path, file: CONTINUITY, verbClass, write, word: 'continuity-v1', others: 'hook', ladderClass: 'card-probe-note', act,
    unmeasuredDesignation: 'refuse' });
/** A timer door (Overlord W1, the Overlord's timers): every other session keeps W1a's path (`hook`), all ten steps run but
 *  step 10, and an unreadable designation is decided by the caller's launch profile. */
const timer = (method: HttpMethod, path: string, verbClass: VerbClass, write: boolean): OverlordDoorRow =>
  ({ group: 'overlord', method, path, file: CONTINUITY, verbClass, write, word: 'timers-v1', others: 'hook', ladderClass: 'other', act: null,
    unmeasuredDesignation: 'by-profile' });
/** A reader door (W2r PR 1, C94): a view, not fenced, others refused, step 10's cell `read`, behind its own server word
 *  (`overlord-readers-v1`, so a newer client refuses locally against an older server). */
const reader = (method: HttpMethod, path: string): OverlordDoorRow =>
  ({ group: 'overlord', method, path, file: READERS, verbClass: 'view', write: false, word: 'overlord-readers-v1', others: 'refuse',
    ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse' });

export const OVERLORD_DOORS: Readonly<Record<string, DoorRow>> = {
  designate: operator('POST', '/api/overlord/designate', OVERLORD, 'admin'),
  retire: operator('DELETE', '/api/overlord/designate', OVERLORD, 'admin'),
  // Designation B: Rebind the Overlord (a step-up) and Restart the Overlord (a recovery with none, `restart-needs-no-step-up`).
  rebind: operator('POST', '/api/overlord/rebind', OVERLORD, 'admin'),
  restart: operator('POST', '/api/overlord/restart', OVERLORD, 'admin'),
  designation: operator('GET', '/api/overlord/designation', OVERLORD, 'view'),
  model: operator('POST', '/api/overlord/model', OVERLORD, 'admin'),
  'account-set': operator('POST', '/api/overlord/account-set', OVERLORD, 'admin'),
  ladder: operator('GET', '/api/overlord/ladder', OVERLORD, 'view'),
  // The readiness word (§6.4, C23, H20): the operator's read of whether the Overlord can take a question; no act, no box token.
  readiness: operator('GET', '/api/overlord/readiness', OVERLORD, 'view'),
  // The chat's thread and an earlier generation's page (W1 chat): the operator's reads, behind the account gate; no act, no box token.
  chat: operator('GET', '/api/overlord/chat', OVERLORD, 'view'),
  'chat-earlier': operator('GET', '/api/overlord/chat/earlier', OVERLORD, 'view'),
  // The operator's read of the invariant monitor (sequence C, §10.4, question 18): the last pass, the findings of both modes and
  // the counts, where the shadow record is read before the row is armed; session-gated, no box token, no step-up.
  invariants: operator('GET', '/api/overlord/invariants', OVERLORD, 'view'),
  // The act journal's signed head (W2 act journal A, §7.6 H27): the operator's read of the newest head, the server key's public
  // half and one record's digest; session-gated, no box token, no step-up; it writes nothing.
  'act-head': operator('GET', '/api/overlord/act-head', OVERLORD, 'view'),
  rung: operator('POST', '/api/overlord/rung', OVERLORD, 'admin'),
  pause: operator('POST', '/api/overlord/pause', OVERLORD, 'admin'),
  'latch-clear': operator('POST', '/api/overlord/latches/:cause/clear', OVERLORD, 'admin'),
  // The console's authority witness exchange (authority journal B, §7.6): the account gate with no step-up; it reads and offers.
  witness: operator('POST', '/api/overlord/witness', OVERLORD, 'view'),
  // Confirm the restore (authority journal C): the guard's state for the banner, and the door behind the step-up.
  'restore-read': operator('GET', '/api/overlord/restore', OVERLORD, 'view'),
  'restore-confirm': operator('POST', '/api/overlord/restore/confirm', OVERLORD, 'admin'),
  // The start consent (auto-start PR 1, §3.2.1): the account gate, with the step-up for `on`; Off and Try again with none.
  'auto-start': operator('POST', '/api/overlord/auto-start', OVERLORD, 'admin'),
  'portfolio-rank': operator('POST', '/api/portfolio/rank', LEDGERS, 'admin'),
  'goals-ratify': operator('POST', '/api/programmes/:slug/goals/ratify', LEDGERS, 'admin'),
  'private-names-read': operator('GET', '/api/overlord/private-names', 'server/src/operatorModel/nameListRoutes.ts', 'view'),
  'private-names-write': operator('PUT', '/api/overlord/private-names', 'server/src/operatorModel/nameListRoutes.ts', 'admin'),
  // The operator's Seen on an act (Overlord W2, act reads A): behind the account gate with no step-up, a write of one flag that
  // records no actor, so class `view` as the witness door's is (the account gate is its whole check).
  'act-seen': operator('POST', '/api/acts/:id/seen', ACTS, 'view'),
  card: continuity('GET', '/api/sessions/:id/card', 'view', false, 'read'),
  // The card's recording page: the one registration a second row names (question 12), because its last page records a read.
  'card-record': continuity('GET', '/api/sessions/:id/card', 'view', true, 'read'),
  'notes-write': continuity('POST', '/api/sessions/:id/notes', 'operate', true, 'write-note'),
  'notes-read': continuity('GET', '/api/sessions/:id/notes', 'view', false, 'read'),
  handover: continuity('POST', '/api/sessions/:id/handover', 'operate', true, 'write-note'),
  'probe-read': continuity('GET', '/api/sessions/:id/probe', 'view', false, 'read'),
  'probe-answer': continuity('POST', '/api/sessions/:id/probe', 'operate', true, 'write-note'),
  // D-8809: the Overlord's confirm of one team candidate (Linear hierarchy wave 8): the first Overlord door of class `other`,
  // so every step of the order runs, and its act is allowed at `full` only.
  'link-team': {
    group: 'overlord', method: 'POST', path: '/api/linking/confirm', file: LINKING, verbClass: 'operate', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'link-team', unmeasuredDesignation: 'refuse',
  },
  // The Overlord's inbox doors (W1 inbox piece, Task 3; question 15): `write: true` on the two reads is the fence, as on `card-record`,
  // so a forger of the attribution reads no word and spends no ceiling; their verb class stays `view`.
  inbox: {
    group: 'overlord', method: 'GET', path: '/api/overlord/inbox', file: INBOX, verbClass: 'view', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse',
  },
  messages: {
    group: 'overlord', method: 'GET', path: '/api/overlord/messages/:id', file: INBOX, verbClass: 'view', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse',
  },
  acknowledge: {
    group: 'overlord', method: 'POST', path: '/api/overlord/messages/:id/acknowledge', file: INBOX, verbClass: 'operate', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'acknowledge', unmeasuredDesignation: 'refuse',
  },
  // The Overlord's history door (W1, PR B1): a read, so verb class `view`; a POST only so free text rides the body (ruled R7).
  // NOT fenced (`write: false`, board B2, slug history-and-board-reads-attributed-not-proven, docs/superpowers/programs/overlord/w1-board-b2.md): a reader reads it through
  // the door process's read tool, which serves unfenced views only; so its read runner says `unfenced`, its ceiling counts every
  // attributed served read, and a read is attributed to the Overlord, not proven its own (proven reader reads: way B, later).
  history: {
    group: 'overlord', method: 'POST', path: '/api/overlord/history', file: HISTORY, verbClass: 'view', write: false,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse',
  },
  // The Overlord's cursor read of the sequence (W1, sequence C; plan Task 7's table): a read, verb class `view`, and NOT fenced
  // (`write: false`): its lines are server words and ids, so its read runner says `unfenced` and its ceiling counts every
  // attributed served line (question 18); a fence is a later piece's. Others refused: no session but the Overlord reads the cursor.
  sequence: {
    group: 'overlord', method: 'GET', path: '/api/overlord/sequence', file: SEQUENCE, verbClass: 'view', write: false,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse',
  },
  // The Overlord's board (W1, PR B2; plan Task 6, Table 11.1e): a read, verb class `view`, NOT fenced (`write: false`, slug history-and-board-reads-attributed-not-proven),
  // as history is and for the same reason: a reader reads it through the read tool. Its ceiling counts every attributed served read.
  board: {
    group: 'overlord', method: 'GET', path: '/api/overlord/board', file: BOARD, verbClass: 'view', write: false,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse',
  },
  // The reader doors (W2r PR 1, C94; plan 2026-12-03-overlord-reader-doors.md): five views over readers the console already reads,
  // each the board's row in every column but its server word, NOT fenced (`write: false`, slug history-and-board-reads-attributed-not-proven), so a reader
  // reads each through the read tool and each ceiling counts every attributed served read. Others are refused.
  docs: reader('POST', '/api/overlord/docs'),
  item: reader('GET', '/api/overlord/items/:id'),
  'programme-story': reader('GET', '/api/overlord/programmes/:slug/story'),
  landing: reader('GET', '/api/overlord/landing'),
  feed: reader('GET', '/api/overlord/feed'),
  // The name pool's two doors (delegated rulings PR 13; design 2026-12-02 section 6.1): the read of one open ask, a view, and the
  // batch that answers it. Both are fenced (`write: true`, the read as `inbox` is: a forger of the attribution reads no word and
  // spends no ceiling), and others are refused. The read's cell is `read`; the batch performs no act kind (`act: null`): a name
  // is never an act on the fleet, so step 10 is skipped for it as for the timer doors.
  'name-pool-read': {
    group: 'overlord', method: 'GET', path: '/api/overlord/name-pool/:askId', file: NAME_POOL, verbClass: 'view', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: 'read', unmeasuredDesignation: 'refuse',
  },
  'name-pool': {
    group: 'overlord', method: 'POST', path: '/api/overlord/name-pool', file: NAME_POOL, verbClass: 'operate', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: null, unmeasuredDesignation: 'refuse',
  },
  // The research ask door (Overlord W2r PR 3; spec §3.9 C93, C95): fenced, others refused, and no act kind (`act: null`): in this
  // build a question is only recorded, in shadow, and nothing leaves, so it is no act on the fleet.
  research: {
    group: 'overlord', method: 'POST', path: '/api/overlord/research', file: RESEARCH, verbClass: 'operate', write: true,
    word: 'overlord-v1', others: 'refuse', ladderClass: 'other', act: null, unmeasuredDesignation: 'refuse',
  },
  // The timer doors (Overlord W1, the Overlord's timers): the set and the cancel are writes (the fence, the witness and the
  // counter, which `DOOR_TOOLS`' fenced rows present); the list is a read.
  'timer-set': timer('POST', '/api/timers', 'operate', true),
  'timer-list': timer('GET', '/api/timers', 'view', false),
  'timer-cancel': timer('POST', '/api/timers/:id/cancel', 'operate', true),
};

/** The row a registration names, by its key. A key the table lacks throws: a programming error the census catches. */
export function doorRow(key: string): DoorRow {
  const row = Object.prototype.hasOwnProperty.call(OVERLORD_DOORS, key) ? OVERLORD_DOORS[key] : undefined;
  if (row === undefined) throw new Error(`overlordDoors: no door row named ${key}`);
  return row;
}

/** `continuity/routes.ts`'s registrations that are not Overlord doors, keyed `METHOD path`, each with its reason (the
 *  census's other direction for that file, F8). */
export const NOT_OVERLORD_DOORS: Readonly<Record<string, { readonly file: string; readonly why: string }>> = {
  'POST /api/sessions/:id/start': { file: CONTINUITY, why: "the hook's SessionStart report: a box-token machine lane in the hook's group" },
  'POST /api/sessions/:id/start/loads': { file: CONTINUITY, why: "the hook's report of what a start loaded: the hook's group, box token" },
  'POST /api/sessions/:id/act-key': { file: CONTINUITY, why: "the door process's one claim of its act key: a box-token machine lane, before any fence (W1 door process A1)" },
  'POST /api/sessions/:id/report': { file: CONTINUITY, why: "the hook's report door (witness, reader and model-switch reports): a box-token machine lane in the hook's group (W1 door process B1)" },
  'GET /api/sessions/:id/timers': { file: CONTINUITY, why: "the operator's read of a session's timers: session-gated, no box token" },
  'POST /api/sessions/:id/timers/:timerId/cancel': { file: CONTINUITY, why: "the operator's cancel of a session's timer: session-gated, no box token" },
  'GET /api/continuity/renewal-backstop': { file: CONTINUITY, why: "the operator's read of the daily renewal backstop: session-gated, no box token" },
  'POST /api/continuity/renewal-backstop': { file: CONTINUITY, why: "the operator's daily renewal backstop setting: session-gated, no box token" },
  'POST /api/sessions/:id/renew': { file: CONTINUITY, why: "the operator's Renew now on one session: session-gated, no box token" },
  'GET /api/coord/renewal-mode': { file: CONTINUITY, why: "the operator's read of when soft renewals happen: session-gated, no box token" },
  'POST /api/coord/renewal-mode': { file: CONTINUITY, why: "the operator's setting of when soft renewals happen: session-gated, no box token" },
  'GET /api/continuity/account-holds': { file: CONTINUITY, why: "the operator's read of the standing account holds: session-gated, no box token" },
  'GET /api/acts': { file: ACTS, why: "the act read: a coordinator's five fields with the box token, or the console's whole row with a session; no Overlord gate" },
  'POST /api/continuity/account-holds/:lane/clear': { file: CONTINUITY, why: "the operator's clear of one account hold, recording who cleared it: session-gated, no box token" },
};

