// The label cards on Waiting on you: their words, the readers of the two doors' answers, and what the section does after each
// (Overlord W2, the label queue, the console piece; plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md, Task 6
// and section 5). Ring L1: no store, no React, no DOM, no clock and no `lib/api.ts`. It imports L0 shared vocabulary and
// `lib/wire.ts` only. `LabelCards.tsx` (L4) draws what these answer, and `lib/api.ts` (L3) hands every door answer to the readers.
//
// FOUR DIFFERENT VALUES, NEVER ONE NULL. A read is the cards (none is the cards answer with none), an older server with no label
// doors (a 404 on the read: the section draws nothing at all, and no error), a refusal by its word (`auth-off` is sign-in being
// off), an answer of another shape, or no answer at all. Each refusal word either door can send has its own sentence, keyed by
// the lists below, which are derived from the shared ones: a word the account gate or the answer door gains is a compile error
// here, never a blank.
//
// THE MODEL'S ANSWER NEVER REACHES A CARD (LQ10). The reader rebuilds each card from its own fields alone, so a verdict,
// probability, band or line the wire carried goes no further than this file.
import { ACCOUNT_GATE_REFUSALS } from '../../../shared/api';
import {
  LABEL_DOOR_REFUSALS, isLabelAnswerWord, type CardField, type CardView, type LabelAnswer, type LabelAnswerWord, type LabelCardsAnswer,
} from '../../../shared/labelQueue';
import type { DecisionRowId } from '../../../shared/decisionModel';
import { isCount, isNum, isOneOf, isRecord } from '../lib/wire';

/** What the read can refuse: the account gate's words, and `unavailable` (the label store is not wired on that server). */
export const LABEL_READ_REFUSALS = [...ACCOUNT_GATE_REFUSALS, 'unavailable'] as const;
export type LabelReadRefusal = (typeof LABEL_READ_REFUSALS)[number];
/** What the answer can refuse: the read's words, and the answer door's own. */
export const LABEL_ANSWER_REFUSALS = [...LABEL_READ_REFUSALS, ...LABEL_DOOR_REFUSALS] as const;
export type LabelAnswerRefusal = (typeof LABEL_ANSWER_REFUSALS)[number];

/** One sentence per refusal word. `auth-off` is the dark text. */
export const LABEL_REFUSAL_TEXT: Readonly<Record<LabelAnswerRefusal, string>> = {
  'auth-off': 'Sign-in is off, and label cards need it. Turn sign-in on to answer them.',
  'insecure-origin': 'This page is not on a secure address, so the server refused the answer. Open the console over HTTPS.',
  unauthenticated: 'You are signed out, so the answer was not sent. Sign in, then answer again.',
  unsupported: 'This browser cannot confirm it is you, so the server refused the answer.',
  'step-up-required': 'The server asked you to confirm it is you before it takes this answer. Reload, then answer again.',
  unavailable: 'Label cards are not set up on this server, so the answer was not taken.',
  'not-found': 'This card is gone: the server has no card by that number.',
  'bad-request': 'The server did not take that answer for this card. Reload to get the card again.',
  'row-changed': 'This card was withdrawn: its question was switched off or changed.',
  'write-failed': 'The server could not save the answer. Try again.',
};

/** Each answer word in words. A choice row's option is its own text. */
export const LABEL_ANSWER_TEXT: Readonly<Record<LabelAnswerWord, string>> = {
  yes: 'Yes', no: 'No', none: 'None of these', 'not-sure': 'Not sure',
};

export const LABEL_WORDS = {
  /** The section's title, with the count `sectionView` decides. */
  title: (n: number): string => `Help The Overlord learn (${n})`,
  /** The cards past the ten drawn, which the section reads again for after the last drawn card is answered. */
  heldBack: (n: number): string => `and ${n} more after these`,
  /** Cards the server could not read this time: a quiet line, never an error. */
  unmeasured: (n: number): string =>
    n === 1 ? '1 card could not be read just now. It comes back on a later read.' : `${n} cards could not be read just now. They come back on a later read.`,
  /** An answer that never reached the server. */
  noAnswer: 'The answer did not reach the server. Try again.',
  /** An answer whose reply this console cannot read. */
  unreadable: (status: number): string => `The server's reply could not be read (HTTP ${status}). Try again.`,
} as const;

/** An answer's words. */
export const answerWord = (a: LabelAnswer): string => (typeof a === 'string' ? LABEL_ANSWER_TEXT[a] : a.option);
/** A React key per answer: an option never collides with an answer word. */
export const answerKey = (a: LabelAnswer): string => (typeof a === 'string' ? a : `option:${a.option}`);
/** The buttons: the door's answers in the door's order with `not-sure` left out, then `not-sure`, so "Not sure" is last. */
export const answerButtons = (answers: readonly LabelAnswer[]): LabelAnswer[] => [...answers.filter((a) => a !== 'not-sure'), 'not-sure'];

/** The read, as the section takes it. */
export type LabelRead =
  | { readonly kind: 'cards'; readonly answer: LabelCardsAnswer }
  | { readonly kind: 'no-doors' }
  | { readonly kind: 'refused'; readonly word: LabelReadRefusal }
  | { readonly kind: 'unreadable'; readonly status: number }
  | { readonly kind: 'no-answer' };

/** An answer, as the section takes it. */
export type LabelSend =
  | { readonly kind: 'answered'; readonly changed: boolean }
  | { readonly kind: 'refused'; readonly word: LabelAnswerRefusal }
  | { readonly kind: 'unreadable'; readonly status: number }
  | { readonly kind: 'no-answer' };

const ok2xx = (status: number): boolean => status >= 200 && status < 300;
const errorWord = (body: unknown): unknown => (isRecord(body) && body.ok === false ? body.error : undefined);
const isText = (v: unknown): v is string => typeof v === 'string';

function fieldOf(v: unknown): CardField | null {
  if (!isRecord(v) || !isText(v.name) || typeof v.quoted !== 'boolean') return null;
  const text = v.text;
  if (isText(text)) return { name: v.name, quoted: v.quoted, text };
  if (Array.isArray(text) && text.every(isText)) return { name: v.name, quoted: v.quoted, text: [...text] };
  return null;
}

function answerOf(v: unknown): LabelAnswer | null {
  if (isLabelAnswerWord(v)) return v;
  return isRecord(v) && isText(v.option) ? { option: v.option } : null;
}

/** One card rebuilt from its own fields alone, or null for a card of another shape. */
function cardOf(v: unknown): CardView | null {
  if (!isRecord(v) || !isCount(v.id) || v.id === 0 || !isText(v.row) || !isText(v.question) || !isNum(v.pickedAt) || !isText(v.week)) return null;
  if (!Array.isArray(v.fields) || !Array.isArray(v.answers)) return null;
  const fields = v.fields.map(fieldOf);
  const answers = v.answers.map(answerOf);
  if (fields.some((f) => f === null) || answers.some((a) => a === null)) return null;
  return {
    id: v.id, row: v.row as DecisionRowId, question: v.question, fields: fields as CardField[], answers: answers as LabelAnswer[],
    pickedAt: v.pickedAt, week: v.week,
  };
}

/** The read's 2xx, whole or not at all. */
function cardsAnswerOf(body: unknown): LabelCardsAnswer | null {
  if (!isRecord(body) || body.ok !== true || !Array.isArray(body.cards) || !isText(body.week)) return null;
  if (!isCount(body.open) || !isCount(body.heldBack) || !isCount(body.pickedThisWeek)) return null;
  const s = body.skipped;
  if (!isRecord(s) || !isCount(s.absent) || !isCount(s.unmeasured) || !isCount(s.noReader)) return null;
  const cards = body.cards.map(cardOf);
  if (cards.some((c) => c === null)) return null;
  return {
    ok: true, cards: cards as CardView[], open: body.open, heldBack: body.heldBack, pickedThisWeek: body.pickedThisWeek, week: body.week,
    skipped: { absent: s.absent, unmeasured: s.unmeasured, noReader: s.noReader },
  };
}

/** `GET /api/labels`'s answer, by its status and body. Only an older server, which has no such door, answers the read 404. */
export function readLabelRead(status: number, body: unknown): LabelRead {
  if (ok2xx(status)) {
    const answer = cardsAnswerOf(body);
    return answer === null ? { kind: 'unreadable', status } : { kind: 'cards', answer };
  }
  if (status === 404) return { kind: 'no-doors' };
  const word = errorWord(body);
  return isOneOf(LABEL_READ_REFUSALS, word) ? { kind: 'refused', word } : { kind: 'unreadable', status };
}

/** `POST /api/labels/:id`'s answer, by its status and body. */
export function readLabelSend(status: number, body: unknown): LabelSend {
  if (ok2xx(status)) {
    return isRecord(body) && body.ok === true && typeof body.changed === 'boolean' ? { kind: 'answered', changed: body.changed } : { kind: 'unreadable', status };
  }
  const word = errorWord(body);
  return isOneOf(LABEL_ANSWER_REFUSALS, word) ? { kind: 'refused', word } : { kind: 'unreadable', status };
}

/** What the section shows: nothing, the cards of the last read, or those cards dark (an answer was refused `auth-off`: the cards
 *  stay, with no buttons). */
export type LabelShown =
  | { readonly kind: 'nothing' }
  | { readonly kind: 'cards'; readonly answer: LabelCardsAnswer }
  | { readonly kind: 'dark'; readonly answer: LabelCardsAnswer };

/** What a read changes. The cards are shown. An older server, and a read refused `auth-off`, draw nothing at all (the
 *  coordinator's ruling for this piece, call 2068: a dark console asks nothing; the cards wait on the server and are shown when
 *  sign-in returns). Any other refusal, an answer of another shape and no answer leave what is shown alone, as a failed read of
 *  the list does. */
export function foldRead(prev: LabelShown, read: LabelRead): LabelShown {
  if (read.kind === 'cards') return { kind: 'cards', answer: read.answer };
  if (read.kind === 'no-doors' || (read.kind === 'refused' && read.word === 'auth-off')) return { kind: 'nothing' };
  return prev;
}

/** An answer refused `auth-off`: the cards shown stay, dark. Nothing shown stays nothing. */
export const goDark = (prev: LabelShown): LabelShown => (prev.kind === 'nothing' ? prev : { kind: 'dark', answer: prev.answer });

/** A card's note: what its last answer said. `dark` marks the sign-in sentence, which a cards read always clears. */
export interface CardNote { readonly text: string; readonly dark: boolean }
/** A sentence the section keeps about a card that left it. */
export interface GoneLine { readonly id: number; readonly text: string }
/** What the section keeps between reads: the cards removed here (each keyed to the newest read started when it was removed, since
 *  a read started before then may still carry it), each card's note, and the sentences about cards that left. */
export interface LabelMarks {
  readonly removed: ReadonlyMap<number, number>;
  readonly notes: ReadonlyMap<number, CardNote>;
  readonly lines: readonly GoneLine[];
}
export const NO_MARKS: LabelMarks = { removed: new Map(), notes: new Map(), lines: [] };

/** The cards a read draws: its own, less those removed here. */
const drawnOf = (a: LabelCardsAnswer, removed: ReadonlyMap<number, number>): CardView[] => a.cards.filter((c) => !removed.has(c.id));
/** Whether anything is drawn under the title: a card, the held-back sentence or the unmeasured sentence. A sentence about a card
 *  that left never draws the section by itself. */
const drawsAny = (drawn: readonly CardView[], a: LabelCardsAnswer): boolean => drawn.length > 0 || a.heldBack > 0 || a.skipped.unmeasured > 0;

/** A tap: its card's old note goes. */
export function marksOnTap(m: LabelMarks, id: number): LabelMarks {
  if (!m.notes.has(id)) return m;
  const notes = new Map(m.notes);
  notes.delete(id);
  return { ...m, notes };
}

/** What an answer's outcome leaves: a kept card says why on itself, a dark answer puts the sign-in sentence on its card, and a
 *  removed card is marked removed at `newestRead` (the newest read started so far), with its sentence when it has one. */
export function marksAfterSend(m: LabelMarks, id: number, out: SendOutcome, newestRead: number): LabelMarks {
  if (out.act === 'dark') return { ...m, notes: new Map(m.notes).set(id, { text: LABEL_REFUSAL_TEXT['auth-off'], dark: true }) };
  if (out.act === 'keep') return { ...m, notes: new Map(m.notes).set(id, { text: out.line, dark: false }) };
  const notes = new Map(m.notes);
  notes.delete(id);
  return {
    removed: new Map(m.removed).set(id, newestRead), notes,
    lines: out.line === null ? m.lines : [...m.lines, { id, text: out.line }],
  };
}

/** What an applied cards read, started as read `seq`, keeps. A removal mark goes once a read started after the removal lands (it
 *  speaks for the card), so a card the server still lists is drawn again. A note stays only on a card the read draws, and the
 *  sign-in note never stays: the read answered, so sign-in is on. A sentence about a card that left goes when the read draws that
 *  card again, and every sentence goes when the read draws nothing. */
export function marksAfterRead(m: LabelMarks, a: LabelCardsAnswer, seq: number): LabelMarks {
  const removed = new Map([...m.removed].filter(([, at]) => at >= seq));
  const drawn = drawnOf(a, removed);
  const ids = new Set(drawn.map((c) => c.id));
  const notes = new Map([...m.notes].filter(([id, n]) => !n.dark && ids.has(id)));
  const lines = drawsAny(drawn, a) ? m.lines.filter((l) => !ids.has(l.id)) : [];
  return { removed, notes, lines };
}

/** The section as drawn. */
export interface SectionView {
  readonly title: string;
  readonly cards: readonly CardView[];
  /** False while dark (an answer was refused `auth-off`): no card keeps a button. */
  readonly buttons: boolean;
  readonly notes: ReadonlyMap<number, string>;
  readonly lines: readonly GoneLine[];
  /** The held-back and unmeasured sentences, in that order, each only when it has a count. */
  readonly more: readonly string[];
}

/** The section, or null for nothing at all. It draws only over something drawn under the title. The title's count is what the
 *  operator can still answer or wait for: the read's open count, less the cards skipped as absent (never answered) or as having
 *  no reader (never drawn), and less the cards removed here that the read still lists. Unmeasured cards stay in it: their
 *  sentence says why they are not shown. A fresh box, where no row is asked until one is switched to shadow, draws nothing. */
export function sectionView(shown: LabelShown, m: LabelMarks): SectionView | null {
  if (shown.kind === 'nothing') return null;
  const a = shown.answer;
  const cards = drawnOf(a, m.removed);
  if (!drawsAny(cards, a)) return null;
  const count = Math.max(0, a.open - a.skipped.absent - a.skipped.noReader - (a.cards.length - cards.length));
  const more = [
    ...(a.heldBack > 0 ? [LABEL_WORDS.heldBack(a.heldBack)] : []),
    ...(a.skipped.unmeasured > 0 ? [LABEL_WORDS.unmeasured(a.skipped.unmeasured)] : []),
  ];
  return {
    title: LABEL_WORDS.title(count), cards, buttons: shown.kind === 'cards',
    notes: new Map([...m.notes].map(([id, n]) => [id, n.text])), lines: m.lines, more,
  };
}

/** What an answer does to its card. */
export type SendOutcome = { readonly act: 'remove'; readonly line: string | null } | { readonly act: 'keep'; readonly line: string } | { readonly act: 'dark' };

/** The refusals that remove the card, with their line: the card's question was withdrawn, or the card is gone. */
const REMOVING: readonly LabelAnswerRefusal[] = ['row-changed', 'not-found'];

/** An answer (closed now, or already closed elsewhere) removes the card quietly; `row-changed` and `not-found` remove it with a
 *  line; `auth-off` turns the section dark (`goDark`: the card stays with the dark text, and no card keeps a button); every other
 *  refusal, an answer of another shape and no answer keep the card and say
 *  why, and free its buttons. */
export function sendOutcome(s: LabelSend): SendOutcome {
  if (s.kind === 'answered') return { act: 'remove', line: null };
  if (s.kind === 'no-answer') return { act: 'keep', line: LABEL_WORDS.noAnswer };
  if (s.kind === 'unreadable') return { act: 'keep', line: LABEL_WORDS.unreadable(s.status) };
  if (s.word === 'auth-off') return { act: 'dark' };
  return REMOVING.includes(s.word) ? { act: 'remove', line: LABEL_REFUSAL_TEXT[s.word] } : { act: 'keep', line: LABEL_REFUSAL_TEXT[s.word] };
}
