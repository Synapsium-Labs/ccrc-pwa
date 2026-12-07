import { describe, expect, it } from 'vitest';
import type { LifecycleDec, LifecycleObs } from '../../shared/api';
import { LC_ACT_UNKNOWN, LIFECYCLE_ACTS, LIFECYCLE_GAP_REASONS, LIFECYCLE_OUTCOMES } from '../../shared/api';
import {
  ACT_VERB, ACT_WORD, GAP_REASON_WORD, OUTCOME_WORD, actWord, agoWord, dayWord, declaredWords, eventCorroboration,
  eventSentence, exactWhen, gapLine, observedWords, outcomeTone, outcomeWord,
} from '../src/session/journalWords';

const obsWith = (cg: LifecycleObs['cg']): LifecycleObs => ({
  cg, cgraw: '0::/app.slice/x.scope', pid: 100, ppid: 1, pane: null, paneWhy: null,
  tty: null, ssh: null,
});
const decWith = (surface: LifecycleDec['surface']): LifecycleDec => ({
  surface, actor: null, reason: null, crosspool: null,
});

describe('journalWords: total over the L0 vocabulary', () => {
  it('has a non-empty word for every LifecycleAct — a new act cannot render a blank cell', () => {
    // The compile-time guard is Record<LifecycleAct, string> (TS2739 on a
    // missing key under `npm run build`); this is the RUNTIME twin, because
    // vitest transpiles without typechecking and a suite that only the
    // compiler can red is a suite the test runner cannot see fail.
    for (const act of LIFECYCLE_ACTS) {
      expect(ACT_WORD[act], `no word for act ${act}`).toBeTruthy();
    }
  });

  it('has a word for every LifecycleOutcome, and a sentence that says it — no outcome read out of colour alone', () => {
    // The timeline's dot carries the outcome's tone; the sentence beside it carries the outcome in words, so the
    // dot is never the only cue (desktop polish wave 230). `done` is the plain past tense: its word is the act's own.
    for (const o of LIFECYCLE_OUTCOMES) {
      expect(OUTCOME_WORD[o], `no word for outcome ${o}`).toBeTruthy();
    }
    expect(eventSentence('archive', null, 'done')).toBe('Archived');
    expect(eventSentence('archive', null, 'intent')).toBe('Set out to archive');
    expect(eventSentence('archive', null, 'refused')).toBe('Refused to archive');
    expect(eventSentence('archive', null, 'failed')).toBe('Failed to archive');
    expect(eventSentence('archive', null, 'unknown')).toBe('Tried to archive');
    expect(eventSentence('archive', null, 'some-future-outcome')).toBe('Tried to archive');
  });

  it('has a plain verb for every act, and every act and outcome makes one short sentence', () => {
    for (const act of LIFECYCLE_ACTS) {
      expect(ACT_VERB[act], `no verb for act ${act}`).toBeTruthy();
      for (const o of LIFECYCLE_OUTCOMES) {
        const s = eventSentence(act, null, o);
        expect(s, `${act}/${o}`).toMatch(/^[A-Z]/);
        expect(s.length, `${act}/${o} is one short sentence: ${s}`).toBeLessThanOrEqual(40);
        expect(s, `${act}/${o} carries no second clause`).not.toMatch(/[.;·]/);
      }
    }
  });

  it('says an unmodelled act by its preserved token, in the sentence too', () => {
    expect(eventSentence(LC_ACT_UNKNOWN, 'quarantine', 'done')).toBe('Unmodelled act: quarantine');
    expect(eventSentence(LC_ACT_UNKNOWN, 'quarantine', 'refused')).toBe('Refused — unmodelled act: quarantine');
    expect(eventSentence('frobnicate', null, 'failed')).toBe('Failed — unmodelled act: frobnicate');
  });

  it('names the outcome tone the dot is drawn in, an unknown token as `unknown`', () => {
    for (const o of LIFECYCLE_OUTCOMES) expect(outcomeTone(o)).toBe(o);
    expect(outcomeTone('some-future-outcome')).toBe('unknown');
  });

  it('renders the degrade with its preserved token, never a blank', () => {
    // D6: a byte we saw and could not model is a different fact from a byte
    // that was never there — so the token travels into the cell.
    expect(actWord(LC_ACT_UNKNOWN, 'frobnicate')).toContain('frobnicate');
    expect(actWord(LC_ACT_UNKNOWN, null)).toBe(ACT_WORD[LC_ACT_UNKNOWN]);
    // A token a NEWER server sends takes the same path as the reader's own
    // degrade — the raw string IS the preserved token then.
    expect(actWord('quarantine', null)).toContain('quarantine');
    expect(outcomeWord('some-future-outcome')).toBe(OUTCOME_WORD.unknown);
  });
});

describe('journalWords: the timeline\'s time, day and gap words (desktop polish wave 230)', () => {
  // A fixed local instant: 14:30 on 10 Dec 2026, so every case reads the same in any timezone.
  const NOW = new Date(2026, 11, 10, 14, 30).getTime();
  const at = (d: number, h: number, m = 0): number => new Date(2026, 11, d, h, m).getTime();

  it('a short relative time: just now, minutes, hours, days, and a dash for no readable time', () => {
    expect(agoWord(NOW - 30_000, NOW)).toBe('just now');
    expect(agoWord(NOW - 5 * 60_000, NOW)).toBe('5m ago');
    expect(agoWord(NOW - 2 * 3_600_000, NOW)).toBe('2h ago');
    expect(agoWord(NOW - 3 * 86_400_000, NOW)).toBe('3d ago');
    expect(agoWord(null, NOW)).toBe('—');
  });

  it('the exact time, for hover and a screen reader, and says so when there is none', () => {
    expect(exactWhen(at(9, 8, 5))).toBe('08:05 · 9 Dec 2026');
    expect(exactWhen(null)).toBe('no time recorded');
  });

  it('a day heading: Today, Yesterday, then the weekday and date; a year only when it is not this one', () => {
    expect(dayWord(at(10, 0, 1), NOW)).toBe('Today');
    expect(dayWord(at(9, 23, 59), NOW)).toBe('Yesterday');
    expect(dayWord(at(8, 12), NOW)).toBe('Tue 8 Dec');
    expect(dayWord(new Date(2025, 11, 31, 12).getTime(), NOW)).toBe('Wed 31 Dec 2025');
    expect(dayWord(null, NOW)).toBe('No time recorded');
  });

  it('a gap says it is a gap in the box\'s record, with its span when the journal measured one, never silence', () => {
    // The journal's gaps are box-wide, so the line says whose record it is (review fix round 1, F1); the span is the
    // fleet's one size spelling, `humanBytes` (F5).
    const base = { at: NOW, gen: 'g', detail: 'd' } as const;
    expect(gapLine({ ...base, reason: 'shrank', lostFrom: 4_096, lostTo: 6_656 })).toBe("Gap in the box's record · 3 kB lost");
    expect(gapLine({ ...base, reason: 'shrank', lostFrom: 0, lostTo: 300 })).toBe("Gap in the box's record · 300 B lost");
    expect(gapLine({ ...base, reason: 'rotated-away', lostFrom: null, lostTo: null })).toBe("Gap in the box's record · size unknown");
    for (const r of LIFECYCLE_GAP_REASONS) expect(GAP_REASON_WORD[r], `no word for gap reason ${r}`).toBeTruthy();
  });

  it('what was observed and what was declared, each said whole, never merged (R3)', () => {
    expect(observedWords(obsWith('pane'))).toBe('pane');
    expect(observedWords({ ...obsWith('pane'), pane: 'cc-a' })).toBe('pane · cc-a');
    expect(observedWords({ ...obsWith(null) })).toBe('unclassified');
    expect(observedWords(null)).toBe('nothing');
    expect(declaredWords({ ...decWith('cli'), actor: 'the operator', reason: 'merged:#42' })).toBe('cli · the operator — merged:#42');
    expect(declaredWords(decWith('pwa'))).toBe('pwa');
    expect(declaredWords(null)).toBe('nothing');
  });
});

describe('journalWords: the corroboration door', () => {
  it('relates obs and dec through the L0 ladder', () => {
    expect(eventCorroboration({ obs: obsWith('pane'), dec: decWith('cli') })).toBe('agrees');
    // The supervisor passes no flags, so any declaration from it disagrees.
    expect(eventCorroboration({ obs: obsWith('supervisor'), dec: decWith('pwa') })).toBe('disagrees');
  });

  it('degrades absence and unmodelled tokens to unmeasured, never to a disagreement', () => {
    expect(eventCorroboration({ obs: null, dec: decWith('cli') })).toBe('unmeasured');
    expect(eventCorroboration({ obs: obsWith('pane'), dec: null })).toBe('unmeasured');
    // corroboration()'s own contract: args are NARROWED, never cast — a
    // value that passes neither guard is dropped, not reported as a lie.
    expect(eventCorroboration({ obs: obsWith('fifth-shape' as never), dec: decWith('cli') }))
      .toBe('unmeasured');
  });
});
