// Overlord W2r PR 3, Task 6 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-rows-switch.md; spec §3.9 C95): the shadow ask's
// verdict, what to record and what to answer, run against the real module. The cases live in `researchLaneCases.ts`.
import { describe, expect, it } from 'vitest';
import * as ask from '../src/coord/researchAsk.js';
import * as fetchTarget from '../src/coord/researchFetchTarget.js';
import { STORAGE_CASES } from './researchCases.js';
import { SHADOW_ASK_CASES } from './researchLaneCases.js';

describe('researchShadowAskVerdict (C95, in shadow)', () => {
  for (const c of SHADOW_ASK_CASES) it(c.name, () => c.run(ask));
});

describe('the storage policy', () => {
  for (const c of STORAGE_CASES) it(c.name, () => c.run(fetchTarget));

  it('normalizes a 64 KiB synthetic seed spelling within a generous time budget', () => {
    const part = 'part\t-a/';
    const raw = `\u0000 ${part.repeat(8192)} \r\n`;
    const start = performance.now();
    const decoded = fetchTarget.decodedRawOf(raw);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(decoded).toBe('part-a/'.repeat(8192));
    expect(fetchTarget.decodedRawOf(' \u0000\t\r\n')).toBe('');
  });
});
