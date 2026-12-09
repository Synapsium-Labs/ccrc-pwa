// The Overlord chat's decisions and words in the console (Overlord W1, the chat, Task 1; plan
// `docs/superpowers/plans/2026-11-14-overlord-w1/w1-chat.md`, questions 5, 6 and 13; spec §3.8 H7, §4).
//
// L1: pure, no I/O, no React; it loads no `.tsx` file, no store and not `lib/api.ts` at runtime (its type imports are erased).
//
// THE RECORD IS THE ONLY SOURCE OF THE OPERATOR'S WORDS (H7, ruled F9). Any process of the fleet user, the terminal and Remote
// Control can type into the Overlord's pane, so a transcript user turn, live or from an earlier page, is never drawn as the
// operator's words. `turnOrigin` sorts each one: the mail lane's nudge line for a recorded message is replaced by that record;
// a prompt ccrc typed is a quiet system line naming it; anything else is "Typed in the Overlord's pane, not from the console",
// with the text as data. `mergeLive` places the record's messages in the live transcript; `historyItemsToChat` draws an earlier
// page; `draftAfterSend` keeps the composer's text on every answer but a recorded one. The refresh's three deciders
// (`chatReadTrigger`, `nextReadAt`, `pickUpReadEvery`), what an earlier page answer becomes (`earlierPageOf`) and every sentence
// the part says are here too. The hook decides two things of its own, named in its header (review 4120 F3): the send key's
// lifetime and the read after a send. Beyond those, the hook and the part keep only the timer's bookkeeping, the view's own state
// and a few guards.
//
// THE OVERLORD'S REPLIES (PR B) are the record's too: a recorded reply is drawn once, and where its transcript entry is live it
// TAKES THAT ROW'S PLACE (`mergeLive`, `historyItemsToChat`). The thread is read in pages (`foldNewestPage`, `foldOlderPage`,
// `visibleEntries`): an older page lands before what is drawn, the refresh of the newest page never drops it, and a divider is
// drawn once and never over nothing. The reply's receipt (seen for a second, at most one request a second) and its handled
// offer are decided here too; the part and its row only wire them.
//
// The one harness surface this leans on is Claude Code's transcript (the live generation's stream, and what a pane turn is).
// It is read only through the readers that already exist (`buildChatItems`, the history door's items), so another harness
// changes those readers, not this file.
import type { SessionStatus, SessionStreamMsg } from '../../../shared/api';
import type {
  ChatEarlierAnswer, ChatEntry, ChatOlder, ChatSendAnswer, ChatThread, ChatTicks, ReplyResponse, TickStage,
} from '../../../shared/overlordChat';
import { CHAT_PAGE_ROWS, TICK_STAGES, tickStageWords } from '../../../shared/overlordChat';
import { READ_CEILING_WINDOW_MS } from '../../../shared/overlordInbox';
import { RECEIPTS_MAX_PER_BODY, type ReceiptIn } from '../../../shared/responses';
import {
  carriesOperatorMessageMarker, operatorMessageNudgeIdOf, replyTurnOpens, replyTurnStart, type ReplyTurnRow,
} from '../../../shared/operatorMessages';
import { injectedPromptOf } from '../../../shared/injected-prompts.mjs';
import type { ChatItem } from '../session/chatItems';

// ── the kept draft (question 5) ───────────────────────────────────────────────────────────────────────────────────────

/** Whether the composer clears its text after a send: only a recorded answer (a replay of the same key included) clears it.
 *  Every refusal word (`renewing` included), an answer in no shape the chat knows, and no answer at all keep it. */
export function draftAfterSend(a: ChatSendAnswer): 'clear' | 'keep' {
  return a.kind === 'recorded' ? 'clear' : 'keep';
}

// ── when the thread is read again (question 10) ───────────────────────────────────────────────────────────────────────

/** The coalescer's spacing: at most one thread read every 10 seconds, whatever asks for it (360 an hour, half the ceiling). */
export const CHAT_READ_EVERY_MS = 10_000;

/** Whether a frame of the Overlord's session stream asks for the thread again, by an allow-list: a transcript `events` frame
 *  holding a user turn (the nudge's typing is the delivery), or a turn's end (`idle` after `busy`, when a pick-up or a
 *  settlement may have landed). Never a `beat`, never an assistant's text, never any other frame. `was` is the status the
 *  stream last said, or null before it said one. */
export function chatReadTrigger(msg: SessionStreamMsg, was: SessionStatus | null): boolean {
  if (msg.type === 'events') return msg.events.some((e) => e.kind === 'user');
  if (msg.type === 'status') return msg.status === 'idle' && was === 'busy';
  return false;
}

/** When the next thread read may run: not before the spacing (`every`, the coalescer's by default; the pick-up timer's when it
 *  asks) after the last read, and not before a ceiling's `retryAfterS` has passed (`notBefore`). Null `lastReadAt`: no read yet. */
export function nextReadAt(lastReadAt: number | null, now: number, notBefore: number, every: number = CHAT_READ_EVERY_MS): number {
  return Math.max(now, lastReadAt === null ? now : lastReadAt + every, notBefore);
}

/** How long a message is awaited for its pick-up, from its record: ten minutes (review F1). The mail lane types the nudge when
 *  the Overlord's turn ends, and a long turn runs some minutes, so the timer covers that quiet gap; past it, a message that never
 *  reaches its pick-up (a retire, a rebind, a nudge that never landed) stops costing reads. The stream's triggers still read: a
 *  pick-up typed later shows at that turn's end, since its typing and the turn's end each ask. */
export const PICK_UP_WAIT_MS = 10 * 60_000;
/** The timer's spacing once a message is a minute old: a pick-up within the first minute is the common case, so the timer reads
 *  at the coalescer's spacing then, and three times slower after: about 24 timer reads for a message that is never picked up. */
export const PICK_UP_READ_LATER_MS = 30_000;

/** The pick-up timer's spacing, or null when the timer reads nothing: only a message still waiting for its pick-up (not picked up,
 *  not settled, in a state this console can read) and younger than `PICK_UP_WAIT_MS` is awaited, and the youngest decides:
 *  every 10 s in its first minute, then every 30 s. Total over `now`: a message stamped later than `now` (clocks apart) is young. */
export function pickUpReadEvery(thread: ChatThread, now: number): number | null {
  let youngest: number | null = null;
  for (const e of thread.entries) {
    if (e.kind !== 'message' || e.ticks.unknown || e.ticks.lit['picked-up'] || e.ticks.lit.settled) continue;
    const age = now - e.row.at;
    if (age >= PICK_UP_WAIT_MS) continue;
    if (youngest === null || age < youngest) youngest = age;
  }
  if (youngest === null) return null;
  return youngest < 60_000 ? CHAT_READ_EVERY_MS : PICK_UP_READ_LATER_MS;
}

// ── what a transcript user turn is (question 6) ───────────────────────────────────────────────────────────────────────

export type TurnOrigin =
  | { readonly kind: 'nudge'; readonly id: number }
  | { readonly kind: 'ccrc'; readonly name: string }
  | { readonly kind: 'pane' };

/** What a user turn's text is: the nudge line of a recorded message (its id), a prompt ccrc typed (its row's name), or text
 *  typed in the pane. Total: a near miss of a nudge line is never a nudge, and never ccrc's either: a text that carries an
 *  operator message's marker but is not exactly its line is no line ccrc types, though it opens with the mail nudge's head. */
export function turnOrigin(text: string): TurnOrigin {
  const id = operatorMessageNudgeIdOf(text);
  if (id !== null) return { kind: 'nudge', id };
  if (carriesOperatorMessageMarker(text)) return { kind: 'pane' };
  const name = injectedPromptOf(text);
  return name === null ? { kind: 'pane' } : { kind: 'ccrc', name };
}

// ── the rows the chat draws ───────────────────────────────────────────────────────────────────────────────────────────

/** One row of the chat part. `entry` is the record's (a message, its server line, a divider); `live` is a transcript row that is
 *  not a user turn; the next three are what a user turn becomes; the last two are an earlier page's. No row but `entry` holding a
 *  `message` is ever drawn as the operator's words. */
export type ChatRow =
  | { readonly kind: 'entry'; readonly key: string; readonly entry: ChatEntry }
  | { readonly kind: 'live'; readonly key: string; readonly item: ChatItem }
  | { readonly kind: 'pane-turn'; readonly key: string; readonly text: string }
  | { readonly kind: 'ccrc-line'; readonly key: string; readonly name: string }
  | { readonly kind: 'message-link'; readonly key: string; readonly id: number }
  | { readonly kind: 'history-text'; readonly key: string; readonly text: string }
  | { readonly kind: 'untrusted-block'; readonly key: string; readonly text: string };

const entryKey = (e: ChatEntry): string =>
  e.kind === 'message' ? `msg-${e.row.id}` : e.kind === 'server-line' ? `line-${e.messageId}` : e.kind === 'reply' ? `reply-${e.row.id}`
    : `gen-${e.gen.term}-${e.gen.n}`;

export type ReplyEntry = Extract<ChatEntry, { kind: 'reply' }>;
const NO_IDS: ReadonlySet<number> = new Set();

/** A record unit: a message with its server line, a reply, or a divider, with the time it sits at. */
interface Unit { readonly at: number; readonly id: number | null; readonly rows: ChatRow[]; readonly reply?: ReplyEntry }

/** The thread's units in its order. A reply id already drawn (by an earlier unit, or in `skip`) is not drawn again. */
function unitsOf(thread: readonly ChatEntry[], skip: ReadonlySet<number>): Unit[] {
  const units: Unit[] = [];
  const replies = new Set<number>();
  for (const e of thread) {
    const row: ChatRow = { kind: 'entry', key: entryKey(e), entry: e };
    if (e.kind === 'reply') {
      if (skip.has(e.row.id) || replies.has(e.row.id)) continue;
      replies.add(e.row.id);
      units.push({ at: e.row.at, id: null, rows: [row], reply: e });
      continue;
    }
    if (e.kind === 'server-line') {
      const owner = units.at(-1);
      if (owner !== undefined && owner.id === e.messageId) { owner.rows.push(row); continue; }
      units.push({ at: Number.NaN, id: null, rows: [row] });
      continue;
    }
    units.push({ at: e.kind === 'message' ? e.row.at : e.at, id: e.kind === 'message' ? e.row.id : null, rows: [row] });
  }
  return units;
}

/** A live item's time, or null for one that has none (a pending send, the working row). */
function liveAt(item: ChatItem): number | null {
  const ev: unknown = 'event' in item ? item.event : 'use' in item ? item.use : null;
  const ts = typeof ev === 'object' && ev !== null ? (ev as { readonly ts?: unknown }).ts : undefined;
  if (typeof ts !== 'string') return null;
  const t = Date.parse(ts);
  return Number.isFinite(t) ? t : null;
}

/** The user turns of a live item (a folded run of mail prompts holds several), or null when it is not one. */
function userTurnsOf(item: ChatItem): { readonly key: string; readonly text: string }[] | null {
  if (item.kind === 'mail-prompt') return [{ key: item.key, text: item.event.text }];
  if (item.kind === 'message' && item.event.kind === 'user') return [{ key: item.key, text: item.event.text }];
  if (item.kind === 'mail-prompts') {
    return item.members.flatMap((m) => (m.kind === 'mail-prompt' ? [{ key: m.key, text: m.event.text }] : []));
  }
  return null;
}

/** The event uuid of a live assistant text row, or null for any other row. */
const assistantUuidOf = (item: ChatItem): string | null => (item.kind === 'message' && item.event.kind === 'assistant' ? item.event.uuid : null);
/** The row uuid a recorded reply's `entryUuid` may name: an assistant text row's, or a tool call's (review 4173 F10: the key is the
 *  turn's last assistant row whether or not it has text, so a turn that ends on a tool call keys its reply on that row). */
const keyUuidOf = (item: ChatItem): string | null => assistantUuidOf(item) ?? (item.kind === 'tool' ? item.use.uuid : null);

/** Whether a live item opens a turn (review 4237 F3): a user turn whose text is a prompt by the one rule the hook's reader uses
 *  (`replyTurnOpens`), and not the compaction recap. A notice, a tool call, a divider or a typed command's echo opens none.
 *  THE FALLBACK'S LIMIT (review 4268): this reads a live item's TEXT by the prompt rule alone, so four row shapes open a turn here
 *  where the hook's reader opens none: a message Claude Code absorbed mid-turn (the live event carries no mark of it), the server's
 *  idle-compaction nudge, a user row that holds a tool result beside its text, and a legacy typed mail envelope. It matters only when
 *  the reply names no previous key the list holds (a session's first reply, or a key before the list's start); every later reply
 *  carries the key, which bounds the turn instead. It decides what is drawn, never a record state. */
function opensTurn(item: ChatItem): boolean {
  if (item.kind === 'mail-prompt') return replyTurnOpens(item.event.text);
  if (item.kind === 'mail-prompts') return item.members.some((m) => m.kind === 'mail-prompt' && replyTurnOpens(m.event.text));
  return item.kind === 'message' && item.event.kind === 'user' && item.event.compaction !== true && replyTurnOpens(item.event.text);
}
/** A live item as the turn's one definition reads it (shared/operatorMessages.ts#replyTurnStart). */
const turnRowOf = (item: ChatItem): ReplyTurnRow => ({ uuid: keyUuidOf(item), opens: opensTurn(item) });

/** The live indexes a recorded reply's text stands for, besides its own row: a reply is the text of every block of its turn joined,
 *  so each live assistant text row after the turn's start and before the entry is dropped. The start is the hook's own
 *  (`replyTurnStart`, review 4237 F3): right after the previous reply's key row when the list holds it, else right after the newest
 *  row that opens a turn, else the start of the list. A notice, a typed command or a message taken in mid-turn ends no turn. Tool
 *  rows, dividers and the user turns themselves stay. `bounds`: each recorded reply's `entryUuid`, with its previous reply's key
 *  (null when the row names none). A turn with no recorded reply (one still streaming) is not in the set. */
function liveTurnText(live: readonly ChatItem[], bounds: ReadonlyMap<string, string | null>): ReadonlySet<number> {
  const dropped = new Set<number>();
  const done = new Set<string>();
  const rows = live.map(turnRowOf);
  live.forEach((item, at) => {
    const uuid = keyUuidOf(item);
    if (uuid === null || !bounds.has(uuid) || done.has(uuid)) return;
    done.add(uuid);
    const start = replyTurnStart(rows, at, bounds.get(uuid) ?? null);
    for (let i = start + 1; i < at; i += 1) if (assistantUuidOf(live[i]!) !== null) dropped.add(i);
  });
  return dropped;
}

/** The record's thread placed in the live transcript (question 13), total:
 *  - a message whose nudge line is a live user turn is drawn at that turn's place, once;
 *  - every other record unit (a message not yet typed, a divider) sits after the newest live row whose time is at or before its
 *    own, or before every live row when none is, in the thread's order;
 *  - a message id is drawn once, whatever both sources say; a nudge naming an id the page does not hold is a link row;
 *  - a recorded reply whose `entryUuid` is a live assistant row TAKES THAT ROW'S PLACE: one row, the recorded reply, and the other
 *    live rows of the same record (two text blocks share a uuid) are not drawn; nor is any live assistant text row of the same
 *    turn (`liveTurnText`: the reply is the turn's whole text, so those words would show twice); a reply with no live row sits by time, as a
 *    message does; a reply id is drawn once, and not at all when `drawnReplies` (an earlier page's) already holds it;
 *  - every other user turn is a ccrc line or a pane turn, never the operator's words. */
export function mergeLive(thread: readonly ChatEntry[], live: readonly ChatItem[], drawnReplies: ReadonlySet<number> = NO_IDS): readonly ChatRow[] {
  const units = unitsOf(thread, drawnReplies);
  const byId = new Map<number, Unit>();
  const byEntry = new Map<string, Unit>();
  for (const u of units) {
    if (u.id !== null) byId.set(u.id, u);
    if (u.reply !== undefined && !byEntry.has(u.reply.row.entryUuid)) byEntry.set(u.reply.row.entryUuid, u);
  }
  const placed = new Set<Unit>();
  const seen = new Set<number>();
  const out: { at: number | null; rows: ChatRow[] }[] = [];
  const turnText = liveTurnText(live, new Map([...byEntry].map(([key, u]): [string, string | null] => [key, u.reply?.row.previousEntryUuid ?? null])));
  for (const [at, item] of live.entries()) {
    if (turnText.has(at)) continue;
    const turns = userTurnsOf(item);
    if (turns === null) {
      const uuid = keyUuidOf(item);
      const recorded = uuid === null ? undefined : byEntry.get(uuid);
      if (recorded !== undefined) {
        // A tool row the reply is keyed on stays drawn after it: the call is no part of the reply's text (F10).
        const tool: ChatRow[] = item.kind === 'tool' ? [{ kind: 'live', key: item.key, item }] : [];
        if (!placed.has(recorded)) { placed.add(recorded); out.push({ at: liveAt(item), rows: [...recorded.rows, ...tool] }); }
        else if (tool.length > 0) out.push({ at: liveAt(item), rows: tool });
        continue;
      }
      out.push({ at: liveAt(item), rows: [{ kind: 'live', key: item.key, item }] });
      continue;
    }
    const rows: ChatRow[] = [];
    for (const t of turns) {
      const o = turnOrigin(t.text);
      if (o.kind === 'ccrc') { rows.push({ kind: 'ccrc-line', key: `ccrc-${t.key}`, name: o.name }); continue; }
      if (o.kind === 'pane') { rows.push({ kind: 'pane-turn', key: `pane-${t.key}`, text: t.text }); continue; }
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      const unit = byId.get(o.id);
      if (unit === undefined) { rows.push({ kind: 'message-link', key: `link-${o.id}`, id: o.id }); continue; }
      placed.add(unit);
      rows.push(...unit.rows);
    }
    out.push({ at: liveAt(item), rows });
  }
  // Each unplaced unit, in the thread's order, after the newest live row at or before its time (before every live row when none).
  const before: ChatRow[] = [];
  const after = new Map<number, ChatRow[]>();
  for (const u of units) {
    if (placed.has(u) || (u.id !== null && seen.has(u.id))) continue;
    let slot = -1;
    out.forEach((o, i) => { if (o.at !== null && !Number.isNaN(u.at) && o.at <= u.at) slot = i; });
    if (slot === -1 && Number.isNaN(u.at)) slot = out.length - 1;
    if (slot === -1) before.push(...u.rows);
    else after.set(slot, [...(after.get(slot) ?? []), ...u.rows]);
  }
  return [...before, ...out.flatMap((o, i) => [...o.rows, ...(after.get(i) ?? [])])];
}

/** The earlier door's answer, or why there is none. */
export type ChatEarlierRead = ChatEarlierAnswer | 'off-shape' | 'no-answer';

/** What an earlier page answer becomes: its items, with what "Show earlier" asks for next (the first item's uuid, when the page
 *  holds fewer than its total and that item names one; else none), or why the page cannot be shown (the answer's cause, detail or
 *  word; the outcome of a page that is not rows). */
export function earlierPageOf(r: ChatEarlierRead):
  | { readonly kind: 'rows'; readonly items: readonly Readonly<Record<string, unknown>>[]; readonly next: string | null }
  | { readonly kind: 'unreachable'; readonly cause: string } {
  if (r === 'off-shape' || r === 'no-answer') return { kind: 'unreachable', cause: r };
  if (!r.ok) return { kind: 'unreachable', cause: r.cause ?? r.detail ?? r.error };
  if (r.page.outcome !== 'rows') return { kind: 'unreachable', cause: r.page.outcome };
  const items = r.page.items as readonly Readonly<Record<string, unknown>>[];
  const first = items[0]?.['uuid'];
  return { kind: 'rows', items, next: r.page.shown < r.page.total && typeof first === 'string' ? first : null };
}

/** An earlier page's items (the history door's `rows`, each untrusted) as chat rows. Each item is read by the fields Task 3's
 *  measurement pinned: `role` and `text` (and `uuid` for its key). An assistant item is its text; a user item goes through
 *  `turnOrigin` like a live one (a nudge becomes a link to its message); an item with no readable role or text is one untrusted
 *  block, never dropped and never the operator's words. */
export function historyItemsToChat(items: readonly Readonly<Record<string, unknown>>[], replies: readonly ReplyEntry[] = []): readonly ChatRow[] {
  const byEntry = new Map<string, ReplyEntry>();
  for (const r of replies) if (!byEntry.has(r.row.entryUuid)) byEntry.set(r.row.entryUuid, r);
  const drawn = new Set<number>();
  // The reply is the turn's whole text: the assistant text items of its turn before its entry are not drawn. The turn is bounded
  // by the one definition (`replyTurnStart`, review 4237 F3), as the live list's is: the previous reply's key, else the newest item
  // that opens a turn.
  const turnText = new Set<number>();
  const found = new Set<string>();
  const rows = items.map((it): ReplyTurnRow => ({
    uuid: typeof it['uuid'] === 'string' ? it['uuid'] : null,
    opens: it['role'] === 'user' && typeof it['text'] === 'string' && replyTurnOpens(it['text']),
  }));
  items.forEach((it, at) => {
    const uuid = it['uuid'];
    if (typeof uuid !== 'string' || !byEntry.has(uuid) || found.has(uuid) || it['role'] !== 'assistant') return;
    found.add(uuid);
    for (let i = replyTurnStart(rows, at, byEntry.get(uuid)!.row.previousEntryUuid ?? null) + 1; i < at; i += 1) {
      if (items[i]!['role'] === 'assistant' && typeof items[i]!['text'] === 'string') turnText.add(i);
    }
  });
  return items.flatMap((it, i): ChatRow[] => {
    if (turnText.has(i)) return [];
    const key = `h-${typeof it['uuid'] === 'string' ? it['uuid'] : i}`;
    const text = it['text'];
    const role = it['role'];
    if (typeof text === 'string' && role === 'assistant') {
      const recorded = typeof it['uuid'] === 'string' ? byEntry.get(it['uuid']) : undefined;
      if (recorded === undefined) return [{ kind: 'history-text', key, text }];
      if (drawn.has(recorded.row.id)) return [];
      drawn.add(recorded.row.id);
      return [{ kind: 'entry', key: entryKey(recorded), entry: recorded }];
    }
    if (typeof text === 'string' && role === 'user') {
      const o = turnOrigin(text);
      if (o.kind === 'nudge') return [{ kind: 'message-link', key, id: o.id }];
      if (o.kind === 'ccrc') return [{ kind: 'ccrc-line', key, name: o.name }];
      return [{ kind: 'pane-turn', key, text }];
    }
    let block: string;
    try { block = typeof text === 'string' ? text : JSON.stringify(it); } catch { block = ''; }
    return [{ kind: 'untrusted-block', key, text: block }];
  });
}

/** The reply ids a set of rows draws (an earlier page's), so the thread does not draw them again. */
export function replyIdsOf(rows: readonly ChatRow[]): ReadonlySet<number> {
  const ids = new Set<number>();
  for (const r of rows) if (r.kind === 'entry' && r.entry.kind === 'reply') ids.add(r.entry.row.id);
  return ids;
}

/** The reply entries among `entries`, for an earlier page to take its rows' places. */
export const replyEntriesOf = (entries: readonly ChatEntry[]): readonly ReplyEntry[] =>
  entries.filter((e): e is ReplyEntry => e.kind === 'reply');

// ── the thread in pages (the coordinator's ruling 4) ───────────────────────────────────────────────────────────────────

/** What the chat has read of the thread: every entry drawn, oldest first; `older`, where the next older page starts (null when
 *  nothing older is on record); `paged`, whether an older page has been read (until then the entries are the newest page's own). */
export interface ChatPaged {
  readonly entries: readonly ChatEntry[];
  readonly older: ChatOlder | null;
  readonly paged: boolean;
}

/** `ordered`'s entries, each once at its first place, with the content of `fresh`'s copy when there is one (a row read again, its
 *  ticks moved). The identity is the row's own: a message by id, its server line by that id, a reply by id, a divider by `(term, n)`. */
function placedOnce(ordered: readonly ChatEntry[], fresh: readonly ChatEntry[]): ChatEntry[] {
  const latest = new Map(fresh.map((e) => [entryKey(e), e] as const));
  const seen = new Set<string>();
  const out: ChatEntry[] = [];
  for (const e of ordered) {
    const k = entryKey(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(latest.get(k) ?? e);
  }
  return out;
}

/** The newest page, read (again), folded into what is drawn. Before any older page the entries are the page's own and the cursor
 *  follows it. After one, every row drawn stays (a row the page pushed off stays between the pages: no gap), a row read again takes
 *  the fresh content, and the cursor stays at the oldest page read. No Overlord resets everything to the page. */
export function foldNewestPage(drawn: ChatPaged | null, page: ChatThread): ChatPaged {
  if (drawn === null || !drawn.paged || page.designation === 'none') return { entries: page.entries, older: page.older, paged: false };
  return { entries: placedOnce([...drawn.entries, ...page.entries], page.entries), older: drawn.older, paged: true };
}

/** An older page, folded before what is drawn, or null when the page cannot be drawn (messages or replies could not be read: an
 *  older page of an unreadable part is no page, never an empty one; or no Overlord). A server below PR B holds no reply part. */
export function foldOlderPage(drawn: ChatPaged, page: ChatThread): ChatPaged | null {
  if (page.designation === 'none' || page.messages.kind !== 'read' || page.replies?.kind === 'unmeasured') return null;
  return { entries: placedOnce([...page.entries, ...drawn.entries], page.entries), older: page.older, paged: true };
}

/** The entries to draw. While an older page exists a divider older than the oldest message or reply drawn is not drawn (it would
 *  sit over nothing; the older page brings it), and a divider is drawn once by `(term, n)`. */
export function visibleEntries(drawn: ChatPaged | null): readonly ChatEntry[] {
  if (drawn === null) return [];
  if (drawn.older === null) return drawn.entries;
  let oldest = Number.POSITIVE_INFINITY;
  for (const e of drawn.entries) if (e.kind === 'message' || e.kind === 'reply') oldest = Math.min(oldest, e.row.at);
  return drawn.entries.filter((e) => e.kind !== 'divider' || e.at >= oldest);
}

/** The longest the chat waits after a read-ceiling refusal: the ceiling's own window (one hour; `READ_CEILING_WINDOW_MS`), so the
 *  wait is under a browser timer's limit (2^31 - 1 ms) however large the server's `retryAfterS` is. */
export const CEILING_WAIT_MAX_MS = READ_CEILING_WINDOW_MS;
/** The wait when a refusal carries no usable retry time: a minute, six coalescer spacings (the ceiling is an hourly count). */
export const CEILING_WAIT_DEFAULT_MS = 60_000;

/** Not before when, after a read-ceiling refusal at `now`: the server's `retryAfterS` seconds, at most `CEILING_WAIT_MAX_MS`; the
 *  default wait when the refusal carries no time, or one that is no wait (not a number, negative, infinite). Total. */
export function ceilingNotBefore(now: number, retryAfterS: number | undefined): number {
  const usable = retryAfterS !== undefined && Number.isFinite(retryAfterS) && retryAfterS >= 0;
  return now + (usable ? Math.min(retryAfterS * 1000, CEILING_WAIT_MAX_MS) : CEILING_WAIT_DEFAULT_MS);
}

// ── a reply on screen: its receipt and its handled offer ───────────────────────────────────────────────────────────────

/** A reply counts as opened when at least half of it has been on screen for this long (C67). */
export const REPLY_DWELL_MS = 1_000;
/** The receipts' spacing: at most one request this often, however many replies are seen. */
export const RECEIPT_SPACING_MS = 1_000;
/** The visibility steps the observer reports, so a crossing of one half is never missed. */
export const REPLY_SEEN_STEPS: readonly number[] = Array.from({ length: 21 }, (_, i) => i / 20);

/** Whether a reply is seen enough: half of it is visible, or it fills half of the box it is read in, `rootHeight` (the viewport,
 *  or the chat's thread when that is shorter; the caller decides which). The second arm holds for any reply, so a reply taller
 *  than the box (half of which may never be visible) counts once it fills half the box, and so does one between one and two
 *  boxes tall with under half of it showing (review 4748 F2). A box of no height counts nothing by the second arm. */
export function replySeenEnough(m: { readonly ratio: number; readonly visibleHeight: number; readonly rootHeight: number }): boolean {
  return m.ratio >= 0.5 || (m.rootHeight > 0 && m.visibleHeight >= m.rootHeight / 2);
}

/** When the next receipt request may go: not before the spacing after the last one. Null `lastSentAt`: none yet. */
export function nextReceiptAt(lastSentAt: number | null, now: number): number {
  return Math.max(now, lastSentAt === null ? now : lastSentAt + RECEIPT_SPACING_MS);
}

/** The next request's replies and its body: the waiting ids not yet posted, each once, in order, at most one body's worth. A
 *  receipt is an `opened` one from the console (`useOpenedReceipt`'s shape), for a `reply` ref. */
export function nextReceiptBatch(waiting: readonly number[], posted: ReadonlySet<number>):
  { readonly ids: readonly number[]; readonly receipts: readonly ReceiptIn[] } {
  const ids = [...new Set(waiting)].filter((id) => !posted.has(id)).slice(0, RECEIPTS_MAX_PER_BODY);
  return { ids, receipts: ids.map((id) => ({ ref: { kind: 'reply' as const, id }, receipt: 'opened' as const, from: { source: 'console' as const } })) };
}

/** What a reply's handled control is: an offer naming the response row's id (a row not yet handled), "handled" (a row that is), or
 *  nothing (no row, or rows that could not be read: a control with nothing to mark). */
export type ReplyHandledOffer =
  | { readonly kind: 'offer'; readonly id: number }
  | { readonly kind: 'handled' }
  | { readonly kind: 'none' };
export function replyHandledOffer(r: ReplyResponse): ReplyHandledOffer {
  if (r.kind !== 'row') return { kind: 'none' };
  return r.handledAt === null ? { kind: 'offer', id: r.id } : { kind: 'handled' };
}

/** Whether a reply's opened receipt is watched for at all (review 4173 F11): only a reply that has a response row, since the server
 *  can attach a receipt to nothing else. A reply whose row is missing or unread is watched once a later read shows its row. */
export const replyReceiptWatched = (r: ReplyResponse): boolean => r.kind === 'row';

// ── the words ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The ticks lit, as words, in order: "recorded, queued, picked up". `delivery` says queued or delivered. */
export function tickWords(t: ChatTicks): string {
  const word = (s: TickStage): string => (s === 'delivery' ? t.delivery ?? tickStageWords(s) : tickStageWords(s));
  const lit = TICK_STAGES.filter((s) => t.lit[s]).map(word);
  return t.unknown ? `${lit.join(', ')} (state unknown to this console)` : lit.join(', ');
}

/** A divider's label: "generation n", or "term t, generation n" at the first of a new term, so a rebind is visible. */
export function dividerWords(d: Extract<ChatEntry, { kind: 'divider' }>): string {
  return d.newTerm ? `term ${d.gen.term}, generation ${d.gen.n}` : `generation ${d.gen.n}`;
}
/** What a divider offers for its generation's earlier text: a page to show, or where to read it. The live one offers nothing. */
export function earlierWords(d: Extract<ChatEntry, { kind: 'divider' }>): string | null {
  if (d.current) return null;
  return d.earlier === 'readable' ? `Show generation ${d.gen.n}` : `Read generation ${d.gen.n} in overlord history`;
}

export const PANE_TURN_WORDS = "Typed in The Overlord's pane, not from the console";
/** A prompt ccrc typed, named: "ccrc: mail nudge". */
export const ccrcLineWords = (name: string): string => `ccrc: ${name.replace(/-/g, ' ')}`;
export const messageLinkWords = (id: number): string => `Operator message ${id}`;
export const OFF_RECORD_WORDS = 'off the record';
export const CUT_WORDS = 'cut to fit';
export const READ_CEILING_WORDS = 'Paused updating for a moment';
export const MESSAGES_UNMEASURED_WORDS = 'Messages could not be read';
export const GENERATIONS_UNMEASURED_WORDS = 'Earlier generations could not be read';
export const EARLIER_UNREACHABLE_WORDS = 'Earlier history is not reachable now';
export const READINESS_UNMEASURED_WORDS = "The Overlord's state could not be read";
export const NO_OVERLORD_WORDS = 'No Overlord is started. Messages already sent stay in the record.';
export const THREAD_NO_ANSWER_WORDS = 'No answer from the server; this is the conversation as last read.';
export const THREAD_OFF_SHAPE_WORDS = "This server's answer could not be read; this is the conversation as last read.";
export const READING_WORDS = 'Reading the conversation';
export const NOBODY_TO_SEND_WORDS = 'No Overlord is started, so there is nobody to send to.';
/** The control above the oldest row, while an older page is on record. */
export const SHOW_OLDER_WORDS = 'Show older';
/** An older page that could not be read: everything drawn stays, and the control stays for a retry. */
export const OLDER_PAGE_UNREACHABLE_WORDS = 'Older messages could not be read now. Try again.';
/** A server below PR B records no replies; the conversation shows only the operator's side and the live transcript. */
export const NO_REPLIES_WORDS = "This server does not record The Overlord's replies.";
export const REPLIES_UNMEASURED_WORDS = 'Replies could not be read';
/** The thread holds the newest `CHAT_PAGE_ROWS` messages; this line says so when the door answers that older ones exist but names
 *  no cursor for them (the control needs one). */
export const OLDER_MESSAGES_WORDS = `Older messages are in the record; this shows the newest ${CHAT_PAGE_ROWS}.`;
/** The off-the-record toggle's description while a message is on its way (review 4084 F2): the toggle is held then, so the clear
 *  that follows never undoes a press made during the wait. */
export const TOGGLE_HELD_WORDS = 'Held while the message is sent.';

/** Why the thread could not be read this time. The last thread read is kept beside it, never replaced by an empty one. */
export type ThreadTrouble =
  | { readonly kind: 'ceiling' }
  | { readonly kind: 'refused'; readonly words: string }
  | { readonly kind: 'no-answer' }
  | { readonly kind: 'off-shape' };

/** The trouble's line. `read`: whether any thread was read before, so a first read that fails never says "as last read". */
export function threadTroubleWords(t: ThreadTrouble, read: boolean): string {
  if (t.kind === 'ceiling') return READ_CEILING_WORDS;
  if (t.kind === 'refused') return t.words;
  if (read) return t.kind === 'no-answer' ? THREAD_NO_ANSWER_WORDS : THREAD_OFF_SHAPE_WORDS;
  return t.kind === 'no-answer'
    ? 'No answer from the server; the conversation could not be read yet.'
    : "This server's answer could not be read; the conversation could not be read yet.";
}

/** The two refusal words the chat acts on beyond showing them: the designation moved (keep the draft, drop its key and term,
 *  read again at once), and the console's read ceiling (keep the thread, wait). Read by lookup, so no branch spells a word. */
const CHAT_REFUSAL_ROLE_MAP = { 'stale-designation': 'moved', 'read-ceiling': 'ceiling' } as const;
export type ChatRefusalRole = (typeof CHAT_REFUSAL_ROLE_MAP)[keyof typeof CHAT_REFUSAL_ROLE_MAP];
export function chatRefusalRole(error: string): ChatRefusalRole | null {
  return Object.hasOwn(CHAT_REFUSAL_ROLE_MAP, error) ? CHAT_REFUSAL_ROLE_MAP[error as keyof typeof CHAT_REFUSAL_ROLE_MAP] : null;
}

/** What the chat says after a send beside the refusal's own words (`apiErrorText`'s), or null for nothing more. A replay (the
 *  retry of a send whose answer was lost) answers the first record's fact, so when it went the other way than the toggle now
 *  says, the first record stands, and the notice says which (review F3). A fresh toggled send whose answer carries no `offRecord`
 *  echo was recorded on the record by a server that does not know the toggle (question 4). */
export function sendNotice(a: ChatSendAnswer, toggled: boolean): string | null {
  if (a.kind === 'recorded' && a.replay) {
    return a.offRecord === toggled ? null : `This message was already recorded ${a.offRecord ? 'off the record' : 'on the record'}; the first record stands.`;
  }
  if (a.kind === 'recorded') return toggled && !a.offRecord ? 'Recorded on the record: this server does not know the toggle' : null;
  if (a.kind === 'off-shape') return 'This server did not record the message; it may have been typed into the pane.';
  if (a.kind === 'no-answer') return 'No answer from the server. Your message is kept; send it again.';
  return chatRefusalRole(a.error) === 'moved' ? 'The Overlord changed. Your message was not sent; send it again.' : null;
}
