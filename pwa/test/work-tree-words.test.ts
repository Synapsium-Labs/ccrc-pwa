// The Work map tab's words (desktop polish wave 234; spec 2026-12-03 §3 and §5). The one state-to-tone table moved to its own
// module in wave 235, and its cases with it (`state-tone.test.ts`).
import { describe, expect, it } from 'vitest';
import {
  FILTER_WORDS, STORED_DONE_WHEN_NOTE, barWords, doneWhenHeading, epicCarriedWords, epicFigures, exactWhen, metAgoWords,
  percentDown, phaseEpicsWords, pillWords, projectsWords, syncWords, wavesWords,
} from '../src/ledgers/workTreeWords';

describe('the bars', () => {
  it('reads n/m (p%), p rounded down so a bar never reads 100% short of done', () => {
    expect(barWords(3, 4)).toEqual({ text: '3/4 (75%)', fill: 0.75, full: false });
    expect(barWords(199, 200)).toEqual({ text: '199/200 (99%)', fill: 0.995, full: false });
    expect(barWords(5, 5)).toEqual({ text: '5/5 (100%)', fill: 1, full: true });
    expect(barWords(0, 7)).toEqual({ text: '0/7 (0%)', fill: 0, full: false });
  });

  it('with nothing to count it reads none yet and draws no fill', () => {
    expect(barWords(0, 0)).toEqual({ text: 'none yet', fill: 0, full: false });
  });

  it('one rounding, percentDown: whole percent, rounded down, a whole share exact, null with nothing to count', () => {
    expect(percentDown(17, 22)).toBe(77);
    expect(percentDown(199, 200)).toBe(99);
    expect(percentDown(29, 100)).toBe(29);
    expect(percentDown(5, 5)).toBe(100);
    expect(percentDown(0, 7)).toBe(0);
    expect(percentDown(6, 5)).toBe(100);
    expect(percentDown(-1, 5)).toBe(0);
    expect(percentDown(0, 0)).toBeNull();
    expect(percentDown(3, -1)).toBeNull();
    expect(barWords(29, 100).text).toBe('29/100 (29%)');
  });

  it('the definition of done heading counts the proved items', () => {
    expect(doneWhenHeading([{ proved: true }, { proved: false }, { proved: true }])).toBe('Definition of done, 2 of 3 proved');
    expect(doneWhenHeading([])).toBe('Definition of done, 0 of 0 proved');
  });
});

describe('the rows\' words', () => {
  it('an epic\'s figures, its waves and a phase\'s epic count', () => {
    expect(epicFigures(4, 9)).toBe('4/9 done');
    expect(epicFigures(0, 0)).toBe('0/0 done');
    expect(wavesWords([226, 224, 225])).toBe('W224–W226');
    expect(wavesWords([12])).toBe('W12');
    expect(wavesWords([])).toBeNull();
    expect(phaseEpicsWords(1)).toBe('1 epic');
    expect(phaseEpicsWords(3)).toBe('3 epics');
    expect(projectsWords(1)).toBe('1 project');
    expect(projectsWords(2)).toBe('2 projects');
  });

  it('sync is shown only when it failed or is pending', () => {
    expect(syncWords('failed', 'team not linked')).toBe('sync failed: team not linked');
    expect(syncWords('failed', null)).toBe('sync failed');
    expect(syncWords('pending', null)).toBe('sync pending');
    for (const s of ['bound', 'none', 'unsynced', 'retired'] as const) expect(syncWords(s, 'x'), s).toBeNull();
  });

  it('a run pill names its wave, its run and its state, each left out when unknown', () => {
    expect(pillWords({ runId: 4753, wave: 225, word: 'done' })).toBe('W225 #4753 done');
    expect(pillWords({ runId: 4753, wave: null, word: 'working' })).toBe('#4753 working');
    expect(pillWords({ runId: 4753, wave: 225, word: null })).toBe('W225 #4753');
  });

  it('a met checkpoint says how long ago, with the exact time for the hover', () => {
    const NOW = Date.UTC(2026, 11, 4, 12);
    expect(metAgoWords(NOW - 4 * 86_400_000, NOW)).toBe('met 4d ago');
    expect(metAgoWords(NOW - 3 * 3_600_000, NOW)).toBe('met 3h ago');
    expect(metAgoWords(NOW - 10_000, NOW)).toBe('met just now');
    expect(exactWhen(Date.UTC(2026, 10, 30, 9, 5))).toBe('2026-11-30 09:05 UTC');
  });

  it('an epic that moved reads where it was carried from: one phase, several, and one dropped since (spec §3.2, review 4952 C4)', () => {
    expect(epicCarriedWords([])).toBeNull();
    expect(epicCarriedWords([{ key: 'p2', number: 2 }])).toBe('carried from phase 2');
    expect(epicCarriedWords([{ key: 'p1', number: 1 }, { key: 'p2', number: 2 }])).toBe('carried from phases 1 and 2');
    expect(epicCarriedWords([{ key: 'p1', number: 1 }, { key: 'p2', number: 2 }, { key: 'p3', number: 3 }])).toBe('carried from phases 1, 2 and 3');
    expect(epicCarriedWords([{ key: 'p-x', number: null }])).toBe('carried from phase p-x, dropped');
  });

  it('the stored definition of done says why it stands in for the plan\'s: the plan still reading, or not read (review 4952 F2)', () => {
    expect(STORED_DONE_WHEN_NOTE).toEqual({
      reading: 'Reading the plan. Until it answers, this is the definition of done as stored.',
      failed: 'The plan could not be read, so this is the definition of done as stored.',
    });
  });

  it('the filter row\'s words, in order', () => {
    expect(FILTER_WORDS).toEqual({ all: 'All', open: 'Open', started: 'Started', waiting: 'Waiting on you', failed: 'Failed' });
  });
});
