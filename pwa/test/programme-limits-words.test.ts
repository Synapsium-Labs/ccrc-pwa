// Programme limits (2026-12-07 spec §2.1, §2.6): the console's words and its readers of the two doors' answers.
import { describe, expect, it } from 'vitest';
import { DEFAULT_LIMITS } from '../../shared/programme-limits';
import { asLimitsMode, asLimitsView, limitsOfForm, limitsSaveWords, LIMITS_WORDS } from '../src/ledgers/programmeLimitsWords';

const counts = { 'review-ceiling': 0, 'review-extension-needed': 2, 'review-lift-retired': 0, 'follow-up-needs-run': 1, 'follow-up-epic': 0, 'epic-parallel-limit': 0 };
const VIEW = { ok: true, limits: { ...DEFAULT_LIMITS }, mode: 'shadow', isDefault: true, wouldLast7d: counts };

describe('asLimitsView', () => {
  it('reads the door\'s answer', () => {
    expect(asLimitsView(VIEW)).toEqual(VIEW);
  });
  it('reads an unreadable body as null', () => {
    for (const bad of [null, 'x', {}, { ...VIEW, ok: false }, { ...VIEW, mode: 'live' }, { ...VIEW, isDefault: 'yes' },
      { ...VIEW, limits: { ...DEFAULT_LIMITS, reviewHard: 'five' } }, { ...VIEW, limits: { reviewSoft: 3 } }, { ...VIEW, wouldLast7d: null }]) {
      expect(asLimitsView(bad), JSON.stringify(bad)).toBeNull();
    }
  });
  it('a refusal word this console does not know is dropped, and one it knows but the server left out reads zero', () => {
    const v = asLimitsView({ ...VIEW, wouldLast7d: { 'review-ceiling': 4, 'a-newer-word': 9 } });
    expect(v?.wouldLast7d['review-ceiling']).toBe(4);
    expect(v?.wouldLast7d['epic-parallel-limit']).toBe(0);
    expect(v?.wouldLast7d).not.toHaveProperty('a-newer-word');
  });
});

describe('asLimitsMode', () => {
  it('reads {ok, choice}, and anything else as null', () => {
    expect(asLimitsMode({ ok: true, choice: 'on' })).toBe('on');
    expect(asLimitsMode({ ok: true, choice: 'live' })).toBeNull();
    expect(asLimitsMode('unreadable')).toBeNull();
  });
});

describe('limitsOfForm', () => {
  it('reads five whole numbers, and anything else as null', () => {
    const form = { reviewSoft: '2', reviewHard: '4', parallelEpics: '3', idleWarnDays: '5', idleCloseDays: '7' };
    expect(limitsOfForm(form)).toEqual({ reviewSoft: 2, reviewHard: 4, parallelEpics: 3, idleWarnDays: 5, idleCloseDays: 7 });
    expect(limitsOfForm({ ...form, reviewSoft: '' })).toBeNull();
    expect(limitsOfForm({ ...form, reviewSoft: '2.5' })).toBeNull();
    expect(limitsOfForm({ ...form, reviewSoft: 'two' })).toBeNull();
  });
});

describe('limitsSaveWords', () => {
  it('a 2xx says nothing; a 400 says the server\'s detail verbatim; a 403 names the operator; anything else says the save failed', () => {
    expect(limitsSaveWords(200, VIEW)).toBeNull();
    expect(limitsSaveWords(400, { ok: false, error: 'bad-request', detail: 'reviewHard must be at least reviewSoft' }))
      .toBe('reviewHard must be at least reviewSoft');
    expect(limitsSaveWords(403, { ok: false, error: 'sign-in-unarmed' })).toBe('Only the operator can change limits');
    expect(limitsSaveWords(500, null)).toBe(LIMITS_WORDS.saveFailed);
    expect(limitsSaveWords(0, null)).toBe(LIMITS_WORDS.saveFailed);
  });
});
