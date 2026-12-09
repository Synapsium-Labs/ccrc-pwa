// The label cards' words and readers (Overlord W2, label queue, the console piece; plan w2-label-queue.md Task 6). Pure: every
// refusal word either door can send has a text, each answer has a word, and the readers keep every distinction the doors make.
import { describe, expect, it } from 'vitest';
import { ACCOUNT_GATE_REFUSALS } from '../../shared/api';
import { LABEL_ANSWER_WORDS, LABEL_DOOR_REFUSALS, type CardView, type LabelCardsAnswer } from '../../shared/labelQueue';
import {
  LABEL_ANSWER_REFUSALS, LABEL_ANSWER_TEXT, LABEL_READ_REFUSALS, LABEL_REFUSAL_TEXT, LABEL_WORDS, answerButtons, answerKey, answerWord,
  NO_MARKS, foldRead, goDark, marksAfterRead, marksAfterSend, marksOnTap, readLabelRead, readLabelSend, sectionView, sendOutcome,
  type LabelShown,
} from '../src/labels/labelWords';

const card = (id: number, over: Partial<CardView> = {}): CardView => ({
  id, row: 'relay.method', question: 'Was this the right way to relay it?',
  fields: [{ name: 'Request', quoted: true, text: 'Please check the build.' }, { name: 'Sessions', quoted: false, text: ['lane-a', 'lane-b'] }],
  answers: ['yes', 'no', 'not-sure'], pickedAt: 1_000, week: '2026-W48', ...over,
});
/** A read as the route builds it (`server/src/coord/labelCardRoutes.ts`): every card it shows is in `open`, so `open` is the drawn
 *  cards, the held-back ones and the skipped ones together. No test here sends a read the route cannot send. */
const answer = (over: Partial<Omit<LabelCardsAnswer, 'open'>> = {}): LabelCardsAnswer => {
  const a = { ok: true as const, cards: [card(1)], heldBack: 0, pickedThisWeek: 1, week: '2026-W48', skipped: { absent: 0, unmeasured: 0, noReader: 0 }, ...over };
  return { ...a, open: a.cards.length + a.heldBack + a.skipped.absent + a.skipped.unmeasured + a.skipped.noReader };
};
/** Ten drawn cards: the route holds a card back only once ten are drawn. */
const TEN = Array.from({ length: 10 }, (_, i) => card(i + 1));

describe('the refusal words: one text for every word either door can send', () => {
  it('the read\'s list is the account gate\'s list and unavailable, in that order', () => {
    expect([...LABEL_READ_REFUSALS]).toEqual([...ACCOUNT_GATE_REFUSALS, 'unavailable']);
  });

  it('the answer\'s list adds the answer door\'s own refusals', () => {
    expect([...LABEL_ANSWER_REFUSALS]).toEqual([...ACCOUNT_GATE_REFUSALS, 'unavailable', ...LABEL_DOOR_REFUSALS]);
  });

  it('every word has a sentence, and the table holds no other key', () => {
    expect(Object.keys(LABEL_REFUSAL_TEXT).sort()).toEqual([...LABEL_ANSWER_REFUSALS].sort());
    for (const w of LABEL_ANSWER_REFUSALS) expect(LABEL_REFUSAL_TEXT[w].trim().length, w).toBeGreaterThan(10);
  });

  it('no two words share a sentence', () => {
    const texts = LABEL_ANSWER_REFUSALS.map((w) => LABEL_REFUSAL_TEXT[w]);
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('auth-off says sign-in is off and label cards need it', () => {
    expect(LABEL_REFUSAL_TEXT['auth-off']).toMatch(/sign-in is off/i);
    expect(LABEL_REFUSAL_TEXT['auth-off']).toMatch(/label cards need it/i);
  });
});

describe('the answers\' words', () => {
  it('each shared answer word has its own word', () => {
    expect(Object.keys(LABEL_ANSWER_TEXT).sort()).toEqual([...LABEL_ANSWER_WORDS].sort());
    expect(LABEL_ANSWER_TEXT['not-sure']).toBe('Not sure');
    expect(new Set(Object.values(LABEL_ANSWER_TEXT)).size).toBe(LABEL_ANSWER_WORDS.length);
  });

  it('an option is its own text', () => {
    expect(answerWord({ option: 'prog-a' })).toBe('prog-a');
    expect(answerWord('yes')).toBe('Yes');
  });

  it('the door\'s answers in its order with Not sure left out, then Not sure, whatever the door sends', () => {
    expect(answerButtons(['yes', 'no', 'not-sure'])).toEqual(['yes', 'no', 'not-sure']);
    expect(answerButtons([{ option: 'b' }, { option: 'a' }, 'none', 'not-sure'])).toEqual([{ option: 'b' }, { option: 'a' }, 'none', 'not-sure']);
    expect(answerButtons(['not-sure', 'no', 'yes'])).toEqual(['no', 'yes', 'not-sure']);
    expect(answerButtons(['yes', 'no'])).toEqual(['yes', 'no', 'not-sure']);
  });

  it('a key per answer, an option never colliding with a word', () => {
    expect(answerKey('none')).not.toBe(answerKey({ option: 'none' }));
  });
});

describe('the section\'s sentences', () => {
  it('the title carries its count', () => {
    expect(LABEL_WORDS.title(3)).toBe('Help The Overlord learn (3)');
  });

  it('the held-back sentence', () => {
    expect(LABEL_WORDS.heldBack(4)).toBe('and 4 more after these');
  });

  it('the unmeasured sentence is quiet, one and many', () => {
    expect(LABEL_WORDS.unmeasured(1)).toMatch(/^1 card /);
    expect(LABEL_WORDS.unmeasured(2)).toMatch(/^2 cards /);
    expect(LABEL_WORDS.unmeasured(2)).not.toMatch(/error|fail/i);
  });

});

describe('sectionView: the section draws only over something drawn, and counts what can still be answered or waited for', () => {
  const shown = (a: LabelCardsAnswer, kind: 'cards' | 'dark' = 'cards'): LabelShown => ({ kind, answer: a });
  const skip = (absent: number, unmeasured: number, noReader: number) => ({ absent, unmeasured, noReader });

  it('nothing shown, and a fresh box, draw nothing', () => {
    expect(sectionView({ kind: 'nothing' }, NO_MARKS)).toBeNull();
    expect(sectionView(shown(answer({ cards: [] })), NO_MARKS)).toBeNull();
  });

  it('cards skipped as absent alone draw nothing, not even the title', () => {
    expect(sectionView(shown(answer({ cards: [], skipped: skip(2, 0, 0) })), NO_MARKS)).toBeNull();
  });

  it('an absent card beside one drawable card counts one', () => {
    const v = sectionView(shown(answer({ cards: [card(1)], skipped: skip(1, 0, 0) })), NO_MARKS);
    expect(v?.title).toBe(LABEL_WORDS.title(1));
    expect(v?.cards.map((c) => c.id)).toEqual([1]);
  });

  it('an absent card beside ten drawn and two held back counts twelve, with the held-back sentence', () => {
    const v = sectionView(shown(answer({ cards: TEN, heldBack: 2, skipped: skip(1, 0, 0) })), NO_MARKS);
    expect(v?.title).toBe(LABEL_WORDS.title(12));
    expect(v?.more).toEqual([LABEL_WORDS.heldBack(2)]);
  });

  it('unmeasured cards alone draw their sentence, and stay in the count', () => {
    const v = sectionView(shown(answer({ cards: [], skipped: skip(0, 1, 0) })), NO_MARKS);
    expect(v?.title).toBe(LABEL_WORDS.title(1));
    expect(v?.cards).toEqual([]);
    expect(v?.more).toEqual([LABEL_WORDS.unmeasured(1)]);
  });

  it('cards with no reader leave the count too', () => {
    expect(sectionView(shown(answer({ cards: [card(1)], skipped: skip(0, 0, 2) })), NO_MARKS)?.title).toBe(LABEL_WORDS.title(1));
  });

  it('a card removed here is not drawn and leaves the count; the last one removed draws nothing until a read says more', () => {
    const removed = marksAfterSend(NO_MARKS, 1, { act: 'remove', line: null }, 1);
    const v = sectionView(shown(answer({ cards: [card(1), card(2)] })), removed);
    expect(v?.cards.map((c) => c.id)).toEqual([2]);
    expect(v?.title).toBe(LABEL_WORDS.title(1));
    expect(sectionView(shown(answer({ cards: [card(1)] })), removed)).toBeNull();
  });

  it('a sentence about a card that left never draws the section by itself', () => {
    const lined = marksAfterSend(NO_MARKS, 1, { act: 'remove', line: LABEL_REFUSAL_TEXT['row-changed'] }, 1);
    expect(sectionView(shown(answer({ cards: [card(1)] })), lined)).toBeNull();
    expect(sectionView(shown(answer({ cards: [card(1), card(2)] })), lined)?.lines).toEqual([{ id: 1, text: LABEL_REFUSAL_TEXT['row-changed'] }]);
  });

  it('cards shown take buttons; dark cards take none', () => {
    expect(sectionView(shown(answer()), NO_MARKS)?.buttons).toBe(true);
    expect(sectionView(shown(answer(), 'dark'), NO_MARKS)?.buttons).toBe(false);
  });
});

describe('the section\'s marks: what an answer leaves, and what an applied cards read prunes', () => {
  it('a tap clears its card\'s note; a kept answer says why on the card; auth-off puts the dark text on it', () => {
    const kept = marksAfterSend(NO_MARKS, 1, { act: 'keep', line: LABEL_WORDS.noAnswer }, 1);
    expect(kept.notes.get(1)).toEqual({ text: LABEL_WORDS.noAnswer, dark: false });
    expect(marksOnTap(kept, 1).notes.has(1)).toBe(false);
    expect(marksAfterSend(NO_MARKS, 1, { act: 'dark' }, 1).notes.get(1)).toEqual({ text: LABEL_REFUSAL_TEXT['auth-off'], dark: true });
  });

  it('a read started before a removal keeps the card hidden; a read started after it drops the mark', () => {
    const m = marksAfterSend(NO_MARKS, 1, { act: 'remove', line: null }, 2);
    expect(marksAfterRead(m, answer({ cards: [card(1), card(2)] }), 2).removed.has(1)).toBe(true);
    expect(marksAfterRead(m, answer({ cards: [card(2)] }), 3).removed.has(1)).toBe(false);
  });

  it('a cards read clears the sign-in note, so buttons never sit beside it', () => {
    const dark = marksAfterSend(NO_MARKS, 1, { act: 'dark' }, 1);
    expect(marksAfterRead(dark, answer({ cards: [card(1)] }), 2).notes.has(1)).toBe(false);
  });

  it('a cards read keeps a kept answer\'s note on a card it still lists, and drops a note on a card it does not', () => {
    const kept = marksAfterSend(marksAfterSend(NO_MARKS, 1, { act: 'keep', line: LABEL_WORDS.noAnswer }, 1), 2, { act: 'keep', line: LABEL_WORDS.noAnswer }, 1);
    const after = marksAfterRead(kept, answer({ cards: [card(1)] }), 2);
    expect(after.notes.has(1)).toBe(true);
    expect(after.notes.has(2)).toBe(false);
  });

  it('a card the server still lists after its row-changed answer is drawn as the server says, without its old sentence', () => {
    const m = marksAfterSend(NO_MARKS, 1, { act: 'remove', line: LABEL_REFUSAL_TEXT['row-changed'] }, 1);
    const after = marksAfterRead(m, answer({ cards: [card(1), card(2)] }), 2);
    expect(after.lines).toEqual([]);
    expect(sectionView({ kind: 'cards', answer: answer({ cards: [card(1), card(2)] }) }, after)?.cards.map((c) => c.id)).toEqual([1, 2]);
  });

  it('a cards read that draws nothing drops every sentence, so none comes back over a later card', () => {
    const m = marksAfterSend(NO_MARKS, 1, { act: 'remove', line: LABEL_REFUSAL_TEXT['row-changed'] }, 1);
    expect(marksAfterRead(m, answer({ cards: [] }), 2).lines).toEqual([]);
    expect(marksAfterRead(m, answer({ cards: [card(2)] }), 2).lines).toEqual([{ id: 1, text: LABEL_REFUSAL_TEXT['row-changed'] }]);
  });
});

describe('readLabelRead: four different values, never one null', () => {
  it('a whole answer is the cards', () => {
    const body = answer({ heldBack: 2 });
    expect(readLabelRead(200, body)).toEqual({ kind: 'cards', answer: body });
  });

  it('no cards is the cards answer with none, not the older server', () => {
    expect(readLabelRead(200, answer({ cards: [] }))).toMatchObject({ kind: 'cards', answer: { cards: [], open: 0 } });
  });

  it('a 404 on the read is an older server with no label doors', () => {
    expect(readLabelRead(404, { message: 'Route GET:/api/labels not found', error: 'Not Found', statusCode: 404 })).toEqual({ kind: 'no-doors' });
    expect(readLabelRead(404, '')).toEqual({ kind: 'no-doors' });
  });

  it('each read refusal word is its own refusal', () => {
    for (const word of LABEL_READ_REFUSALS) expect(readLabelRead(501, { ok: false, error: word })).toEqual({ kind: 'refused', word });
  });

  it('an answer door word on the read, or a word nobody sends, is an answer of another shape', () => {
    expect(readLabelRead(409, { ok: false, error: 'row-changed' })).toEqual({ kind: 'unreadable', status: 409 });
    expect(readLabelRead(500, { ok: false, error: 'brand-new' })).toEqual({ kind: 'unreadable', status: 500 });
    expect(readLabelRead(500, 'oops')).toEqual({ kind: 'unreadable', status: 500 });
  });

  it('a 200 of another shape is unreadable, whole or not at all', () => {
    for (const bad of [null, 'unreadable', {}, { ...answer(), ok: false }, { ...answer(), open: -1 }, { ...answer(), heldBack: undefined },
      { ...answer(), skipped: { absent: 0, unmeasured: 0 } }, answer({ cards: [card(1, { answers: ['maybe' as never] })] }),
      answer({ cards: [card(1, { fields: [{ name: 'x', quoted: 'yes' as never, text: 't' }] })] }),
      answer({ cards: [card(1, { fields: [{ name: 'x', quoted: false, text: ['a', 3 as never] }] })] }),
      answer({ cards: [card(0)] }), answer({ cards: [card(1, { question: 7 as never })] })]) {
      expect(readLabelRead(200, bad)).toEqual({ kind: 'unreadable', status: 200 });
    }
  });

  it('keeps only the card\'s own fields: anything else the wire carried goes no further', () => {
    const planted = { ...card(1), verdict: 'yes', p: 0.97, band: 'very-likely', line: 3 };
    const read = readLabelRead(200, { ...answer(), cards: [planted] });
    expect(read.kind).toBe('cards');
    if (read.kind !== 'cards') return;
    expect(Object.keys(read.answer.cards[0]!).sort()).toEqual(['answers', 'fields', 'id', 'pickedAt', 'question', 'row', 'week']);
  });
});

describe('readLabelSend', () => {
  it('an answer is answered, with changed', () => {
    expect(readLabelSend(200, { ok: true, changed: true })).toEqual({ kind: 'answered', changed: true });
    expect(readLabelSend(200, { ok: true, changed: false })).toEqual({ kind: 'answered', changed: false });
  });

  it('each answer refusal word is its own refusal', () => {
    for (const word of LABEL_ANSWER_REFUSALS) expect(readLabelSend(409, { ok: false, error: word })).toEqual({ kind: 'refused', word });
  });

  it('another shape is unreadable, with its status', () => {
    expect(readLabelSend(200, { ok: true })).toEqual({ kind: 'unreadable', status: 200 });
    expect(readLabelSend(200, 'unreadable')).toEqual({ kind: 'unreadable', status: 200 });
    expect(readLabelSend(404, { error: 'Not Found' })).toEqual({ kind: 'unreadable', status: 404 });
  });
});

describe('sendOutcome: decided here, acted on by the section', () => {
  it('an answer removes the card quietly, changed or not', () => {
    expect(sendOutcome({ kind: 'answered', changed: true })).toEqual({ act: 'remove', line: null });
    expect(sendOutcome({ kind: 'answered', changed: false })).toEqual({ act: 'remove', line: null });
  });

  it('row-changed and not-found remove the card with a sentence', () => {
    expect(sendOutcome({ kind: 'refused', word: 'row-changed' })).toEqual({ act: 'remove', line: LABEL_REFUSAL_TEXT['row-changed'] });
    expect(sendOutcome({ kind: 'refused', word: 'not-found' })).toEqual({ act: 'remove', line: LABEL_REFUSAL_TEXT['not-found'] });
  });

  it('auth-off turns the section dark', () => {
    expect(sendOutcome({ kind: 'refused', word: 'auth-off' })).toEqual({ act: 'dark' });
  });

  it('every other refusal keeps the card and says why', () => {
    for (const word of LABEL_ANSWER_REFUSALS.filter((w) => w !== 'auth-off' && w !== 'row-changed' && w !== 'not-found')) {
      expect(sendOutcome({ kind: 'refused', word })).toEqual({ act: 'keep', line: LABEL_REFUSAL_TEXT[word] });
    }
  });

  it('no answer and another shape keep the card with their own sentences', () => {
    expect(sendOutcome({ kind: 'no-answer' })).toEqual({ act: 'keep', line: LABEL_WORDS.noAnswer });
    expect(sendOutcome({ kind: 'unreadable', status: 502 })).toEqual({ act: 'keep', line: LABEL_WORDS.unreadable(502) });
    expect(LABEL_WORDS.noAnswer).not.toBe(LABEL_WORDS.unreadable(502));
  });
});

describe('foldRead: what the section shows after a read', () => {
  const nothing: LabelShown = { kind: 'nothing' };
  const cards: LabelShown = { kind: 'cards', answer: answer() };
  const dark: LabelShown = { kind: 'dark', answer: answer() };

  it('a cards answer is shown whatever came before', () => {
    for (const prev of [nothing, cards, dark]) expect(foldRead(prev, { kind: 'cards', answer: answer({ cards: TEN, heldBack: 3 }) })).toEqual({ kind: 'cards', answer: answer({ cards: TEN, heldBack: 3 }) });
  });

  it('an older server draws nothing at all, never an error', () => {
    for (const prev of [nothing, cards, dark]) expect(foldRead(prev, { kind: 'no-doors' })).toEqual(nothing);
  });

  it('the read\'s auth-off draws nothing at all, whatever was shown (call 2068)', () => {
    for (const prev of [nothing, cards, dark]) expect(foldRead(prev, { kind: 'refused', word: 'auth-off' })).toEqual(nothing);
  });

  it('an answer\'s auth-off keeps the cards shown, dark; nothing shown stays nothing', () => {
    expect(goDark(cards)).toEqual(dark);
    expect(goDark(dark)).toEqual(dark);
    expect(goDark(nothing)).toBe(nothing);
  });

  it('any other refusal, an answer of another shape or no answer leaves what is shown alone', () => {
    for (const read of [{ kind: 'refused', word: 'unavailable' } as const, { kind: 'unreadable', status: 500 } as const, { kind: 'no-answer' } as const]) {
      for (const prev of [nothing, cards, dark]) expect(foldRead(prev, read)).toBe(prev);
    }
  });
});
