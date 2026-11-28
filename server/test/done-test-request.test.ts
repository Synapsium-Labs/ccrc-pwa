// Overlord W2 done tests B, Task B1 (plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-done-tests.md §6, Table 4):
// runs the oracle cases of `doneTestVerdict` in `doneTestCases.ts` against the real decider in
// `server/src/coord/doneTests.ts`. The same cases run against each named mutant of it in the mutation set.
import { describe, it } from 'vitest';
import * as deciders from '../src/coord/doneTests.js';
import { doneTestVerdictCases } from './doneTestCases.js';

describe('doneTestVerdict: Table 4, first match and total', () => {
  for (const [name, run] of Object.entries(doneTestVerdictCases(deciders))) it(name, run);
});
