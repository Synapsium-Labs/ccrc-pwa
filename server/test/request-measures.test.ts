// The request measures (Overlord W2 done tests B, Task B5): M5's read-back and done share, M20's unverified share, declines,
// server needs-you moves and unmeasured reopens, over the real module. The same cases run against each mutant in
// `sim/doneTestSets.ts`.
import { describe, expect, it } from 'vitest';
import * as deciders from '../src/coord/requestMeasures.js';
import { requestMeasuresCases } from './requestMeasuresCases.js';

describe('requestMeasures: M5 and M20 over the request moves', () => {
  for (const [name, run] of Object.entries(requestMeasuresCases(deciders))) it(name, run);
});

describe('REQUEST_MEASURES_WINDOW_MS: the measures read seven days', () => {
  it('is 604800000 milliseconds', () => {
    expect(deciders.REQUEST_MEASURES_WINDOW_MS).toBe(604800000);
  });
});
