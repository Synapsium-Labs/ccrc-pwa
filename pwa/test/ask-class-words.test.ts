// The ask list's words on Waiting on you (collaboration spec 2026-12-01 §4.3; plan 2026-12-04-overlord-collab-ask-list.md
// Task 8): a row's class label and the counts line, decided in `askClassWords.ts` (L1) and drawn by `WaitingScreen.tsx`.
import { describe, expect, it } from 'vitest';
import { classLabel, classMixLine } from '../src/ledgers/askClassWords';
import { STATED_CLASSES, overlordClassText, statedClassText } from '../../shared/overlord';

describe('classLabel', () => {
  it('a stated class reads its code and the list\'s own text, for every class on the list', () => {
    for (const c of STATED_CLASSES.filter((w) => w !== 'none')) expect(classLabel(c)).toBe(`${c} · ${overlordClassText(c as never)}`);
  });
  it('the stated none reads none and its own text (D-9355), never the generic words', () => {
    expect(classLabel('none')).toBe(`none · ${statedClassText('none')}`);
    expect(classLabel('none')).not.toMatch(/undefined|class unknown/);
  });
  it('the other view words read their own words', () => {
    expect([classLabel('unclassed'), classLabel('unchecked'), classLabel('unknown')]).toEqual(['unclassed', 'unchecked', 'class unknown']);
  });
  it('a word this build does not know reads class unknown, and no word reads no label', () => {
    expect(classLabel('N4')).toBe('class unknown');
    expect(classLabel('nothing')).toBe('class unknown');
    expect([classLabel(undefined), classLabel(null)]).toEqual([null, null]);
  });
});

describe('classMixLine', () => {
  const count = (shown: number, couldAnswer = 0, unmeasured = 0) => ({ shown, couldAnswer, unmeasured });
  it('reads in the list\'s order, then the other words; every word this build does not know is one class unknown count', () => {
    expect(classMixLine({
      zzz: count(1), unchecked: count(3, 2), nothing: count(2, 1, 1), O3: count(1, 1), O1: count(2), unclassed: count(1), unknown: count(1),
    })).toBe('Reached you: O1 2, O3 1, unclassed 1, unchecked 3, class unknown 4 · the Overlord could answer: O3 1, unchecked 2, '
      + 'class unknown 1 · marks unread: class unknown 1');
  });
  it('lists none after O8 and before the other words, as its own count (D-9355)', () => {
    expect(classMixLine({ unclassed: count(1), none: count(2, 1), O8: count(1), O1: count(1) }))
      .toBe('Reached you: O1 1, O8 1, none 2, unclassed 1 · the Overlord could answer: none 1');
  });
  it('leaves the could-answer part out when nothing carries the mark', () => {
    expect(classMixLine({ O1: count(2) })).toBe('Reached you: O1 2');
  });
  it('names the rows whose mark could not be read apart, never as marked', () => {
    expect(classMixLine({ O1: count(2, 0, 2) })).toBe('Reached you: O1 2 · marks unread: O1 2');
  });
  it('is no line when the server sent no counts, or none of the rows shown carries a class', () => {
    expect(classMixLine(undefined)).toBeNull();
    expect(classMixLine({})).toBeNull();
  });
});
