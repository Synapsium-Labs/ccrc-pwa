// One collapsed row per stretch of a turn's tool activity (desktop polish wave 168, chat readability part 1).
//
// WHAT IT IS. A pure fold over the items `buildChatItems` produces: each maximal stretch of consecutive tool entries
// becomes one `tool-activity` item, a disclosure row that reads "Tool activity · N calls" with the stretch's running state
// and its latest call's one-line summary (`toolSummary`). Opened, it is one row per call, in transcript order, in every
// set: no run group in between (desktop polish wave 228, spec 2026-12-01 §3.1 R2-B; until then Refined's `groupToolRun`
// drew a second disclosure inside the first). A stretch of ONE call is that call's own row (`oneCall`): its title is the
// call in plain words, and opened it draws the call's input and result in place, so one call is one disclosure, not three
// nested ones.
//
// PER STRETCH, NOT PER TURN (`docs/superpowers/programs/desktop-polish/chat-readability.md`). A turn's prose stays
// visible, in order, outside every disclosure, so one disclosure for a whole turn would have to stand either above
// prose that followed some of its calls or below prose that preceded them: either reorders the chronology. A stretch
// ends at anything that is not a tool entry (assistant prose, a user prompt, a mail or task card, a divider, a pending
// send, the working pulse), so every item keeps its place.
//
// A FETCHED MAIL CARD BELONGS WITH ITS FETCH (desktop polish wave 176). The live mail lane's card is derived from the
// result of the session's own mail fetch, so it sits among that stretch's calls: it joins the stretch open when it
// arrives rather than ending it, so one stretch is never cut in two by its own fetch, and the row counts the cards it
// holds ("2 messages"). A legacy typed card is a user turn, a prompt, and still ends a stretch; a card with no stretch
// open before it stands alone as before. A card that opens by default (the newest asking the session shown) is drawn
// under the closed row, as the first entry that wants the reader is, with every card drawn there earlier in the view
// (`mailRows.ts#underRow`); and the row's count says how many asking cards it holds that are not drawn under it ("2
// messages, 1 question"), so a question is never hidden behind a tap without a sign (review 3737 F1 and F2).
//
// NOTHING THAT WANTS THE READER IS HIDDEN. Unlike `groupToolRun`, a failed call or the question asked now does not end a
// stretch: it sits inside it in order, and it is listed on the item's `attention`, which the row surfaces while collapsed
// (a count, and the first such entry drawn as its own card). A live wait the transcript cannot tie to one call (an
// approval, a menu, a question it does not single out) is not on `attention`: it is the row's `waiting` line.
//
// L1: pure, no I/O, no React.
import { askQuestions } from '@overlord/ui';
import type { AskSource } from './askLive';
import type { ChatItem } from './chatItems';
import { hiddenAsks, NO_CHOICE, type Choice } from './mailRows';
import { toolSummary, type RunItem } from './toolSummary';

type ToolItem = Extract<ChatItem, { kind: 'tool' }>;
type MailItem = Extract<ChatItem, { kind: 'mail' }>;

/** Why an entry of a stretch wants the reader: its call failed, or it is the question the session is asking now. */
export type AttentionKind = 'failed' | 'question';

export interface Attention {
  readonly kind: AttentionKind;
  readonly entry: ToolItem;
}

/** One stretch of a turn's tool activity, folded into one transcript row. */
export interface ToolActivityItem {
  kind: 'tool-activity';
  /** `activity-<first entry's key>`: stable while the stretch grows, so a row's expansion is kept as calls arrive. */
  key: string;
  /** Every tool entry of the stretch, in transcript order. */
  entries: ToolItem[];
  /** The fetched mail cards the stretch holds, in transcript order (`joinsStretch`). Which of them the closed row draws
   *  under it is `mailRows.ts#underRow`, read with the list's memo by the row and by the list's estimate alike. */
  mail: MailItem[];
  /** What the row shows expanded: one row per member, each call and each fetched card, in transcript order (never a run
   *  group, wave 228). */
  inner: RunItem[];
  /** The session is working, this stretch is in the CURRENT turn (after the last user prompt), and one of its calls has
   *  no result yet, whichever of them it is (parallel calls finish out of order). A resultless call of an earlier turn
   *  is never running. */
  live: boolean;
  /** The newest entry's one-line summary (`toolSummary`). */
  latest: string;
  /** The entries that want the reader: the question the session is asking now first, then the failures, each in
   *  transcript order. */
  attention: Attention[];
  /** The session holds a live ask or dialog that no card is identified as (an approval, a dialog, or a question this
   *  turn does not single out). Set on the newest stretch of the current turn only, which draws it as a line of its own
   *  with the transcript's answer control. */
  waiting: boolean;
  /** The stretch is in an earlier turn: the reader has prompted since, so nothing in it runs or waits, and a call with no
   *  result is a result never recorded (review 3478 F4). */
  past: boolean;
}

/** What a transcript renders: plain items, folded runs, and stretches of a turn's tool activity folded into one row,
 *  whose expansion holds the first two. Declared here, not in `toolSummary.ts`, so the two L1 modules import one way. */
export type TranscriptItem = RunItem | ToolActivityItem;

/** The session's live wait, as the fold reads it (review 3478 F2): none; Claude's own question, in its words; or a wait
 *  of any other kind (an approval, a menu, the ask's review screen, an ask the pane shows unreadably), which names no
 *  call. */
export type LiveWait =
  | { readonly kind: 'none' }
  | { readonly kind: 'question'; readonly questions: readonly string[] }
  | { readonly kind: 'other' };

const NO_WAIT: LiveWait = { kind: 'none' };
const OTHER_WAIT: LiveWait = { kind: 'other' };

/** The live wait of what the ask surface shows (`askSource`, the one decider). Only a structured question carries words a
 *  call can be matched by; every other kind is a wait no call is identified as. */
export function liveWaitOf(source: AskSource): LiveWait {
  switch (source.kind) {
    case 'none': return NO_WAIT;
    case 'structured': return { kind: 'question', questions: source.questions.map((q) => q.question.trim()) };
    default: return OTHER_WAIT;
  }
}

/** One string per wait, equal exactly when two waits are: what a list keys its fold on, so a screen render that hands it
 *  an equal wait in a new object folds nothing again. */
export function waitKey(wait: LiveWait): string {
  return wait.kind === 'question' ? `question:${JSON.stringify(wait.questions)}` : wait.kind;
}

/** What the fold reads besides the items: the session's live wait (`liveWaitOf`), and whether it is working a turn (the
 *  list's `busy`). No set's grouping: an opened stretch is one row per call in every set (wave 228). */
export interface ActivityFold {
  readonly wait: LiveWait;
  readonly busy: boolean;
  /** Desktop polish wave 175: the index of the first item that is not an older page's (`olderPages.ts#liveFromOf`), in
   *  the list this fold receives. Older rows are display only: nothing before it runs, waits or holds a live control.
   *  Absent: every item may. */
  readonly liveFrom?: number;
}

const ASK = 'AskUserQuestion';

/** A user prompt: what starts a turn. A user message, mail typed into the pane as one (the legacy mail lane), or the
 *  mail lane's prompt, alone or in a run. */
function isPrompt(item: ChatItem): boolean {
  if (item.kind === 'mail-prompt' || item.kind === 'mail-prompts') return true;
  return (item.kind === 'message' || item.kind === 'mail') && item.event.kind === 'user';
}

/** Whether a card joins the stretch open before it: a card from the live lane, the result of the session's own fetch
 *  (a `tool_result`), never a legacy typed one (a user turn, a prompt). */
export function joinsStretch(item: ChatItem): item is MailItem {
  return item.kind === 'mail' && item.event.kind === 'tool_result';
}

const failed = (e: ToolItem): boolean => e.result != null && e.result.isError === true;

/** Whether an ask call asks exactly these questions, in this order (its input read by the card's own parser). */
function asks(entry: ToolItem, questions: readonly string[]): boolean {
  const own = askQuestions(entry.use.input);
  return own !== null && own.length === questions.length && own.every((q, i) => q === questions[i]);
}

/** Fold each stretch of consecutive tool entries into one `tool-activity` item. Every other item passes through
 *  untouched, in order.
 *
 *  WHAT IS LIVE IS THE CURRENT TURN'S. The turn the session is in starts after the last user prompt; nothing before it
 *  runs, waits or holds a live control, whatever its calls lack.
 *
 *  A LIVE WAIT IS TIED TO A CARD ONLY WHEN THE SOURCE IDENTIFIES ONE (review 3478 F2). The live wait names no call: an
 *  approval names a tool, a menu names nothing. The one wait a call can be identified by is Claude's own question, by its
 *  words: the current turn's AskUserQuestion with no result that asks exactly those questions, when exactly one does,
 *  whose own card carries Answer into the same sheet. Every other wait is the current turn's newest row's `waiting`
 *  line, and no question is counted against a call for it. With no row in the current turn yet (a new prompt before its
 *  first call) the transcript draws none: the session's own surfaces carry it. So one live wait is drawn once, never
 *  twice. */
export function foldToolActivity(items: readonly ChatItem[], fold: ActivityFold): (ChatItem | ToolActivityItem)[] {
  let turnStart = 0;
  items.forEach((item, i) => { if (isPrompt(item)) turnStart = i + 1; });
  turnStart = Math.max(turnStart, fold.liveFrom ?? 0);
  const openAsks: ToolItem[] = [];
  let newestCurrent = -1; // the index of the current turn's newest tool entry
  for (let i = turnStart; i < items.length; i += 1) {
    const item = items[i]!;
    if (item.kind !== 'tool') continue;
    newestCurrent = i;
    if (item.use.name === ASK && item.result == null) openAsks.push(item);
  }
  const { wait } = fold;
  const named = wait.kind === 'question' ? openAsks.filter((e) => asks(e, wait.questions)) : [];
  const question = named.length === 1 ? named[0]! : null;
  const waitingRow = wait.kind !== 'none' && question === null;

  const out: (ChatItem | ToolActivityItem)[] = [];
  let stretch: ToolItem[] = [];
  let at: number[] = []; // each tool entry's own item index, beside `stretch` only (never beside a joined card)
  let members: (ToolItem | MailItem)[] = []; // the stretch's tool entries and cards, in order
  let from = 0; // the index of the stretch's first entry
  const close = (to: number): void => {
    const first = stretch[0];
    const last = stretch[stretch.length - 1];
    if (first === undefined || last === undefined) return;
    // A stretch can span `liveFrom` (an older page's calls joined to the backlog's): it is current by its newest entry,
    // and only its entries from `turnStart` on can be running. A prompt never falls inside a stretch, so without
    // `liveFrom` this is `from >= turnStart`, as before.
    const current = to > turnStart;
    const attention: Attention[] = [
      ...stretch.filter((e) => e === question).map((entry) => ({ kind: 'question' as const, entry })),
      ...stretch.filter(failed).map((entry) => ({ kind: 'failed' as const, entry })),
    ];
    const mail = members.filter((m): m is MailItem => m.kind === 'mail');
    out.push({
      kind: 'tool-activity',
      key: `activity-${first.key}`,
      entries: stretch,
      mail,
      inner: [...members],
      live: fold.busy && current && stretch.some((e, k) => at[k]! >= turnStart && e.result == null),
      latest: toolSummary(last).sentence,
      attention,
      // The stretch holding the current turn's newest call; no stretch spans a prompt, so it is in the current turn.
      waiting: waitingRow && newestCurrent >= from && newestCurrent < to,
      past: !current,
    });
    stretch = [];
    at = [];
    members = [];
  };
  items.forEach((item, i) => {
    if (item.kind === 'tool') {
      if (stretch.length === 0) from = i;
      stretch.push(item);
      at.push(i);
      members.push(item);
      return;
    }
    if (stretch.length > 0 && joinsStretch(item)) {
      members.push(item);
      return;
    }
    close(i);
    out.push(item);
  });
  close(items.length);
  return out;
}

/** The live wait a list folds by: the screen's own when it hands one over, else what `askPending` alone can say (a wait
 *  that names no call). */
export function waitOf(askWait: LiveWait | undefined, askPending: boolean): LiveWait {
  return askWait ?? (askPending ? OTHER_WAIT : NO_WAIT);
}

/** What a tool-activity row's own rows answer to (review 3478 F1, F4): only the call the fold singled out takes the live
 *  wait's pending state, so no other card offers a control for it; and in a past stretch a call with no result is
 *  settled, never running. */
export interface RowScope {
  /** The key of the entry the fold singled out as the question asked now, or null. */
  readonly asked: string | null;
  readonly past: boolean;
  /** The key of the one call a stretch of one call draws in place (its card with no row of its own, open), or null
   *  (desktop polish wave 228). */
  readonly inPlace: string | null;
}

export function rowScope(item: ToolActivityItem): RowScope {
  return {
    asked: item.attention.find((a) => a.kind === 'question')?.entry.key ?? null,
    past: item.past,
    inPlace: oneCall(item) ? item.entries[0]!.key : null,
  };
}

/** A stretch of ONE call and nothing else (no fetched card): the call's own row (desktop polish wave 228). Its words name
 *  the call, and opened it draws the call in place: its card with no row of its own, open, so no second disclosure. The
 *  card is the same one the stretch draws once a second member joins it, so what the reader was reading stays, open. */
export function oneCall(item: ToolActivityItem): boolean {
  return item.entries.length === 1 && item.mail.length === 0;
}

/** The entry the CLOSED row draws under it as its own card: the first entry that wants the reader. A stretch of one call
 *  is that call's row already, so it draws only the question asked now, whose card carries the Answer control; a failure
 *  is its row's flag, never a second card for the same call. The row draws it and the list prices it (`ChatList.tsx`'s
 *  `shapeOf`), each through this. */
export function underCard(item: ToolActivityItem): ToolItem | null {
  const first = item.attention[0];
  if (first === undefined) return null;
  return oneCall(item) && first.kind !== 'question' ? null : first.entry;
}

/** The words of an attention count, by kind, in this order: what the reader can act on now before the failures. */
const ATTENTION_WORDS: Readonly<Record<AttentionKind, (n: number) => string>> = {
  question: (n) => (n === 1 ? '1 question' : `${n} questions`),
  failed: (n) => `${n} failed`,
};
const ATTENTION_ORDER = Object.keys(ATTENTION_WORDS) as AttentionKind[];

/** The row's flag for a live wait no card is identified as. */
export const WAITING_FLAG = 'waiting on you';

/** The line a `waiting` row draws: the session waits on the reader, and the transcript says so without naming a call it
 *  cannot identify. With the answer surface mounted below the transcript (the desk), it says where. */
export function waitWord(askBelow: boolean): string {
  return askBelow ? 'waiting for you, below' : 'waiting for you';
}

/** The control on that line: it raises the answer sheet (the pending ask or dialog, whichever it is), or with the
 *  answer surface below the transcript it takes the reader there. It answers nothing itself. */
export function waitControlWord(askBelow: boolean, answerLabel: string | undefined): string {
  return askBelow ? 'Go to the prompt' : (answerLabel ?? 'Answer');
}

/** What a tool-activity row says, in words both skins draw. */
export interface ActivityWords {
  /** "Tool activity"; for a stretch of one call (`oneCall`), the call in plain words ("Ran npm"), without the failure
   *  word, which is the row's flag. */
  readonly title: string;
  /** "2 calls", "5 calls"; null for a stretch of one call, whose title is the call. */
  readonly calls: string | null;
  /** "1 message", "2 messages": the fetched mail cards the stretch holds, or null when it holds none. */
  readonly messages: string | null;
  /** "1 question", "2 questions": the cards that ask something of the session shown and are not drawn under the CLOSED
   *  row (`hiddenAsks`), drawn after the count as "2 messages, 1 question"; null when there are none, and always null for
   *  an open row, whose body draws every card (desktop polish wave 179, B3). Its own words so that they are the last thing
   *  on the row to shrink (B2, `chat.css`). */
  readonly asks: string | null;
  /** "running" while the stretch is live, else null. */
  readonly state: string | null;
  /** The newest call's one-line summary; null for a stretch of one call, whose title says it. */
  readonly latest: string | null;
  /** A flag per thing that wants the reader, what can be acted on now first: the live wait no card is identified as
   *  ("waiting on you"), then one count per kind ("1 question", "1 failed"). Empty when nothing does. */
  readonly attention: readonly string[];
}

/** The words of a row. `choice` is the reader's choices in this view (the list's memo), which decide which cards the
 *  closed row draws under it and so which asking cards it must name; outside a list, none. `open`: the row is open, so
 *  its body draws every card and it names no question (B3). */
export function activityWords(item: ToolActivityItem, choice: Choice = NO_CHOICE, open = false): ActivityWords {
  const n = item.entries.length;
  const m = item.mail.length;
  const asks = open || m === 0 ? 0 : hiddenAsks(item.mail, choice);
  const counts = new Map<AttentionKind, number>();
  for (const a of item.attention) counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
  const one = oneCall(item);
  return {
    title: one ? toolSummary(item.entries[0]!).base : 'Tool activity',
    calls: one ? null : n === 1 ? '1 call' : `${n} calls`,
    messages: m === 0 ? null : m === 1 ? '1 message' : `${m} messages`,
    asks: asks === 0 ? null : asks === 1 ? '1 question' : `${asks} questions`,
    state: item.live ? 'running' : null,
    latest: one ? null : item.latest,
    attention: [
      ...(item.waiting ? [WAITING_FLAG] : []),
      ...ATTENTION_ORDER.flatMap((k) => {
        const c = counts.get(k);
        return c === undefined ? [] : [ATTENTION_WORDS[k](c)];
      }),
    ],
  };
}
