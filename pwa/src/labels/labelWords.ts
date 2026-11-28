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
  /** The section's title, with the read's open count. */
  title: (open: number): string => `Help the Overlord learn (${open})`,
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
 *  coordinator's ruling for this piece, call 2068: no row can be put in shadow while sign-in is off, and the arm door in Settings
 *  is the place that says label cards need it). Any other refusal, an answer of another shape and no answer leave what is shown
 *  alone, as a failed read of the list does. */
export function foldRead(prev: LabelShown, read: LabelRead): LabelShown {
  if (read.kind === 'cards') return { kind: 'cards', answer: read.answer };
  if (read.kind === 'no-doors' || (read.kind === 'refused' && read.word === 'auth-off')) return { kind: 'nothing' };
  return prev;
}

/** An answer refused `auth-off`: the cards shown stay, dark. Nothing shown stays nothing. */
export const goDark = (prev: LabelShown): LabelShown => (prev.kind === 'nothing' ? prev : { kind: 'dark', answer: prev.answer });

/** Whether a cards answer draws the section: anything open, drawn, held back or unmeasured. A fresh box, where no row is asked
 *  until one is switched to shadow, draws nothing. */
export const sectionDraws = (a: LabelCardsAnswer): boolean => a.open > 0 || a.cards.length > 0 || a.heldBack > 0 || a.skipped.unmeasured > 0;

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
