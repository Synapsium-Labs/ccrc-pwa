// The one percentage rounding of a progress figure (desktop polish wave 233): whole percent, rounded down so it never reads 100
// short of done, a whole share exact, and nothing to count apart from zero.
import { describe, expect, it } from 'vitest';
import { percentDown } from '../src/ledgers/percentDown';

describe('percentDown', () => {
  it('rounds down to a whole percent, so 100 only when done equals total', () => {
    expect(percentDown(17, 22)).toBe(77);
    expect(percentDown(199, 200)).toBe(99);
    expect(percentDown(5, 5)).toBe(100);
    expect(percentDown(0, 7)).toBe(0);
  });

  it('keeps a whole share whole: 29 of 100 is 29, where 0.29 times 100 floors to 28', () => {
    expect(percentDown(29, 100)).toBe(29);
    expect(percentDown(57, 100)).toBe(57);
    for (let m = 1; m <= 400; m++) {
      for (let n = 0; n <= m; n++) {
        const p = percentDown(n, m)!;
        expect(p * m <= n * 100 && (p + 1) * m > n * 100).toBe(true);
      }
    }
  });

  it('holds a figure out of range to 0 and 100', () => {
    expect(percentDown(6, 5)).toBe(100);
    expect(percentDown(-1, 5)).toBe(0);
  });

  it('answers null with nothing to count, never 0', () => {
    expect(percentDown(0, 0)).toBeNull();
    expect(percentDown(3, -1)).toBeNull();
  });
});
