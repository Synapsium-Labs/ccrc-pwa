// The Runs & claims tab's words (desktop polish wave 235; plan 2026-12-05 §3 and §4). The Break refusal table has one case per
// row, the word this build does not hold included (the coordinator's ruling on the plan).
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/lib/apiError';
import {
  BREAK_REFUSAL_TEXT, agoWords, breakQuestion, breakRefusalOf, breakSentence, finishedHeading, handoffWords, reviewsWords, roundsWords,
  showMoreWords, suiteWords,
} from '../src/ledgers/runsClaimsWords';

describe('the Break refusal table', () => {
  const refused = (status: number, body: unknown): string => breakRefusalOf(new ApiError(status, body));

  it('claim-terminal on a lapsed claim', () => {
    expect(refused(409, { ok: false, error: 'claim-terminal', state: 'lapsed' })).toBe('This claim had already lapsed, so there was nothing to break.');
  });
  it('claim-terminal on a released claim', () => {
    expect(refused(409, { ok: false, error: 'claim-terminal', state: 'released' })).toBe('The holder released this claim before the break.');
  });
  it('claim-terminal on a broken claim', () => {
    expect(refused(409, { ok: false, error: 'claim-terminal', state: 'broken' })).toBe('This claim was already broken.');
  });
  it('claim-terminal with any other state, or none', () => {
    expect(refused(409, { ok: false, error: 'claim-terminal', state: 'retired-later' })).toBe('This claim had already ended.');
    expect(refused(409, { ok: false, error: 'claim-terminal' })).toBe('This claim had already ended.');
  });
  it('unknown-claim', () => {
    expect(refused(404, { ok: false, error: 'unknown-claim' })).toBe('The server has no claim with this number.');
  });
  it('bad-request', () => {
    expect(refused(400, { ok: false, error: 'bad-request' })).toBe("The server could not read this claim's number.");
  });
  it('not-configured', () => {
    expect(refused(501, { ok: false, error: 'not-configured' })).toBe('Coordination is not running on this server.');
  });
  it('unauthenticated', () => {
    expect(refused(401, { ok: false, error: 'unauthenticated' })).toBe('Sign in again to break a claim.');
  });
  it('foreign-origin', () => {
    expect(refused(403, { ok: false, error: 'foreign-origin' })).toBe("The break was refused because it did not come from this console's address.");
  });
  it('a word this build does not hold, a body with no word, and no answer at all', () => {
    const fallback = 'The break could not be sent. Try again.';
    expect(refused(500, { ok: false, error: 'internal' })).toBe(fallback);
    expect(refused(502, 'Bad Gateway')).toBe(fallback);
    expect(refused(409, { ok: false, error: 'constructor' })).toBe(fallback);
    expect(breakRefusalOf(new TypeError('Failed to fetch'))).toBe(fallback);
    expect(breakRefusalOf(undefined)).toBe(fallback);
  });
  it('holds one sentence per refusal word and no more', () => {
    expect(Object.keys(BREAK_REFUSAL_TEXT).sort()).toEqual(
      ['bad-request', 'broken', 'ended', 'foreign-origin', 'lapsed', 'not-configured', 'released', 'unauthenticated', 'unknown-claim', 'unsent']);
  });
});

describe('the Break confirmation', () => {
  it('asks by number and names the holder, the first path, how many more, and the run', () => {
    expect(breakQuestion(87)).toBe('Break claim #87?');
    expect(breakSentence({ heldBy: 'worker-a', paths: ['pwa/a.ts'], runId: 412 }))
      .toBe('worker-a holds pwa/a.ts for run #412. Breaking it ends the claim now; the holder is not told.');
    expect(breakSentence({ heldBy: 'worker-a', paths: ['pwa/a.ts', 'pwa/b.ts', 'pwa/c.ts'], runId: null }))
      .toBe('worker-a holds pwa/a.ts and 2 more. Breaking it ends the claim now; the holder is not told.');
    expect(breakSentence({ heldBy: 'worker-a', paths: ['pwa/a.ts', 'pwa/b.ts'], runId: 412 }))
      .toBe('worker-a holds pwa/a.ts and 1 more for run #412. Breaking it ends the claim now; the holder is not told.');
  });
});

describe('the runs table words', () => {
  it('says rounds, the hand-off, the suite, a review, Finished and Show more', () => {
    expect(roundsWords(2, 3)).toBe('2 of 3 rounds');
    expect(handoffWords('1a2b3c4d5e6f7a8b9c0d1a2b3c4d5e6f7a8b9c0d')).toBe('1a2b3c4');
    expect(suiteWords('green')).toBe('suite green');
    expect(reviewsWords(412)).toBe('reviews #412');
    expect(finishedHeading(48, false)).toBe('Finished · 48');
    expect(finishedHeading(50, true)).toBe('Finished · 50+');
    expect(showMoreWords(20)).toBe('Show 20 more');
    expect(showMoreWords(3)).toBe('Show 3 more');
  });

  it('says the last activity on the coarse ladder, just now under a minute, and a dash with no time', () => {
    const now = 1_800_000_000_000;
    expect(agoWords(now - 4 * 60_000, now)).toBe('4m ago');
    expect(agoWords(now - 3 * 86_400_000, now)).toBe('3d ago');
    expect(agoWords(now - 20_000, now)).toBe('just now');
    expect(agoWords(null, now)).toBe('—');
  });
});
