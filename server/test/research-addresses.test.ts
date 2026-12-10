// Overlord W2r PR 2, Task 1 (plan docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md): the address classifier's classes
// and the fetcher's question of it, `isGlobalUnicast`, run against the real `decisionModel.ts`. The cases live in
// `researchCases.ts`, which `sim/researchSets.ts` also runs against each mutant.
import { describe, it } from 'vitest';
import * as decisionModel from '../src/coord/decisionModel.js';
import { ADDRESS_CLASS_CASES } from './researchCases.js';

describe('the research lane\'s address classes (C93)', () => {
  for (const c of ADDRESS_CLASS_CASES) it(c.name, () => c.run(decisionModel));
});
