// A claim's lease words, one writer for the Hot files strip and the programme screen's Claims panel (desktop polish wave 235:
// `expiresIn` moved out of `HotFilesStrip.tsx`, where it was local, unchanged).
import { describe, expect, it } from 'vitest';
import { expiresIn } from '../src/fleet/claimWords';

const NOW = 1_800_000_000_000;

describe('expiresIn', () => {
  it('says under a minute as <1m, minutes under an hour, and whole hours past it', () => {
    expect(expiresIn(NOW + 30_000, NOW)).toBe('expires in <1m');
    expect(expiresIn(NOW - 5_000, NOW)).toBe('expires in <1m');
    expect(expiresIn(NOW + 12 * 60_000 + 59_000, NOW)).toBe('expires in 12m');
    expect(expiresIn(NOW + 59 * 60_000, NOW)).toBe('expires in 59m');
    expect(expiresIn(NOW + 150 * 60_000, NOW)).toBe('expires in 2h');
  });
});
