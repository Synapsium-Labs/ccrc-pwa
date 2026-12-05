// The Operator Model's vocabulary (context C11; Overlord W1 private store plan, Task 2). L0: the PWA bundles `shared/*.ts`, so it
// imports no `node:*` module and nothing outside `shared/`; its one import is another L0 file, the injected-prompt list
// (`shared/injected-prompts.mjs`), for the nudge line's head (Overlord W1 chat: the chat's recogniser reads the line the mail lane
// types, so the line has one grammar, here). The operator's messages to the designated session: their states, the events that
// move them, the actor allowed each event, the message moves table, the settlement kinds, the read ledger's words, the text bound,
// the nudge's line and subject helpers and the wire row. Each runtime list is derived from its map, so a word is spelled once.
import { INJECTED_PROMPTS } from './injected-prompts.mjs';
import type { ReplyOpener } from './continuity-reports.js';

const MESSAGE_STATE_MAP = {
  recorded: 'the row committed; no nudge is queued yet',
  queued: "the nudge's delivery is queued behind the mail gate",
  delivered: 'the nudge was typed into the pane',
  'picked-up': 'the prompt hook reported the id',
  settled: 'a door cited it, acknowledge settled it, or the route marked it',
  spent: 'a root request cited it (W2)',
} as const;
export type MessageState = keyof typeof MESSAGE_STATE_MAP;
export const MESSAGE_STATES = Object.keys(MESSAGE_STATE_MAP) as MessageState[];
export const isMessageState = (v: unknown): v is MessageState =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(MESSAGE_STATE_MAP, v);

const MESSAGE_EVENT_MAP = {
  queue: "the nudge's delivery row was queued",
  deliver: 'the mail lane typed the nudge',
  'pick-up': "the prompt hook reported the nudge's id",
  settle: 'a citing door, acknowledge, or the settlement mark settled it',
  spend: 'a root request cited it (W2)',
  unsettle: 'the boot pass found a settlement no row proves (I8)',
} as const;
export type MessageEvent = keyof typeof MESSAGE_EVENT_MAP;
export const MESSAGE_EVENTS = Object.keys(MESSAGE_EVENT_MAP) as MessageEvent[];
export const isMessageEvent = (v: unknown): v is MessageEvent =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(MESSAGE_EVENT_MAP, v);

const MESSAGE_ACTOR_MAP = {
  route: 'the prompt route (queue; settle by the mark)',
  'mail-lane': 'the mail lane (deliver)',
  hook: "the hook's pick-up report door (pick-up)",
  acknowledge: 'the acknowledge door (settle)',
  'citing-door': 'a door that cites the message, after its own commit (settle, spend)',
  'boot-pass': 'the boot pass (unsettle; queue, for a nudge never queued; deliver, for a queued row whose nudge is acked (F3); spend, W2)',
} as const;
export type MessageActor = keyof typeof MESSAGE_ACTOR_MAP;
export const MESSAGE_ACTORS = Object.keys(MESSAGE_ACTOR_MAP) as MessageActor[];
export const isMessageActor = (v: unknown): v is MessageActor =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(MESSAGE_ACTOR_MAP, v);

/** Who may send each event. */
export const MESSAGE_EVENT_ACTORS: Readonly<Record<MessageEvent, readonly MessageActor[]>> = {
  queue: ['route', 'boot-pass'],
  deliver: ['mail-lane', 'boot-pass'],
  'pick-up': ['hook'],
  settle: ['route', 'acknowledge', 'citing-door'],
  spend: ['citing-door', 'boot-pass'],
  unsettle: ['boot-pass'],
};

const SETTLED_BY_MAP = { cite: 'a citing door', acknowledge: 'the acknowledge door', mark: "the route's settlement mark" } as const;
export type SettledBy = keyof typeof SETTLED_BY_MAP;
export const SETTLED_BY = Object.keys(SETTLED_BY_MAP) as SettledBy[];
export const isSettledBy = (v: unknown): v is SettledBy =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(SETTLED_BY_MAP, v);
/** What a `settle` records as its `settledBy`, by the actor that sent it. */
export const SETTLED_BY_ACTOR: Readonly<Record<'route' | 'acknowledge' | 'citing-door', SettledBy>> = {
  route: 'mark', acknowledge: 'acknowledge', 'citing-door': 'cite',
};

/** Where an accepted move takes a row: a state, or, for `unsettle`, the furthest delivery stage its stamps prove
 *  (`deliveryStageOf`, `server/src/operatorModel/messages.ts`). */
export type MessageMoveTarget = MessageState | 'delivery-stage';

/** state × event → next state, or absent where the move is refused. A delivery event on a row past its stage keeps its
 *  state and stamps the time only. `deliver` and `pick-up` may arrive out of order across processes, so each skips the
 *  stages it did not see. Total from W1: `spend` is W2's. Table 1 of the plan. */
export const MESSAGE_MOVES: Readonly<Record<MessageState, Readonly<Partial<Record<MessageEvent, MessageMoveTarget>>>>> = {
  recorded: { queue: 'queued', deliver: 'delivered', 'pick-up': 'picked-up', settle: 'settled', spend: 'spent' },
  queued: { deliver: 'delivered', 'pick-up': 'picked-up', settle: 'settled', spend: 'spent' },
  delivered: { 'pick-up': 'picked-up', settle: 'settled', spend: 'spent' },
  'picked-up': { deliver: 'picked-up', settle: 'settled', spend: 'spent' },
  settled: { queue: 'settled', deliver: 'settled', 'pick-up': 'settled', spend: 'spent', unsettle: 'delivery-stage' },
  spent: { queue: 'spent', deliver: 'spent', 'pick-up': 'spent' },
};

/** The stamp column each event writes when it is null. `unsettle` writes none: it clears the settlement pair. */
export const MESSAGE_EVENT_STAMP: Readonly<Record<MessageEvent, MessageStamp | null>> = {
  queue: 'queuedAt', deliver: 'deliveredAt', 'pick-up': 'pickedUpAt', settle: 'settledAt', spend: 'spentAt', unsettle: null,
};
const MESSAGE_STAMP_MAP = {
  queuedAt: 'the nudge was queued', deliveredAt: 'the nudge was typed', pickedUpAt: 'the hook reported the id',
  settledAt: 'it was settled', spentAt: 'a root request cited it',
} as const;
export type MessageStamp = keyof typeof MESSAGE_STAMP_MAP;
export const MESSAGE_STAMPS = Object.keys(MESSAGE_STAMP_MAP) as MessageStamp[];

/** The message text's bound, in UTF-8 bytes, the cut mark included (slug `message-text-cap`). */
export const MESSAGE_TEXT_MAX_BYTES = 16_384;

/** The nudge mail's sender and subject (slug `message-nudge-rides-the-mail-lane`): system mail from `operator`. */
export const OPERATOR_MESSAGE_SENDER = 'operator';
const SUBJECT_PREFIX = 'operator-message:';
export const operatorMessageSubject = (id: number): string => `${SUBJECT_PREFIX}${id}`;
/** The id a nudge's subject names, or null: a positive safe integer in canonical decimal, nothing else. */
export function operatorMessageIdOf(subject: string): number | null {
  if (!subject.startsWith(SUBJECT_PREFIX)) return null;
  const digits = subject.slice(SUBJECT_PREFIX.length);
  if (!/^[1-9][0-9]*$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) ? n : null;
}
export const isOperatorMessageMail = (m: { readonly fromId: string; readonly subject: string }): boolean =>
  m.fromId === OPERATOR_MESSAGE_SENDER && operatorMessageIdOf(m.subject) !== null;
const NUDGE_MARKER_HEAD = 'Operator message ';
const NUDGE_MARKER = new RegExp(`${NUDGE_MARKER_HEAD.trim().replace(' ', '\\s+')}\\s+[1-9][0-9]*\\s*:`);
/** The nudge mail's body: the id and the `messages` door, never the text (the private store plan, Task 6; the route's
 *  nudge and the boot pass's re-nudge say the same words). */
export const operatorMessageNudgeBody = (id: number): string => `${NUDGE_MARKER_HEAD}${id}: read it with your messages door.`;
/** The whole line the mail lane types for an operator message: the mail nudge's generic head, so `sendPrompt`'s 24-character
 *  echo needle and the injected-prompt census are unchanged, then the body above. `envelope.ts#renderOperatorMessageNudge`
 *  types exactly this, and `operatorMessageNudgeIdOf` reads it back (the Overlord W1 chat plan, question 6). */
export const operatorMessageNudgeLine = (id: number): string => `${INJECTED_PROMPTS['mail-nudge'].text} ${operatorMessageNudgeBody(id)}`;
const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUDGE_LINE = new RegExp(
  `^${escapeRe(`${INJECTED_PROMPTS['mail-nudge'].text} ${NUDGE_MARKER_HEAD}`)}([1-9][0-9]*)${escapeRe(': read it with your messages door.')}$`,
);
/** The id a transcript user turn names when it is exactly an operator message's nudge line, or null. One trailing newline is
 *  trimmed and nothing else (the injected-prompt reader's rule); a leading space, a trailing word, a zero, a sign, a decimal or
 *  an id past the largest safe integer is no nudge. */
export function operatorMessageNudgeIdOf(line: string): number | null {
  if (typeof line !== 'string') return null;
  const whole = line.endsWith('\n') ? line.slice(0, -1) : line;
  const m = NUDGE_LINE.exec(whole);
  if (m === null) return null;
  const n = Number(m[1]);
  return Number.isSafeInteger(n) ? n : null;
}
/** Whether a box's text carries an operator message's nudge marker (`Operator message <id>:`), wherever a narrow pane wrapped it. The
 *  generic mail nudge's resume asks it so it never presses Enter on that line: the line names one message, and the generic head it
 *  opens with is shared (review 2550 F2). */
export const carriesOperatorMessageMarker = (boxText: string): boolean => NUDGE_MARKER.test(boxText);
/** The key under which the prompt route marks the operator's newest message to the designated session in W1a's
 *  `operator_marks` (slug `overlord-mark-key`): `@` can begin no programme slug, so it names no programme. */
export const OVERLORD_OPERATOR_MARK = '@overlord';

/** The console's send key for one composed message (open question 17): 16 to 64 characters of `[A-Za-z0-9_-]`. */
export const SEND_KEY_MIN_CHARS = 16;
export const SEND_KEY_MAX_CHARS = 64;
const SEND_KEY_SHAPE = new RegExp(`^[A-Za-z0-9_-]{${SEND_KEY_MIN_CHARS},${SEND_KEY_MAX_CHARS}}$`);
export const isSendKey = (v: unknown): v is string => typeof v === 'string' && SEND_KEY_SHAPE.test(v);

const READ_DOOR_MAP = {
  board: "the Overlord's board read",
  messages: "the operator's messages read",
  inbox: "the Overlord's inbox read",
  history: "the Overlord's history read",
  sequence: "the sequence cursor's read",
  chat: "the operator's read of the Overlord's chat thread",
  'chat-history': "the operator's read of one page of an earlier generation",
  'open-request': "the open door's citation read: a message's state, time and hash match, never its text (W2)",
  'mail-quote': "a mail fetch's quote read: a cited message's text, rehash and time, never text off the record (W2)",
  // The reader doors (W2r PR 1, C94): unfenced views over the readers the console already reads, each through the read tool.
  docs: "the Overlord's documents read: the Docs reader's projects, a tree or one committed file",
  item: "the Overlord's read of one item, whatever its state, held items included (C94)",
  'programme-story': "the Overlord's read of a programme's story",
  landing: "the Overlord's read of a project's landing line",
  feed: "the Overlord's read of the feed of run events",
  // The name pool (delegated rulings PR 13): one open ask's character, theme, most and the names its pool has held.
  'name-pool-read': "the Overlord's read of one name pool ask",
  // The research ask door (W2r PR 3, C95): one line an ask, written with the question in one transaction; in shadow its outcome
  // is the answer word, never a served line.
  research: "the Overlord's research ask, recorded with its question",
} as const;   // W4 adds model
export type ReadDoor = keyof typeof READ_DOOR_MAP;
export const READ_DOORS = Object.keys(READ_DOOR_MAP) as ReadDoor[];
export const isReadDoor = (v: unknown): v is ReadDoor =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(READ_DOOR_MAP, v);

const READ_CALLER_MAP = {
  overlord: 'the designated session',
  reader: 'one of its readers, through the door process',
  operator: "the operator's signed-in console",
  recipient: "a mail's recipient, reading the Overlord's quote at fetch: its generation and turn are not read, so unmeasured (W2)",
} as const;
export type ReadCaller = keyof typeof READ_CALLER_MAP;
export const READ_CALLERS = Object.keys(READ_CALLER_MAP) as ReadCaller[];
export const isReadCaller = (v: unknown): v is ReadCaller =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(READ_CALLER_MAP, v);

/** How the line's `generation` was read: measured, unmeasured, or not a session's read (the console's). */
const GENERATION_READ_MAP = {
  measured: 'the caller generation was read',
  unmeasured: 'the caller generation could not be read',
  'not-a-session': "the operator's console has no generation",
} as const;
export type GenerationRead = keyof typeof GENERATION_READ_MAP;
export const GENERATION_READS = Object.keys(GENERATION_READ_MAP) as GenerationRead[];
export const isGenerationRead = (v: unknown): v is GenerationRead =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(GENERATION_READ_MAP, v);

/** The turn marker reader's words, mirrored: `TURN_MARK_STATES` and `TurnMarkUnread` (`server/src/coord/stall.ts`). A
 *  parity test holds the mirror equal in both directions (slug `null-turn-state-is-a-console-read`). */
export const READ_TURN_STATES = ['working', 'done', 'failed', 'absent', 'unmeasured', 'malformed', 'foreign', 'stale'] as const;
export type ReadTurnState = (typeof READ_TURN_STATES)[number];
export const isReadTurnState = (v: unknown): v is ReadTurnState =>
  typeof v === 'string' && (READ_TURN_STATES as readonly string[]).includes(v);

/** The read ledger's bounds: a scope is the door's canonical target, an outcome the door's own kebab word. */
export const READ_SCOPE_MAX_CHARS = 200;
export const READ_OUTCOME_MAX_CHARS = 40;

/** One read line, as a door states it. */
export interface ReadLine {
  readonly at: number;
  readonly door: ReadDoor;
  readonly caller: ReadCaller;
  readonly scope: string;
  readonly count: number;
  readonly outcome: string;
  readonly generation: number | null;
  readonly generationRead: GenerationRead;
  readonly turnState: ReadTurnState | null;
}

/** One message as the inbox, `messages` and the chat read it. */
export interface OperatorMessageRow {
  readonly id: number;
  readonly at: number;
  readonly term: number;
  readonly state: MessageState | 'unknown';
  readonly text: string;
  readonly cut: boolean;
  readonly sha256: string;
  readonly queuedAt: number | null;
  readonly deliveredAt: number | null;
  readonly pickedUpAt: number | null;
  readonly settledAt: number | null;
  readonly settledBy: SettledBy | 'unknown' | null;
  readonly spentAt: number | null;
  /** Sent under the chat's off-the-record toggle (§9.4 rule 9): still recorded and answered, but no feed learns from it. A row
   *  written before the column reads false. */
  readonly offRecord: boolean;
}

// ── The Overlord's replies (Overlord W1 chat, PR B; plan `w1-chat.md` Task 5, operator item 327) ───────────────────────────
// A reply is the text of one main-thread turn of the designated session, recorded in the private store when the turn ends (slug
// `a-reply-is-a-turns-text`). It lives in its own table, `overlord_replies`, never among the operator's messages, so no reader of
// the operator's words reads a reply as theirs (slug `replies-are-their-own-table`). A reply is the Overlord's words about the
// operator's affairs: no log line, error detail, refusal answer or ledger line names its text.

/** The hook's transcript tail read for one turn's reply, in bytes (the session hook carries a copy, held equal by its test). */
export const REPLY_READ_MAX_BYTES = 4 * 1024 * 1024;
/** A reply report's text bound, in UTF-8 bytes: the hook cuts at a code point and says `truncated`; the door refuses past it. The
 *  store then keeps at most `MESSAGE_TEXT_MAX_BYTES`, cut with the one mark (`capMessageText`). */
export const REPLY_REPORT_MAX_BYTES = 65_536;
/** How many unsent reply reports the hook's spool keeps; past it the oldest is dropped and counted (`droppedBefore`). */
export const REPLY_SPOOL_MAX = 8;
/** How many message ids a reply report names (`answers`, the ids the turn's own prompt rows name): past it the hook sends the newest
 *  this many with `answersCut`, and that reply is off the record (call 1953). ccd/lib/transcript.jq's `reply_answers_max` is a copy,
 *  held equal by ccd-transcript-turn-reply.test.ts. */
export const REPLY_ANSWERS_MAX = 64;
/** THE STORE'S CAP IS BELOW THE REPORT'S BOUND, and must stay so (review 4173's cut-before-the-mask point, call 1952): the hook cuts a
 *  reply at REPLY_REPORT_MAX_BYTES BEFORE the server masks it, so a secret straddling that cut could leave a fragment the shape masks
 *  miss; the store keeps only the first MESSAGE_TEXT_MAX_BYTES of the masked text, so that end never reaches the record.
 *  operator-model-replies.test.ts asserts it true and continuity-report-route.test.ts routes a straddling secret through the door. */
export const REPLY_STORE_CAP_BELOW_REPORT_BOUND: boolean = MESSAGE_TEXT_MAX_BYTES < REPLY_REPORT_MAX_BYTES;

/** One recorded reply as the chat reads it. `entryUuid` is the turn's last assistant entry, the key the live transcript merges on. */
export interface OverlordReplyRow {
  readonly id: number;
  /** The server's clock at the record. */
  readonly at: number;
  /** The hook's clock at the turn's end. */
  readonly turnAt: number;
  readonly term: number;
  readonly entryUuid: string;
  /** Masked on the way in, then cut with the mark. */
  readonly text: string;
  readonly cut: boolean;
  readonly sha256: string;
  /** The newest verified message id the turn's own prompts named, else the newest this session picked up since its previous reply,
   *  or null (`replyLinks`). */
  readonly inReplyTo: number | null;
  /** True when any message the turn may answer was sent off the record (§9.4 rule 9), or what it answers could not be decided
   *  exactly: the reply is off the record too (`replyLinks`). */
  readonly offRecord: boolean;
  /** The `entryUuid` of this session's previous recorded reply: the key row its turn begins after (`replyTurnStart`'s `bound`,
   *  review 4237 F3). Absent when there is none, or from a server below fix round 2: the console then bounds the turn by its newest
   *  opening row, as the hook does with no key. */
  readonly previousEntryUuid?: string;
}

// ── THE TURN A REPLY SPANS (review 4237 F3): one definition, the hook's and the console's ──────────────────────────────────
// The hook's reader (ccd/lib/transcript.jq, `tr_turn`) and the console's walks (pwa/src/overlord/chatWords.ts, `liveTurnText` over the
// live list and `historyItemsToChat` over an earlier generation's page) bound a reply's turn by the same rules, so a reply is drawn once
// and no live text is dropped that no recorded reply holds:
//   1. THE KEY ROW BOUND: when the previous reply's key row stands before this reply's key row, the turn begins right after it.
//   2. Failing that, the turn begins right after the newest row before the key that OPENS a turn: a user prompt, `replyTurnOpens`.
//   3. Failing that, the turn began before the rows held (the list began inside it): it begins at their start. THE LIBRARY HAS NO
//      RULE 3 (review 4268): a window holding neither the key row nor a prompt answers nothing there, because its rows may be the tail
//      of a turn whose start the cut ate, so no reply is reported for it; only the console, drawing rows it already holds, takes the
//      list's start.
// What does NOT end a turn, nor open one: a background-task notice, a typed command's echo, an interruption notice, a message
// absorbed mid-turn, a tool call or its result, a divider. Under rule 1 a prompt between the bound and the key does not either.
// The turn's text is its assistant text rows after the start, up to and including the key row. ccd-transcript-turn-reply.test.ts holds
// the library and the console to this over one table of transcript rows.
// WHY THE PROMPT RULE IS SPELLED HERE TOO (review 4268): the console bundles `shared/*.ts` and can import neither the transcript library
// (jq) nor the server's parser, so `replyTurnOpens` is a third spelling of one rule, held to the others by a chain of two parity suites:
// ccd-transcript-turn-reply.test.ts runs REPLY_TURN_OPENS_TABLE through the library's `prompttext` on every jq it finds and through
// `replyTurnOpens`, and continued-in-parity.test.ts runs its table through the library and the server's parser
// (`server/src/transcript/parse.ts#promptText`). The server's parser does not call `replyTurnOpens` instead: its three patterns are the
// continuation reader's verbatim copy of Claude Code's own (D-4940), the reference the other two are held to, and resting that reader
// on this code-point transcription would change a reader the reply does not own.

/** Whether a user row's text OPENS a turn: the transcript library's `prompttext`, rule for rule, held equal to it by
 *  ccd-transcript-turn-reply.test.ts. A pasted block opens one; empty text, a slash command's echo (`<command-name>…</command-name>` on
 *  one line, where a line ends at a carriage return or at either Unicode separator, written as escapes), an interruption notice and a
 *  leading tag (`<task-notification>`, `<local-command-stdout>`, …) do not; a bash-input block does; any other text does. Whitespace is
 *  the library's own set (`jsws`). Every character a rule tests is in the Basic Multilingual Plane, so reading UTF-16 code units answers
 *  as the library's code points do (a surrogate is never whitespace, a name character, `<` or `>`). */
export function replyTurnOpens(text: string): boolean {
  if (text.includes('<pasted_content id="')) return true;
  const ws = (c: number): boolean => c === 9 || c === 10 || c === 11 || c === 12 || c === 13 || c === 32 || c === 160 || c === 5760
    || (c >= 8192 && c <= 8202) || c === 8232 || c === 8233 || c === 8239 || c === 8287 || c === 12288 || c === 65279;
  let a = 0;
  let b = text.length - 1;
  while (a <= b && ws(text.charCodeAt(a))) a += 1;
  while (b >= a && ws(text.charCodeAt(b))) b -= 1;
  if (a > b) return false;
  const n = text.slice(a, b + 1);
  const cmd = n.split('<command-name>');
  for (let i = 1; i < cmd.length; i += 1) {
    const rest = cmd.slice(i).join('<command-name>').split('\r')[0]!.split('\u2028')[0]!.split('\u2029')[0]!;
    if (rest.includes('</command-name>')) return false;
  }
  const bash = n.split('<bash-input>');
  if (bash.length > 1 && bash.slice(1).join('<bash-input>').includes('</bash-input>')) return true;
  const interrupted = '[Request interrupted by user';
  if (n.startsWith(interrupted) && n.slice(interrupted.length).includes(']')) return false;
  if (n.length > 2 && n.charCodeAt(0) === 60 && n.charCodeAt(1) >= 97 && n.charCodeAt(1) <= 122) {
    const name = (x: number): boolean => (x >= 48 && x <= 57) || (x >= 65 && x <= 90) || (x >= 97 && x <= 122) || x === 95 || x === 45;
    let k = 2;
    while (k < n.length && name(n.charCodeAt(k))) k += 1;
    if (k < n.length && (n.charCodeAt(k) === 62 || ws(n.charCodeAt(k)))) return false;
  }
  return true;
}

/** One row of a turn, as `replyTurnStart` reads it: the uuid a reply's key may name (an assistant row's, or a tool call's), or null;
 *  and whether it opens a turn. */
export interface ReplyTurnRow { readonly uuid: string | null; readonly opens: boolean }

/** The index of the row the turn of the reply keyed at `key` begins AFTER, or -1 when it begins at the rows' start (total, pure; the
 *  three rules above). `bound` is the previous reply's key (`previousEntryUuid`), or null when there is none. */
export function replyTurnStart(rows: readonly ReplyTurnRow[], key: number, bound: string | null): number {
  if (bound !== null) for (let i = key - 1; i >= 0; i -= 1) if (rows[i]!.uuid === bound) return i;
  for (let i = key - 1; i >= 0; i -= 1) if (rows[i]!.opens) return i;
  return -1;
}

/** A message id the turn's own prompt rows name, as the store verified it (call 1953 condition 1): `on` or `off` for a message that
 *  exists, is this session's and can be read, by its off-the-record fact; `unverified` for any id that fails one of the three. */
export interface ReplyNamedMessage { readonly id: number; readonly verdict: 'on' | 'off' | 'unverified' }

/** The previous reply, as the store measured it from its own rows (review 4237 F1): the store's newest by id, whatever its session
 *  (chat B carries, the coordinator's ruling). Its off-the-record fact, none (no earlier reply in the store), or unread (the row could
 *  not be read, or its fact reads neither 0 nor 1). */
export type ReplyPreviousRecord =
  | { readonly kind: 'measured'; readonly offRecord: boolean }
  | { readonly kind: 'none' }
  | { readonly kind: 'unread' };

/** How many launching-turn keys a reply report carries (`carries`, shape B): past it the hook sends the doubt instead
 *  (`answersCut`). ccd/lib/transcript.jq's `reply_carries_max` is a copy, held equal by ccd-transcript-turn-reply.test.ts. */
export const REPLY_CARRIES_MAX = 64;

/** The reply of a turn that LAUNCHED a background task whose notice this reply's turn holds (shape B, the coordinator's ruling): found
 *  among the store's replies, whatever their session (ruling 2161, point 10), by the key the hook reported, with its off-the-record fact
 *  (the most private where one key stands under two session ids); absent (no reply bears that key: never recorded, or dropped); or
 *  unread (a row could not be read, or its fact reads neither 0 nor 1). */
export type ReplyCarriedRecord =
  | { readonly kind: 'measured'; readonly offRecord: boolean }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unread' };

/** What a reply links to (total, pure; review 4173 F2, call 1953). A MISTAKE FALLS TOWARD OFF THE RECORD: where what a reply answers
 *  cannot be decided exactly, it is never made more public than the most private message it may answer.
 *  - `named`: the ids the turn's own prompt rows name, verified. They say what was answered.
 *  - `window`: this session's messages picked up (the server's clock) after its previous recorded reply and at or before this record.
 *    It only WIDENS off the record, and links only when no named id is verified.
 *  - `cut`: the hook named more than REPLY_ANSWERS_MAX ids and sent the newest, or could not read a row that may name one.
 *  - `previous`: the previous reply, the store's newest whatever its session (every row is the designated session's of its time, so
 *    a session bound under a new id still reads the Overlord's reply before it; the coordinator's ruling on chat B carries). A turn
 *    may carry the previous turn's work without naming it (review 4237 F1, call 2071; widened by chat B carries' rules 3 and 4).
 *  - `opener`: what opened the turn (`ReplyOpener`).
 *  - `carried`: the replies of the turns that launched the background tasks whose notices the turn holds (shape B).
 *  THE RULES (chat B carries, the coordinator's ruling): the previous reply is asked when the turn names nothing, whatever opened it
 *  (rule 4), and whenever no prompt opened it (rule 3); a prompt turn that names a message decides by what it names and its window
 *  alone (rule 2). Asked, off the record before is off now and an unread one falls off; on before, or no earlier reply, leaves the
 *  reply's own state. Every carried reply is asked, whatever opened the turn: off, absent or unread makes the reply off the record.
 *  `offRecord` is true when the cut stands, or any named id is off the record or unverified, or any window message is off the record,
 *  or any carried reply is not measured on the record, or (rule 3 or 4) the previous reply is off the record or unread. `inReplyTo`
 *  is the newest VERIFIED named id, else the window's newest, else null: an unverified id is never written as what the reply answers,
 *  and neither the previous reply's state nor a carried one ever links. */
export function replyLinks(named: readonly ReplyNamedMessage[], window: readonly { readonly id: number; readonly offRecord: boolean }[],
  cut: boolean, previous: ReplyPreviousRecord, opener: ReplyOpener, carried: readonly ReplyCarriedRecord[]):
  { readonly inReplyTo: number | null; readonly offRecord: boolean } {
  let verified: number | null = null;
  let windowNewest: number | null = null;
  let offRecord = cut;
  for (const m of named) {
    if (m.verdict !== 'on') offRecord = true;
    if (m.verdict !== 'unverified' && (verified === null || m.id > verified)) verified = m.id;
  }
  for (const m of window) {
    if (m.offRecord) offRecord = true;
    if (windowNewest === null || m.id > windowNewest) windowNewest = m.id;
  }
  for (const c of carried) if (c.kind !== 'measured' || c.offRecord) offRecord = true;
  const asksPrevious = opener !== 'prompt' || named.length === 0;
  if (asksPrevious && previous.kind !== 'none' && (previous.kind === 'unread' || previous.offRecord)) offRecord = true;
  return { inReplyTo: verified ?? windowNewest, offRecord };
}
